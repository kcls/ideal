//! Hiding and restoring ideas and comments (moderators: directors and
//! admins), what everyone else then sees, and the author's notice.

use integration_tests::*;
use reqwest::StatusCode;
use serde_json::{Value, json};

const IDEA_HIDDEN: &str = "ideal-idea-hidden";
const COMMENT_HIDDEN: &str = "ideal-comment-hidden";
const COMMENT: &str = "ideal-idea-comment";

fn hide(id: &Value, reason: &str, note: Option<&str>, notify_author: bool) -> Value {
    json!({"id": id, "reason": reason, "note": note, "notify_author": notify_author})
}

async fn status_of(c: &reqwest::Client, user: &TestUser, path: &str, id: &Value) -> StatusCode {
    post_any(c, user, path, Some(json!({"id": id}))).await.0
}

#[tokio::test]
async fn moderators_hide_and_restore_an_idea() {
    let c = client();
    let idea = create_idea(&c, &STAFF, "E2E Moderated numbat").await;
    let id = idea["id"].clone();
    let n_id = id.as_i64().unwrap();

    for user in [&STAFF, &REVIEWER] {
        let (status, _) =
            post_any(&c, user, "idea/hide", Some(hide(&id, "spam", None, false))).await;
        assert_eq!(status, StatusCode::FORBIDDEN, "{}", user.username);
    }
    for (reason, note) in [("rude", None), ("other", None), ("other", Some("  "))] {
        let (status, err) = post_any(
            &c,
            &DIRECTOR,
            "idea/hide",
            Some(hide(&id, reason, note, false)),
        )
        .await;
        assert_eq!(status, StatusCode::BAD_REQUEST, "{reason}: {err}");
    }

    let note = "Zorblax: looks like an advert.";
    post_ok(
        &c,
        &DIRECTOR,
        "idea/hide",
        Some(hide(&id, "spam", Some(note), true)),
    )
    .await;
    let (status, err) = post_any(
        &c,
        &DIRECTOR,
        "idea/hide",
        Some(hide(&id, "spam", None, false)),
    )
    .await;
    assert_eq!(
        (status, &err["code"]),
        (StatusCode::CONFLICT, &json!("ALREADY_HIDDEN"))
    );

    // Gone for everyone else, its author included.
    for user in [&STAFF, &STAFF2, &REVIEWER] {
        assert_eq!(
            status_of(&c, user, "idea/get", &id).await,
            StatusCode::NOT_FOUND,
            "{}",
            user.username
        );
    }
    let mine = post_ok(&c, &STAFF, "idea/list", Some(json!({"mine": true}))).await;
    assert!(!row_ids(&mine).contains(&n_id));

    // Moderators see it, marked, with why.
    let seen = post_ok(&c, &DIRECTOR, "idea/get", Some(json!({"id": id}))).await;
    assert_eq!(seen["hidden"], true);
    let m = &seen["moderation"];
    assert_eq!(
        (&m["reason"], &m["note"], &m["hidden_by"]["uuid"]),
        (&json!("spam"), &json!(note), &json!(DIRECTOR.uuid)),
        "{seen}"
    );
    let hidden = post_ok(
        &c,
        &ADMIN,
        "idea/list",
        Some(json!({"include_hidden": true, "mine": false})),
    )
    .await;
    assert!(row_ids(&hidden).contains(&n_id));

    // The author is told why, without the note, and with no link to an
    // idea they can no longer open.
    let notice = notification(&c, &STAFF, IDEA_HIDDEN, n_id).await;
    assert!(notice["action_url"].is_null(), "{notice}");
    let body = notice["body"].as_str().unwrap();
    assert!(body.contains("Spam or advertising"), "{body}");
    assert!(!notice.to_string().contains("Zorblax"), "{notice}");

    // Nobody hears of a hidden idea: its follower (the author) gets no
    // word of a moderator's comment until it is restored.
    post_ok(
        &c,
        &DIRECTOR,
        "comment/create",
        Some(json!({"idea_id": id, "body": "Said while hidden."})),
    )
    .await;

    let history = review_ok(&DIRECTOR, "history", json!({"id": id})).await;
    let hid = history["rows"]
        .as_array()
        .unwrap()
        .iter()
        .find(|r| r["kind"] == "idea_hidden")
        .expect("in the history")
        .clone();
    assert_eq!(
        (&hid["note"], &hid["detail"]["reason"]),
        (&json!(note), &json!("spam"))
    );

    let (status, _) = post_any(&c, &STAFF, "idea/restore", Some(json!({"id": id}))).await;
    assert_eq!(status, StatusCode::FORBIDDEN);
    post_ok(
        &c,
        &DIRECTOR,
        "idea/restore",
        Some(json!({"id": id, "note": "Checked with the author."})),
    )
    .await;
    let (status, err) = post_any(&c, &DIRECTOR, "idea/restore", Some(json!({"id": id}))).await;
    assert_eq!(
        (status, &err["code"]),
        (StatusCode::CONFLICT, &json!("NOT_HIDDEN"))
    );
    let back = post_ok(&c, &STAFF, "idea/get", Some(json!({"id": id}))).await;
    assert_eq!(back["hidden"], false);
    assert!(back["moderation"].is_null());

    post_ok(
        &c,
        &DIRECTOR,
        "comment/create",
        Some(json!({"idea_id": id, "body": "Said once restored."})),
    )
    .await;
    notification(&c, &STAFF, COMMENT, n_id).await;
    let comments: Vec<Value> = notifications_about(&c, &STAFF, n_id)
        .await
        .into_iter()
        .filter(|n| n["template_code"] == COMMENT)
        .collect();
    assert_eq!(
        comments.len(),
        1,
        "only the comment made once restored: {comments:?}"
    );
    assert_eq!(comments[0]["body"], "Said once restored.");

    post_ok(&c, &STAFF, "idea/withdraw", Some(json!({"id": id}))).await;
}

/// The comment `id` as `user` sees it in the idea's thread, if they do.
async fn seen_comment(
    c: &reqwest::Client,
    user: &TestUser,
    idea: &Value,
    id: &Value,
) -> Option<Value> {
    post_ok(c, user, "comment/list", Some(json!({"idea_id": idea}))).await["rows"]
        .as_array()
        .unwrap()
        .iter()
        .find(|r| r["id"] == *id)
        .cloned()
}

#[tokio::test]
async fn moderators_hide_and_restore_a_comment() {
    let c = client();
    let idea = create_idea(&c, &STAFF, "E2E Moderated bilby").await;
    let idea_id = idea["id"].clone();
    let comment = post_ok(
        &c,
        &STAFF2,
        "comment/create",
        Some(json!({"idea_id": idea_id, "body": "Buy my seeds at a discount."})),
    )
    .await;
    let id = comment["id"].clone();
    post_ok(
        &c,
        &STAFF,
        "comment/create",
        Some(json!({"idea_id": idea_id, "body": "No thanks.", "parent_id": id})),
    )
    .await;

    let (status, _) = post_any(
        &c,
        &STAFF,
        "comment/hide",
        Some(hide(&id, "spam", None, false)),
    )
    .await;
    assert_eq!(status, StatusCode::FORBIDDEN);
    post_ok(
        &c,
        &DIRECTOR,
        "comment/hide",
        Some(hide(&id, "spam", Some("Zorblax: selling."), true)),
    )
    .await;

    // A placeholder for everyone else, its reply keeping the thread.
    let theirs = seen_comment(&c, &STAFF, &idea_id, &id)
        .await
        .expect("a placeholder");
    assert_eq!(theirs["hidden"], true);
    assert!(
        theirs["body"].is_null() && theirs["moderation"].is_null(),
        "{theirs}"
    );
    let moderators = seen_comment(&c, &DIRECTOR, &idea_id, &id).await.unwrap();
    assert_eq!(moderators["body"], "Buy my seeds at a discount.");
    assert_eq!(moderators["moderation"]["reason"], "spam");

    // Its author can't change it, nor anyone reply to it.
    let (status, err) = post_any(
        &c,
        &STAFF2,
        "comment/update",
        Some(json!({"id": id, "body": "Edited."})),
    )
    .await;
    assert_eq!(
        (status, &err["code"]),
        (StatusCode::CONFLICT, &json!("COMMENT_HIDDEN"))
    );
    let (status, _) = post_any(
        &c,
        &STAFF,
        "comment/create",
        Some(json!({"idea_id": idea_id, "body": "Hm.", "parent_id": id})),
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST);

    // Its author is told, with a link to the idea, which they still see.
    let n_id = idea_id.as_i64().unwrap();
    let notice = notification(&c, &STAFF2, COMMENT_HIDDEN, n_id).await;
    assert_eq!(notice["action_url"], format!("/ideas/{n_id}"));
    let body = notice["body"].as_str().unwrap();
    assert!(
        body.contains("Spam or advertising") && body.contains("Buy my seeds"),
        "{body}"
    );
    assert!(!body.contains("Zorblax"), "{body}");

    let history = review_ok(&DIRECTOR, "history", json!({"id": idea_id})).await;
    assert!(
        history["rows"]
            .as_array()
            .unwrap()
            .iter()
            .any(|r| r["kind"] == "comment_hidden" && r["detail"]["reason"] == "spam")
    );

    post_ok(&c, &ADMIN, "comment/restore", Some(json!({"id": id}))).await;
    let back = seen_comment(&c, &STAFF, &idea_id, &id).await.unwrap();
    assert_eq!(
        (&back["hidden"], &back["body"]),
        (&json!(false), &json!("Buy my seeds at a discount."))
    );

    // A deleted comment can't be hidden.
    post_ok(&c, &STAFF2, "comment/delete", Some(json!({"id": id}))).await;
    let (status, _) = post_any(
        &c,
        &DIRECTOR,
        "comment/hide",
        Some(hide(&id, "spam", None, false)),
    )
    .await;
    assert_eq!(status, StatusCode::NOT_FOUND);

    post_ok(&c, &STAFF, "idea/withdraw", Some(json!({"id": idea_id}))).await;
}
