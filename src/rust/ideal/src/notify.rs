//! Notifications through odo-notify: in the app, and by email unless the
//! recipient turned email off (`me/preferences`).
//!
//! IdeaL sends as the `odo-notify-service` account, never as the user, so
//! no IdeaL role needs `odo.notify.send` (TODO Q10). A handler calls
//! [`send`] once its change has committed; the work runs in the
//! background and is best-effort, as Current's is: a failure is logged and
//! the change stands (TODO Q29). The actor never hears about their own
//! change, and nobody hears about a hidden or withdrawn idea, but for its
//! author being told it was hidden (TODO Q32).
//!
//! In-app links are paths in IdeaL's UI (`/ideas/12`), which odo-notify
//! requires; emails carry the same path under `IDEAL_PUBLIC_URL`. A notice
//! about a hidden idea has no link: its author can no longer open it.

use std::collections::{BTreeSet, HashSet};
use std::env;
use std::sync::Arc;
use std::time::{Duration, Instant};

use chrono::Utc;
use odo_client::auth::Claims;
use odo_client::client::ServiceClient;
use odo_client::context::RequestContext;
use odo_client::error::{LocalError, LocalResult};
use sea_orm::{ColumnTrait, ConnectionTrait, EntityTrait, QueryFilter};
use serde::Deserialize;
use serde_json::{Value, json};
use tokio::sync::Mutex;
use tracing::warn;
use uuid::Uuid;

use crate::entity::{department, department_member, idea, idea_follow, user_pref};
use crate::{AppState, lookup, moderation, stage, workflow};

pub const SOURCE_SERVICE: &str = "ideal";

/// The templates, installed in odo by `src/sqitch/odo-registration`.
pub const STAGE_TEMPLATE: &str = "ideal-idea-stage";
pub const DECISION_TEMPLATE: &str = "ideal-idea-decision";
pub const COMMENT_TEMPLATE: &str = "ideal-idea-comment";
pub const ROUTED_TEMPLATE: &str = "ideal-idea-routed";
pub const ASSIGNED_TEMPLATE: &str = "ideal-idea-assigned";
pub const IDEA_HIDDEN_TEMPLATE: &str = "ideal-idea-hidden";
pub const COMMENT_HIDDEN_TEMPLATE: &str = "ideal-comment-hidden";

pub const DEFAULT_PUBLIC_URL: &str = "http://localhost:30080/ideal";

/// How long to wait after a failed sign-in before trying again. The
/// account is shared with other apps, and odo-auth locks an account after
/// repeated failures, so a wrong password must not be retried per change.
const SIGN_IN_RETRY: Duration = Duration::from_secs(300);
/// Sign in afresh when the token has less than this left.
const TOKEN_MARGIN_SECS: i64 = 60;
/// The longest comment excerpt a notification quotes, in characters.
const SNIPPET_MAX: usize = 140;

/// What happened to an idea.
#[derive(Debug, Clone, PartialEq)]
pub enum Event {
    /// It moved to `to`, with the public note if one was given. To its
    /// followers.
    Stage {
        to: String,
        public_note: Option<String>,
    },
    /// The panel decided. To its followers.
    Decision { outcome: String, rationale: String },
    /// A new comment. To its followers.
    Comment { body: String },
    /// It was routed to these departments, new to it. To their members.
    Routed { departments: Vec<i32> },
    /// `manager` is now its responsible manager. To them.
    Assigned { manager: Uuid },
    /// A moderator hid it. To its author, when the moderator asks.
    IdeaHidden { reason: String },
    /// A moderator hid one of its comments. To the comment's author, when
    /// the moderator asks.
    CommentHidden {
        author: Uuid,
        reason: String,
        body: String,
    },
}

impl Event {
    pub fn template(&self) -> &'static str {
        match self {
            Event::Stage { .. } => STAGE_TEMPLATE,
            Event::Decision { .. } => DECISION_TEMPLATE,
            Event::Comment { .. } => COMMENT_TEMPLATE,
            Event::Routed { .. } => ROUTED_TEMPLATE,
            Event::Assigned { .. } => ASSIGNED_TEMPLATE,
            Event::IdeaHidden { .. } => IDEA_HIDDEN_TEMPLATE,
            Event::CommentHidden { .. } => COMMENT_HIDDEN_TEMPLATE,
        }
    }

    /// The UI path it links to: the idea for its followers, the review
    /// workspace for its reviewers, nothing for a hidden idea.
    fn path(&self, idea_id: i32) -> Option<String> {
        match self {
            Event::Routed { .. } | Event::Assigned { .. } => Some(format!("/review/{idea_id}")),
            Event::IdeaHidden { .. } => None,
            _ => Some(format!("/ideas/{idea_id}")),
        }
    }

    /// Whether the idea, as it now is, is out of this event's sight: a
    /// withdrawn idea for every event, a hidden one for all but the notice
    /// that hid it, which has nothing to say once it is restored.
    fn out_of_sight(&self, i: &idea::Model) -> bool {
        let hidden = i.hidden_at.is_some();
        i.deleted_at.is_some()
            || match self {
                Event::IdeaHidden { .. } => !hidden,
                _ => hidden,
            }
    }
}

/// The `odo-notify-service` account.
pub struct Account {
    pub username: String,
    pub password: String,
}

enum Session {
    SignedOut,
    SignedIn {
        token: String,
        claims: Box<Claims>,
    },
    /// A sign-in failed: no new attempt before then.
    Waiting(Instant),
}

pub struct Notifier {
    client: ServiceClient,
    /// None: IdeaL sends nothing (said once, at startup).
    account: Option<Account>,
    /// `IDEAL_PUBLIC_URL`, without a trailing slash.
    public_url: String,
    session: Mutex<Session>,
}

impl Notifier {
    pub fn new(client: ServiceClient, account: Option<Account>, public_url: &str) -> Self {
        Self {
            client,
            account,
            public_url: public_url.trim_end_matches('/').to_string(),
            session: Mutex::new(Session::SignedOut),
        }
    }

    /// The account from `NOTIFY_SERVICE_USERNAME` and
    /// `NOTIFY_SERVICE_PASSWORD`, the links from `IDEAL_PUBLIC_URL`.
    pub fn from_env(client: ServiceClient) -> Self {
        let username = env::var("NOTIFY_SERVICE_USERNAME").unwrap_or_default();
        let password = env::var("NOTIFY_SERVICE_PASSWORD").unwrap_or_default();
        let account = if username.is_empty() || password.is_empty() {
            warn!(
                "NOTIFY_SERVICE_USERNAME or NOTIFY_SERVICE_PASSWORD is not set: IdeaL will send no notifications"
            );
            None
        } else {
            Some(Account { username, password })
        };
        let public_url =
            env::var("IDEAL_PUBLIC_URL").unwrap_or_else(|_| DEFAULT_PUBLIC_URL.to_string());
        Self::new(client, account, &public_url)
    }

    /// A token for the account, signing in when there is none or it is
    /// about to expire.
    async fn token(&self, state: &AppState, account: &Account) -> LocalResult<(String, Claims)> {
        let mut session = self.session.lock().await;
        match &*session {
            Session::SignedIn { token, claims }
                if claims.exp - Utc::now().timestamp() > TOKEN_MARGIN_SECS =>
            {
                return Ok((token.clone(), (**claims).clone()));
            }
            Session::Waiting(until) if Instant::now() < *until => {
                return Err(LocalError::internal(
                    "odo-notify-service sign-in failed recently; not retrying yet",
                ));
            }
            _ => {}
        }
        match sign_in(state, account).await {
            Ok((token, claims)) => {
                *session = Session::SignedIn {
                    token: token.clone(),
                    claims: Box::new(claims.clone()),
                };
                Ok((token, claims))
            }
            Err(e) => {
                *session = Session::Waiting(Instant::now() + SIGN_IN_RETRY);
                Err(e)
            }
        }
    }

    async fn enqueue(
        &self,
        state: &AppState,
        account: &Account,
        payload: &Value,
    ) -> LocalResult<()> {
        let (token, claims) = self.token(state, account).await?;
        let result = RequestContext::new(RequestContext::request_id())
            .with_auth(token, claims)
            .scope(
                self.client
                    .post::<Value, _>("/api/v1/odo/notify/enqueue", payload),
            )
            .await;
        if let Err(LocalError::Unauthenticated) = result {
            // The token stopped working early (a key rotation, a revoked
            // session): sign in afresh next time.
            *self.session.lock().await = Session::SignedOut;
        }
        result.map(|_| ())
    }
}

/// Sign in as the account, outside the caller's context so their token
/// isn't forwarded.
async fn sign_in(state: &AppState, account: &Account) -> LocalResult<(String, Claims)> {
    #[derive(Deserialize)]
    struct LoginResponse {
        access_token: String,
    }
    let body = json!({ "username": account.username, "password": account.password });
    let resp: LoginResponse = RequestContext::new(RequestContext::request_id())
        .scope(state.auth_client.post("/api/v1/odo/auth/login", &body))
        .await?;
    let claims = state.tokens.verify(&resp.access_token).map_err(|_| {
        LocalError::internal("odo-notify-service sign-in returned a token that doesn't verify")
    })?;
    Ok((resp.access_token, claims))
}

/// Tell the people `event` concerns, in the background. Call it once the
/// change has committed; `actor` made it.
pub fn send(state: &Arc<AppState>, idea_id: i32, actor: Uuid, event: Event) {
    let state = state.clone();
    // The caller's context: names are looked up as the request would.
    let ctx = RequestContext::current().unwrap_or_else(RequestContext::generate);
    tokio::spawn(ctx.scope(async move {
        if let Err(e) = deliver(&state, idea_id, actor, &event).await {
            warn!(idea_id, template = event.template(), error = %e, "notification not sent");
        }
    }));
}

async fn deliver(state: &AppState, idea_id: i32, actor: Uuid, event: &Event) -> LocalResult<()> {
    let notifier = &state.notifier;
    let Some(account) = &notifier.account else {
        return Ok(());
    };
    let Some(i) = idea::Entity::find_by_id(idea_id).one(&state.db).await? else {
        return Ok(());
    };
    if event.out_of_sight(&i) {
        return Ok(());
    }

    let (candidates, departments) = match event {
        Event::Stage { .. } | Event::Decision { .. } | Event::Comment { .. } => {
            (followers(&state.db, idea_id).await?, vec![])
        }
        Event::Routed { departments } => (
            members(&state.db, departments).await?,
            department_names(&state.db, departments).await?,
        ),
        Event::Assigned { manager } => (vec![*manager], vec![]),
        Event::IdeaHidden { .. } => (vec![i.author_uuid], vec![]),
        Event::CommentHidden { author, .. } => (vec![*author], vec![]),
    };
    let to = recipients(candidates, actor);
    if to.is_empty() {
        return Ok(());
    }
    let email_off = email_off(&state.db, &to).await?;
    let names = lookup::names(state, [actor]).await;
    let actor_name = names.get(&actor).map_or("Someone", String::as_str);

    let payload = json!({
        "recipients": to
            .iter()
            .map(|u| json!({
                "type": "user",
                "user_uuid": u,
                "channels": channels(email_off.contains(u)),
            }))
            .collect::<Vec<_>>(),
        "template_code": event.template(),
        "template_variables": variables(&notifier.public_url, &i, actor_name, event, &departments),
        "source_service": SOURCE_SERVICE,
        "source_entity_type": "idea",
        "source_entity_id": idea_id,
    });
    notifier.enqueue(state, account, &payload).await
}

async fn followers(db: &impl ConnectionTrait, idea_id: i32) -> LocalResult<Vec<Uuid>> {
    Ok(idea_follow::Entity::find()
        .filter(idea_follow::Column::IdeaId.eq(idea_id))
        .all(db)
        .await?
        .into_iter()
        .map(|f| f.user_uuid)
        .collect())
}

async fn members(db: &impl ConnectionTrait, departments: &[i32]) -> LocalResult<Vec<Uuid>> {
    Ok(department_member::Entity::find()
        .filter(department_member::Column::DepartmentId.is_in(departments.to_vec()))
        .all(db)
        .await?
        .into_iter()
        .map(|m| m.user_uuid)
        .collect())
}

/// The departments' names, in the order given.
async fn department_names(db: &impl ConnectionTrait, ids: &[i32]) -> LocalResult<Vec<String>> {
    let found = department::Entity::find()
        .filter(department::Column::Id.is_in(ids.to_vec()))
        .all(db)
        .await?;
    Ok(ids
        .iter()
        .filter_map(|id| found.iter().find(|d| d.id == *id).map(|d| d.name.clone()))
        .collect())
}

/// Those of `users` who turned email off.
async fn email_off(db: &impl ConnectionTrait, users: &[Uuid]) -> LocalResult<HashSet<Uuid>> {
    Ok(user_pref::Entity::find()
        .filter(user_pref::Column::UserUuid.is_in(users.to_vec()))
        .filter(user_pref::Column::EmailNotifications.eq(false))
        .all(db)
        .await?
        .into_iter()
        .map(|p| p.user_uuid)
        .collect())
}

/// Each of `candidates` once, the actor aside.
fn recipients(candidates: Vec<Uuid>, actor: Uuid) -> Vec<Uuid> {
    candidates
        .into_iter()
        .filter(|u| *u != actor)
        .collect::<BTreeSet<_>>()
        .into_iter()
        .collect()
}

fn channels(email_off: bool) -> &'static [&'static str] {
    if email_off {
        &["in_app"]
    } else {
        &["in_app", "email"]
    }
}

/// The template's variables. `departments` names the departments of a
/// routing.
fn variables(
    public_url: &str,
    i: &idea::Model,
    actor_name: &str,
    event: &Event,
    departments: &[String],
) -> Value {
    let mut v = json!({
        "idea_id": i.id,
        "idea_title": i.title,
        "actor_name": actor_name,
    });
    if let Some(path) = event.path(i.id) {
        v["url"] = json!(format!("{public_url}{path}"));
        v["action_url"] = json!(path);
    }
    let extra = match event {
        Event::Stage { to, public_note } => json!({
            "stage": to,
            "stage_label": stage::label(to),
            "public_note": public_note,
        }),
        Event::Decision { outcome, rationale } => json!({
            "outcome": outcome,
            "outcome_label": workflow::outcome_label(outcome),
            "stage_label": workflow::outcome_stage(outcome).map(stage::label),
            "rationale": rationale,
        }),
        Event::Comment { body } => json!({ "comment_snippet": snippet(body) }),
        Event::Routed { .. } => json!({ "departments": and_list(departments) }),
        Event::Assigned { .. } => json!({}),
        Event::IdeaHidden { reason } => json!({
            "reason_label": moderation::reason_label(reason),
        }),
        Event::CommentHidden { reason, body, .. } => json!({
            "reason_label": moderation::reason_label(reason),
            "comment_snippet": snippet(body),
        }),
    };
    if let (Some(v), Value::Object(extra)) = (v.as_object_mut(), extra) {
        v.extend(extra);
    }
    v
}

/// A comment as one line, cut to [`SNIPPET_MAX`] characters.
fn snippet(body: &str) -> String {
    let line = body.split_whitespace().collect::<Vec<_>>().join(" ");
    if line.chars().count() <= SNIPPET_MAX {
        line
    } else {
        let cut: String = line.chars().take(SNIPPET_MAX - 1).collect();
        format!("{}…", cut.trim_end())
    }
}

/// "A", "A and B", "A, B and C".
fn and_list(items: &[String]) -> String {
    match items {
        [] => String::new(),
        [one] => one.clone(),
        [rest @ .., last] => format!("{} and {last}", rest.join(", ")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::BTreeMap;

    fn idea_model() -> idea::Model {
        let now = Utc::now().into();
        idea::Model {
            id: 12,
            title: "Seed library at Main".into(),
            summary: "Lend seeds.".into(),
            details: None,
            problem_opportunity: None,
            beneficiary: None,
            category_id: 1,
            impact_org_unit: Uuid::nil(),
            author_uuid: Uuid::nil(),
            stage: stage::SUBMITTED.into(),
            stage_entered_at: now,
            priority: "medium".into(),
            responsible_manager_uuid: None,
            feasibility_due_on: None,
            next_step_on: None,
            implementation_path: None,
            est_start: None,
            est_completion: None,
            project_url: None,
            hidden_at: None,
            hidden_by: None,
            hidden_reason: None,
            hidden_note: None,
            created_at: now,
            updated_at: now,
            deleted_at: None,
            deleted_by: None,
        }
    }

    fn samples() -> Vec<Event> {
        vec![
            Event::Stage {
                to: stage::FEASIBILITY_REVIEW.into(),
                public_note: Some("Starting the review.".into()),
            },
            Event::Decision {
                outcome: "approved".into(),
                rationale: "A strong fit.".into(),
            },
            Event::Comment {
                body: "Love it".into(),
            },
            Event::Routed {
                departments: vec![1],
            },
            Event::Assigned {
                manager: Uuid::nil(),
            },
            Event::IdeaHidden {
                reason: "off_topic".into(),
            },
            Event::CommentHidden {
                author: Uuid::nil(),
                reason: "spam".into(),
                body: "Buy now".into(),
            },
        ]
    }

    #[test]
    fn the_actor_is_left_out_and_nobody_twice() {
        let (a, b, me) = (Uuid::from_u128(1), Uuid::from_u128(2), Uuid::from_u128(3));
        assert_eq!(recipients(vec![b, me, a, b], me), vec![a, b]);
        assert!(recipients(vec![me], me).is_empty());
    }

    #[test]
    fn email_off_leaves_in_app() {
        assert_eq!(channels(false), ["in_app", "email"]);
        assert_eq!(channels(true), ["in_app"]);
    }

    #[test]
    fn links_go_to_the_idea_or_the_workspace() {
        let i = idea_model();
        let follow = variables("https://x.org/ideal", &i, "Pat", &samples()[0], &[]);
        assert_eq!(follow["action_url"], "/ideas/12");
        assert_eq!(follow["url"], "https://x.org/ideal/ideas/12");
        let review = variables("https://x.org/ideal", &i, "Pat", &samples()[4], &[]);
        assert_eq!(review["action_url"], "/review/12");
        let hidden = variables("https://x.org/ideal", &i, "Pat", &samples()[5], &[]);
        assert!(hidden.get("action_url").is_none() && hidden.get("url").is_none());
        assert_eq!(hidden["reason_label"], "Unrelated or not applicable");
        let comment = variables("https://x.org/ideal", &i, "Pat", &samples()[6], &[]);
        assert_eq!(comment["action_url"], "/ideas/12");
        assert_eq!(
            Notifier::new(ServiceClient::new("http://n"), None, "https://x.org/ideal/").public_url,
            "https://x.org/ideal"
        );
    }

    #[test]
    fn stage_and_decision_name_things_for_people() {
        let i = idea_model();
        let s = variables("u", &i, "Pat", &samples()[0], &[]);
        assert_eq!(s["stage_label"], "Feasibility Review");
        assert_eq!(s["public_note"], "Starting the review.");
        let d = variables("u", &i, "Pat", &samples()[1], &[]);
        assert_eq!(
            (d["outcome_label"].as_str(), d["stage_label"].as_str()),
            (Some("Approved"), Some("Scoping & Planning"))
        );
    }

    #[test]
    fn hidden_and_withdrawn_ideas_are_out_of_sight_but_for_the_hide_notice() {
        let live = idea_model();
        let mut hidden = idea_model();
        hidden.hidden_at = Some(Utc::now().into());
        let mut withdrawn = idea_model();
        withdrawn.deleted_at = Some(Utc::now().into());
        let samples = samples();
        let (comment, idea_hidden, comment_hidden) = (&samples[2], &samples[5], &samples[6]);
        assert!(!comment.out_of_sight(&live) && comment.out_of_sight(&hidden));
        assert!(
            !idea_hidden.out_of_sight(&hidden),
            "the hide notice goes out"
        );
        assert!(idea_hidden.out_of_sight(&live), "not once it is restored");
        assert!(comment_hidden.out_of_sight(&hidden));
        for e in &samples {
            assert!(e.out_of_sight(&withdrawn), "{e:?}");
        }
    }

    #[test]
    fn snippets_are_one_short_line() {
        assert_eq!(snippet("  Two\n\nlines  "), "Two lines");
        let long = "é".repeat(200);
        let s = snippet(&long);
        assert_eq!(s.chars().count(), SNIPPET_MAX);
        assert!(s.ends_with('…'));
    }

    #[test]
    fn department_lists_read_as_english() {
        let names = |n: &[&str]| n.iter().map(|s| s.to_string()).collect::<Vec<_>>();
        assert_eq!(and_list(&names(&["A"])), "A");
        assert_eq!(and_list(&names(&["A", "B"])), "A and B");
        assert_eq!(and_list(&names(&["A", "B", "C"])), "A, B and C");
    }

    /// The `{{name}}`s a template uses (helpers and block keywords aside).
    fn used(template: &str) -> BTreeSet<String> {
        let mut out = BTreeSet::new();
        for part in template.split("{{").skip(1) {
            let inner = part
                .split("}}")
                .next()
                .unwrap_or("")
                .trim_matches('{')
                .trim();
            let name = inner
                .strip_prefix("#if ")
                .or_else(|| inner.strip_prefix("#unless "))
                .unwrap_or(inner)
                .trim();
            if name.is_empty() || name.starts_with('/') || name == "else" {
                continue;
            }
            out.insert(name.to_string());
        }
        out
    }

    #[test]
    fn the_registered_templates_use_only_what_ideal_sends() {
        let registered = crate::registration::templates();
        let templates: BTreeMap<&str, &Value> = registered
            .iter()
            .map(|(_, t)| (t["code"].as_str().unwrap(), t))
            .collect();
        let i = idea_model();
        for event in samples() {
            let code = event.template();
            let t = templates
                .get(code)
                .unwrap_or_else(|| panic!("{code} missing"));
            let vars = variables("u", &i, "Pat", &event, &["Team".into()]);
            for field in ["subject_template", "body_template", "body_template_html"] {
                let text = t[field]
                    .as_str()
                    .unwrap_or_else(|| panic!("{code}.{field}"));
                for name in used(text) {
                    assert!(
                        vars.get(&name).is_some(),
                        "{code}.{field} uses {name}, which IdeaL doesn't send"
                    );
                }
            }
            let sample = t["sample_data"].as_object().expect("sample_data");
            for name in vars.as_object().unwrap().keys() {
                assert!(sample.contains_key(name), "{code}.sample_data lacks {name}");
            }
        }
        assert_eq!(
            templates.len(),
            samples().len(),
            "a template IdeaL never sends"
        );
    }
}
