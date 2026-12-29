//! comment/list, create, update, delete.

use integration_tests::*;
use reqwest::StatusCode;
use serde_json::{Value, json};

async fn comments(user: &TestUser, idea_id: &Value) -> Vec<Value> {
    post_ok(
        &client(),
        user,
        "comment/list",
        Some(json!({"idea_id": idea_id})),
    )
    .await["rows"]
        .as_array()
        .unwrap()
        .clone()
}

#[tokio::test]
async fn the_fixture_thread_reads_in_order() {
    let rows = comments(&STAFF, &json!(ZEBRACORN_LOUNGE)).await;
    let ids: Vec<i64> = rows.iter().map(|r| r["id"].as_i64().unwrap()).collect();
    assert_eq!(
        ids,
        vec![940001, 940002],
        "the deleted root without replies is left out"
    );
    assert_eq!(rows[0]["parent_id"], Value::Null);
    assert_eq!(rows[0]["author"]["uuid"], STAFF2.uuid);
    assert_eq!(rows[0]["can_edit"], false);
    assert_eq!(rows[1]["parent_id"], 940001);
    assert_eq!(rows[1]["can_edit"], true, "staff wrote the reply");
}

#[tokio::test]
async fn a_thread_is_one_level_deep_and_deletes_leave_placeholders() {
    let c = client();
    let idea = create_idea(&c, &STAFF, "E2E Comment thread okapi").await;
    let id = idea["id"].clone();
    let say = |who: &'static TestUser, body: &'static str, parent: Option<Value>| {
        let c = c.clone();
        let id = id.clone();
        async move {
            post_ok(
                &c,
                who,
                "comment/create",
                Some(json!({"idea_id": id, "body": body, "parent_id": parent})),
            )
            .await
        }
    };

    let root = say(&STAFF2, "First!", None).await;
    assert_eq!(root["parent_id"], Value::Null);
    let reply = say(&STAFF, "Thanks.", Some(root["id"].clone())).await;
    assert_eq!(reply["parent_id"], root["id"]);
    let nested = say(&REVIEWER, "Agreed.", Some(reply["id"].clone())).await;
    assert_eq!(
        nested["parent_id"], root["id"],
        "a reply to a reply joins the root"
    );

    let as_staff2 = post_ok(&c, &STAFF2, "idea/get", Some(json!({"id": id}))).await;
    assert_eq!(as_staff2["following"], true, "commenters follow");
    assert_eq!(as_staff2["comment_count"], 3);

    // Authors edit their own; nobody else's.
    let edited = post_ok(
        &c,
        &STAFF2,
        "comment/update",
        Some(json!({"id": root["id"], "body": "First, edited."})),
    )
    .await;
    assert_eq!(edited["body"], "First, edited.");
    assert!(edited["edited_at"].is_string());
    let (status, _) = post_any(
        &c,
        &STAFF,
        "comment/update",
        Some(json!({"id": root["id"], "body": "Hijack"})),
    )
    .await;
    assert_eq!(status, StatusCode::FORBIDDEN);
    let (status, _) = post_any(
        &c,
        &STAFF,
        "comment/delete",
        Some(json!({"id": root["id"]})),
    )
    .await;
    assert_eq!(status, StatusCode::FORBIDDEN);

    // Deleting the root leaves a placeholder over its replies.
    post_ok(
        &c,
        &STAFF2,
        "comment/delete",
        Some(json!({"id": root["id"]})),
    )
    .await;
    let rows = comments(&STAFF, &id).await;
    assert_eq!(rows.len(), 3);
    assert_eq!(rows[0]["deleted"], true);
    assert_eq!(rows[0]["body"], Value::Null);
    assert_eq!(rows[0]["author"], Value::Null);
    let got = post_ok(&c, &STAFF, "idea/get", Some(json!({"id": id}))).await;
    assert_eq!(got["comment_count"], 2);
    let (status, _) = post_any(
        &c,
        &STAFF2,
        "comment/delete",
        Some(json!({"id": root["id"]})),
    )
    .await;
    assert_eq!(status, StatusCode::NOT_FOUND);

    // Replies must hang off a live comment on the same idea.
    let (status, _) = post_any(
        &c,
        &STAFF,
        "comment/create",
        Some(json!({"idea_id": id, "body": "x", "parent_id": root["id"]})),
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST, "deleted parent");
    let (status, _) = post_any(
        &c,
        &STAFF,
        "comment/create",
        Some(json!({"idea_id": id, "body": "x", "parent_id": 940001})),
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST, "another idea's comment");
    let (status, _) = post_any(
        &c,
        &STAFF,
        "comment/create",
        Some(json!({"idea_id": id, "body": "   "})),
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST);

    post_ok(&c, &STAFF, "idea/withdraw", Some(json!({"id": id}))).await;
}

#[tokio::test]
async fn hidden_and_withdrawn_ideas_take_no_comments() {
    let c = client();
    for id in [HIDDEN_MARMOT, WITHDRAWN_OCELOT] {
        let (status, _) = post_any(
            &c,
            &STAFF,
            "comment/create",
            Some(json!({"idea_id": id, "body": "Hello"})),
        )
        .await;
        assert_eq!(status, StatusCode::NOT_FOUND, "{id}");
        let (status, _) = post_any(&c, &STAFF, "comment/list", Some(json!({"idea_id": id}))).await;
        assert_eq!(status, StatusCode::NOT_FOUND, "{id}");
    }
}
