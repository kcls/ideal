use reqwest::{Client, Response, StatusCode};
use serde_json::Value;
use std::sync::OnceLock;

// The suite runs against the dev cluster: the IdeaL API plus odo-auth for
// logins. Setup: the README's "Test setup" section.

fn env_or(name: &str, default: &str) -> String {
    std::env::var(name).unwrap_or_else(|_| default.to_string())
}

pub fn auth_base() -> &'static str {
    static VAL: OnceLock<String> = OnceLock::new();
    VAL.get_or_init(|| env_or("ODO_AUTH_URL", "http://localhost:30042"))
}

/// The IdeaL service directly (its NodePort).
pub fn ideal_base() -> &'static str {
    static VAL: OnceLock<String> = OnceLock::new();
    VAL.get_or_init(|| env_or("IDEAL_URL", "http://localhost:30052"))
}

/// The gateway, for the routes and JWT policy in k8s/services/ideal.
pub fn gateway_base() -> &'static str {
    static VAL: OnceLock<String> = OnceLock::new();
    VAL.get_or_init(|| env_or("GATEWAY_URL", "http://localhost:30080"))
}

/// An odo user from tests/fixtures/odo-registration/ (or odo's own fixtures).
pub struct TestUser {
    pub username: &'static str,
    pub password: &'static str,
    pub uuid: &'static str,
}

const fn user(username: &'static str, uuid: &'static str) -> TestUser {
    TestUser {
        username,
        password: "test123!",
        uuid,
    }
}

/// ideal-admin @ OLS.
pub const ADMIN: TestUser = user("e2e.ideal.admin", "e2e00000-0000-4000-a000-000000000401");
/// ideal-director @ OLS.
pub const DIRECTOR: TestUser = user("e2e.ideal.director", "e2e00000-0000-4000-a000-000000000402");
/// ideal-reviewer @ OLS.
pub const REVIEWER: TestUser = user("e2e.ideal.reviewer", "e2e00000-0000-4000-a000-000000000403");
/// ideal-reviewer @ OLS, for department-scope tests.
pub const REVIEWER2: TestUser = user(
    "e2e.ideal.reviewer2",
    "e2e00000-0000-4000-a000-000000000404",
);
/// ideal-user @ OLS.
pub const STAFF: TestUser = user("e2e.ideal.staff", "e2e00000-0000-4000-a000-000000000405");
/// ideal-user @ OLS.
pub const STAFF2: TestUser = user("e2e.ideal.staff2", "e2e00000-0000-4000-a000-000000000406");
/// odo's platform test user: can sign in, holds no IdeaL role. Only signed
/// in as; nothing is granted to it.
pub const OUTSIDER: TestUser = user("e2e.odo.staff", "e2e00000-0000-4000-a000-000000000001");

/// A client per test. Not shared: each #[tokio::test] has its own runtime,
/// and a pooled connection dies with the runtime that opened it.
pub fn client() -> Client {
    Client::new()
}

pub async fn login_token(client: &Client, user: &TestUser) -> String {
    let resp = client
        .post(format!("{}/api/v1/odo/auth/login", auth_base()))
        .json(&serde_json::json!({
            "username": user.username,
            "password": user.password,
        }))
        .send()
        .await
        .expect("login request failed");
    assert_eq!(resp.status(), 200, "login failed for {}", user.username);
    let data: Value = resp.json().await.expect("login response is JSON");
    data["access_token"]
        .as_str()
        .expect("missing access_token")
        .to_string()
}

/// A login token per user, shared across the tests in this process.
pub async fn token(client: &Client, user: &TestUser) -> String {
    static TOKENS: OnceLock<std::sync::Mutex<std::collections::HashMap<&'static str, String>>> =
        OnceLock::new();
    let tokens = TOKENS.get_or_init(Default::default);
    if let Some(t) = tokens.lock().unwrap().get(user.username) {
        return t.clone();
    }
    let t = login_token(client, user).await;
    tokens.lock().unwrap().insert(user.username, t.clone());
    t
}

/// POST to `/api/v1/ideal/<path>` on `base`, with an optional token and
/// JSON body (no body when `None`).
pub async fn post_at(
    client: &Client,
    base: &str,
    token: Option<&str>,
    path: &str,
    body: Option<Value>,
) -> Response {
    let mut req = client.post(format!("{base}/api/v1/ideal/{path}"));
    if let Some(token) = token {
        req = req.bearer_auth(token);
    }
    if let Some(body) = body {
        req = req.json(&body);
    }
    req.send().await.expect("request failed")
}

/// POST to the IdeaL service as `user`.
pub async fn post(client: &Client, user: &TestUser, path: &str, body: Option<Value>) -> Response {
    let token = token(client, user).await;
    post_at(client, ideal_base(), Some(&token), path, body).await
}

/// POST as `user`, expect 200, return the JSON body.
pub async fn post_ok(client: &Client, user: &TestUser, path: &str, body: Option<Value>) -> Value {
    let resp = post(client, user, path, body).await;
    let status = resp.status();
    let text = resp.text().await.unwrap_or_default();
    assert_eq!(
        status,
        StatusCode::OK,
        "{path} as {}: {text}",
        user.username
    );
    serde_json::from_str(&text).expect("response is JSON")
}

/// POST as `user` and return the status with the body as JSON (null when
/// it isn't), for the refusals.
pub async fn post_any(
    client: &Client,
    user: &TestUser,
    path: &str,
    body: Option<Value>,
) -> (StatusCode, Value) {
    let resp = post(client, user, path, body).await;
    let status = resp.status();
    let text = resp.text().await.unwrap_or_default();
    (status, serde_json::from_str(&text).unwrap_or(Value::Null))
}

// ---------------------------------------------------------------------------
// Fixtures (tests/fixtures/001_e2e_ideas.sql) and odo's demo org tree
// ---------------------------------------------------------------------------

/// odo's demo org units.
pub const ROOT_UNIT: &str = "5eed0000-0000-4000-a000-000000000201";
pub const EAST_REGION: &str = "5eed0000-0000-4000-a000-000000000202";
pub const MAIN_BRANCH: &str = "5eed0000-0000-4000-a000-000000000204";
pub const HILL_BRANCH: &str = "5eed0000-0000-4000-a000-000000000206";

pub const E2E_CATEGORY: i64 = 940001;
pub const RETIRED_CATEGORY: i64 = 940002;

/// staff's, Submitted, MAIN, 2 supporters, a thread.
pub const ZEBRACORN_LOUNGE: i64 = 940001;
/// staff2's, Feasibility Review, HILL.
pub const ZEBRACORN_KIOSK: i64 = 940002;
/// staff's, Launched, system-wide, 3 supporters.
pub const QUOKKA_SPACE: i64 = 940003;
/// staff2's, hidden by the director.
pub const HIDDEN_MARMOT: i64 = 940004;
/// staff's, withdrawn.
pub const WITHDRAWN_OCELOT: i64 = 940005;

/// The fields for a new idea, in the E2E category at MAIN.
pub fn new_idea(title: &str) -> Value {
    serde_json::json!({
        "title": title,
        "summary": "Made by the integration suite.",
        "category_id": E2E_CATEGORY,
        "impact_org_unit": MAIN_BRANCH,
    })
}

/// Create an idea as `user`; returns its detail.
pub async fn create_idea(client: &Client, user: &TestUser, title: &str) -> Value {
    post_ok(client, user, "idea/create", Some(new_idea(title))).await
}

/// Upload `name` (a small text file) to odo-asset as `user`, as the UI
/// does for an idea attachment; returns odo-asset's response.
pub async fn upload(
    client: &Client,
    user: &TestUser,
    name: &str,
    entity_type: &str,
) -> (StatusCode, Value) {
    let text = b"An attachment from the integration suite.\n";
    upload_bytes(client, user, name, text, "document", entity_type).await
}

/// A 1x1 transparent PNG.
pub const PNG: &[u8] = &[
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
    0x89, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
    0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae,
    0x42, 0x60, 0x82,
];

/// Upload `bytes` as `name` to odo-asset as `user`, with odo-asset's
/// `category` ("photo", "document") and `entity_type`, which pick the
/// directory. odo-asset takes the file's type from its extension.
pub async fn upload_bytes(
    client: &Client,
    user: &TestUser,
    name: &str,
    bytes: &[u8],
    category: &str,
    entity_type: &str,
) -> (StatusCode, Value) {
    let token = token(client, user).await;
    let part = reqwest::multipart::Part::bytes(bytes.to_vec()).file_name(name.to_string());
    let form = reqwest::multipart::Form::new()
        .part("file", part)
        .text("category", category.to_string())
        .text("entity_type", entity_type.to_string());
    let resp = client
        .post(format!("{}/api/v1/odo/asset/upload", asset_base()))
        .bearer_auth(token)
        .multipart(form)
        .send()
        .await
        .expect("upload request failed");
    let status = resp.status();
    let text = resp.text().await.unwrap_or_default();
    (status, serde_json::from_str(&text).unwrap_or(Value::Null))
}

pub fn asset_base() -> &'static str {
    static VAL: OnceLock<String> = OnceLock::new();
    VAL.get_or_init(|| env_or("ODO_ASSET_URL", "http://localhost:30046"))
}

/// `prefix` and a suffix no other run or test shares, for reference data
/// that is never deleted and must have a unique name.
pub fn unique_name(prefix: &str) -> String {
    use std::sync::atomic::{AtomicU32, Ordering};
    static N: AtomicU32 = AtomicU32::new(0);
    let millis = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap()
        .as_millis();
    format!("{prefix} {millis}-{}", N.fetch_add(1, Ordering::Relaxed))
}

/// The ids in a list response's rows.
pub fn row_ids(list: &Value) -> Vec<i64> {
    list["rows"]
        .as_array()
        .expect("rows")
        .iter()
        .map(|r| r["id"].as_i64().unwrap())
        .collect()
}

// tests/fixtures/002_e2e_review.sql

/// Members: REVIEWER.
pub const TEAM_A: i64 = 940001;
/// Members: REVIEWER2.
pub const TEAM_B: i64 = 940002;
pub const ARCHIVED_TEAM: i64 = 940003;
/// In feasibility review for team A, overdue since 2026-01-01.
pub const OVERDUE_WOMBAT: i64 = 940010;
/// In feasibility review for team B, due tomorrow.
pub const DUE_SOON_WALLABY: i64 = 940011;

// ---------------------------------------------------------------------------
// The review workflow
// ---------------------------------------------------------------------------

/// The idea's current `updated_at`, for the next review write.
pub async fn stamp(id: &Value) -> Value {
    post_ok(
        &client(),
        &DIRECTOR,
        "idea/get",
        Some(serde_json::json!({"id": id})),
    )
    .await["updated_at"]
        .clone()
}

/// POST `review/<path>` as `user`.
pub async fn review(user: &TestUser, path: &str, body: Value) -> (StatusCode, Value) {
    post_any(&client(), user, &format!("review/{path}"), Some(body)).await
}

pub async fn review_ok(user: &TestUser, path: &str, body: Value) -> Value {
    post_ok(&client(), user, &format!("review/{path}"), Some(body)).await
}

/// Route the idea to `departments`, as the director.
pub async fn route(id: &Value, departments: Value) -> Value {
    review_ok(
        &DIRECTOR,
        "route",
        serde_json::json!({"id": id, "updated_at": stamp(id).await, "department_ids": departments}),
    )
    .await
}

/// Move the idea to `to` as `user`, with the request's other fields in
/// `extra`.
pub async fn move_to(user: &TestUser, id: &Value, to: &str, extra: Value) -> (StatusCode, Value) {
    let mut body = serde_json::json!({"id": id, "updated_at": stamp(id).await, "to_stage": to});
    for (k, v) in extra.as_object().unwrap() {
        body[k] = v.clone();
    }
    review(user, "transition", body).await
}

/// A feasibility summary to save, read at `updated_at`.
pub fn feasibility(updated_at: Value) -> Value {
    serde_json::json!({
        "updated_at": updated_at,
        "feasibility": "Feasible with the current stack.",
        "cost": "About $2,000.",
        "security": "No patron data.",
        "resources": "One week of ITS time.",
    })
}

/// Close the idea, so the queues don't fill up across runs.
pub async fn finish(id: &Value) {
    let (status, body) = move_to(
        &DIRECTOR,
        id,
        "closed_referred_out",
        serde_json::json!({"public_note": "Closed by the integration suite."}),
    )
    .await;
    assert_eq!(status, StatusCode::OK, "close: {body}");
}

// ---------------------------------------------------------------------------
// Notifications (odo-notify's in-app inbox, through the gateway)
// ---------------------------------------------------------------------------

/// `user`'s in-app notifications from `service`, newest first.
pub async fn inbox_from(client: &Client, user: &TestUser, service: &str) -> Vec<Value> {
    let resp = client
        .post(format!("{}/api/v1/odo/notify/inbox/list", gateway_base()))
        .bearer_auth(token(client, user).await)
        .json(&serde_json::json!({"source_service": service, "limit": 100}))
        .send()
        .await
        .expect("inbox request failed");
    assert_eq!(resp.status(), StatusCode::OK, "inbox of {}", user.username);
    let body: Value = resp.json().await.expect("inbox is JSON");
    body["notifications"]
        .as_array()
        .cloned()
        .unwrap_or_default()
}

/// `user`'s IdeaL notifications about idea `id`, as they stand.
pub async fn notifications_about(client: &Client, user: &TestUser, id: i64) -> Vec<Value> {
    inbox_from(client, user, "ideal")
        .await
        .into_iter()
        .filter(|n| n["source_entity_id"] == id)
        .collect()
}

/// Wait for `user`'s `template` notification about idea `id`: IdeaL sends
/// in the background, so it can lag the change by a moment.
pub async fn notification(client: &Client, user: &TestUser, template: &str, id: i64) -> Value {
    for _ in 0..40 {
        if let Some(n) = notifications_about(client, user, id)
            .await
            .into_iter()
            .find(|n| n["template_code"] == template)
        {
            return n;
        }
        tokio::time::sleep(std::time::Duration::from_millis(250)).await;
    }
    panic!("{} got no {template} about idea {id}", user.username);
}
