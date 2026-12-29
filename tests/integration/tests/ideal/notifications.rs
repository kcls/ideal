//! Notifications: who hears about what, read from odo-notify's in-app
//! inbox scoped to IdeaL. IdeaL sends in the background, so a check for a
//! notification waits for it; a check that someone heard nothing comes
//! after another recipient of the same send has it.

use integration_tests::*;
use reqwest::StatusCode;
use serde_json::{Value, json};

const STAGE: &str = "ideal-idea-stage";
const DECISION: &str = "ideal-idea-decision";
const COMMENT: &str = "ideal-idea-comment";
const ROUTED: &str = "ideal-idea-routed";
const ASSIGNED: &str = "ideal-idea-assigned";

fn kinds(list: &[Value]) -> Vec<&str> {
    list.iter()
        .map(|n| n["template_code"].as_str().unwrap_or(""))
        .collect()
}

#[tokio::test]
async fn followers_hear_of_comments_but_not_of_their_own() {
    let c = client();
    let idea = create_idea(&c, &STAFF, "E2E Notify numbat").await;
    let id = idea["id"].as_i64().unwrap();

    post_ok(
        &c,
        &STAFF2,
        "comment/create",
        Some(json!({"idea_id": id, "body": "Count me in.\n\nI can help."})),
    )
    .await;
    let n = notification(&c, &STAFF, COMMENT, id).await;
    assert_eq!(n["action_url"], format!("/ideas/{id}"));
    assert_eq!(n["body"], "Count me in. I can help.");
    let title = n["title"].as_str().unwrap();
    assert!(
        title.starts_with("E2E IdeaL Staff Two commented on")
            && title.contains("E2E Notify numbat"),
        "{title}"
    );
    assert!(
        notifications_about(&c, &STAFF2, id).await.is_empty(),
        "the commenter follows now, but hears nothing of their own comment"
    );

    // The author's reply reaches the commenter, who follows now.
    post_ok(
        &c,
        &STAFF,
        "comment/create",
        Some(json!({"idea_id": id, "body": "Thanks!"})),
    )
    .await;
    notification(&c, &STAFF2, COMMENT, id).await;

    // IdeaL's notifications stay out of other apps' inboxes.
    assert!(!inbox_from(&c, &STAFF, "current").await.iter().any(|n| {
        n["source_entity_id"] == id
            && n["template_code"]
                .as_str()
                .unwrap_or("")
                .starts_with("ideal-")
    }),);
    post_ok(&c, &STAFF, "idea/withdraw", Some(json!({"id": id}))).await;
}

#[tokio::test]
async fn reviewers_hear_of_routing_and_followers_of_progress() {
    let c = client();
    let idea = create_idea(&c, &STAFF, "E2E Notify bettong").await;
    let id = idea["id"].clone();
    let n_id = id.as_i64().unwrap();

    // Routing reaches team A's member, not team B's.
    route(&id, json!([TEAM_A])).await;
    let routed = notification(&c, &REVIEWER, ROUTED, n_id).await;
    assert_eq!(routed["action_url"], format!("/review/{n_id}"));
    assert!(
        routed["title"]
            .as_str()
            .unwrap()
            .contains("E2E Review Team A"),
        "{routed}"
    );
    assert!(notifications_about(&c, &REVIEWER2, n_id).await.is_empty());

    review_ok(
        &DIRECTOR,
        "manager",
        json!({"id": id, "updated_at": stamp(&id).await, "responsible_manager": REVIEWER.uuid}),
    )
    .await;
    notification(&c, &REVIEWER, ASSIGNED, n_id).await;

    // A stage change reaches the author (a follower) with its public note.
    let (status, _) = move_to(
        &DIRECTOR,
        &id,
        "feasibility_review",
        json!({"public_note": "Team A is looking at cost."}),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    let moved = notification(&c, &STAFF, STAGE, n_id).await;
    assert!(
        moved["title"]
            .as_str()
            .unwrap()
            .ends_with("moved to Feasibility Review"),
        "{moved}"
    );
    assert!(
        moved["body"]
            .as_str()
            .unwrap()
            .contains("Team A is looking at cost.")
    );

    // The panel's decision, with its reasons.
    let mut body = feasibility(Value::Null);
    body["id"] = id.clone();
    review_ok(&REVIEWER, "feasibility/save", body).await;
    assert_eq!(
        move_to(&REVIEWER, &id, "panel_review", json!({})).await.0,
        StatusCode::OK
    );
    review_ok(
        &DIRECTOR,
        "panel-decision",
        json!({
            "id": id, "updated_at": stamp(&id).await, "outcome": "approved",
            "rationale": "Cheap and popular.",
        }),
    )
    .await;
    let decided = notification(&c, &STAFF, DECISION, n_id).await;
    let text = decided["body"].as_str().unwrap();
    assert!(
        text.contains("Approved")
            && text.contains("Scoping & Planning")
            && text.contains("Cheap and popular."),
        "{text}"
    );

    // An internal reason stays internal.
    let (status, _) = move_to(
        &DIRECTOR,
        &id,
        "submitted",
        json!({"note": "Zorblax budget line is frozen."}),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    let mut back = None;
    for _ in 0..40 {
        back = notifications_about(&c, &STAFF, n_id)
            .await
            .into_iter()
            .find(|n| {
                n["title"]
                    .as_str()
                    .unwrap_or("")
                    .ends_with("moved to Submitted")
            });
        if back.is_some() {
            break;
        }
        tokio::time::sleep(std::time::Duration::from_millis(250)).await;
    }
    let back = back.expect("the return to intake reaches the author");
    assert!(!back.to_string().contains("Zorblax"), "{back}");

    // The director acted throughout and follows nothing here: nothing.
    assert!(
        notifications_about(&c, &DIRECTOR, n_id).await.is_empty(),
        "{:?}",
        kinds(&notifications_about(&c, &DIRECTOR, n_id).await)
    );
    post_ok(&c, &STAFF, "idea/withdraw", Some(json!({"id": id}))).await;
}
