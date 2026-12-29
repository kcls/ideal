//! attachment/add and attachment/remove, with real odo-asset uploads.

use integration_tests::*;
use reqwest::StatusCode;
use serde_json::{Value, json};

async fn upload_ok(user: &TestUser, name: &str) -> Value {
    let (status, file) = upload(&client(), user, name, "idea").await;
    assert_eq!(
        status,
        StatusCode::OK,
        "upload as {}: {file}",
        user.username
    );
    file
}

#[tokio::test]
async fn an_author_attaches_and_removes_their_upload() {
    let c = client();
    let idea = create_idea(&c, &STAFF, "E2E Attachment quoll").await;
    let id = idea["id"].clone();
    let file = upload_ok(&STAFF, "quoll-notes.txt").await;
    assert!(
        file["relative_path"]
            .as_str()
            .unwrap()
            .trim_start_matches('/')
            .starts_with("ideal/ideas/"),
        "odo-asset routes idea uploads to ideal/ideas: {file}"
    );

    let a = post_ok(
        &c,
        &STAFF,
        "attachment/add",
        Some(json!({"idea_id": id, "file_uuid": file["uuid"]})),
    )
    .await;
    assert_eq!(a["filename"], "quoll-notes.txt");
    assert_eq!(a["file_uuid"], file["uuid"]);
    assert_eq!(a["uploaded_by"]["uuid"], STAFF.uuid);
    let got = post_ok(&c, &STAFF2, "idea/get", Some(json!({"id": id}))).await;
    assert_eq!(got["attachments"].as_array().unwrap().len(), 1);

    let (status, err) = post_any(
        &c,
        &STAFF,
        "attachment/add",
        Some(json!({"idea_id": id, "file_uuid": file["uuid"]})),
    )
    .await;
    assert_eq!(status, StatusCode::CONFLICT);
    assert_eq!(err["code"], "ATTACHMENT_EXISTS");

    // Only who may edit the idea removes one.
    let (status, _) = post_any(
        &c,
        &STAFF2,
        "attachment/remove",
        Some(json!({"id": a["id"]})),
    )
    .await;
    assert_eq!(status, StatusCode::FORBIDDEN);
    post_ok(
        &c,
        &STAFF,
        "attachment/remove",
        Some(json!({"id": a["id"]})),
    )
    .await;
    let got = post_ok(&c, &STAFF, "idea/get", Some(json!({"id": id}))).await;
    assert_eq!(got["attachments"], json!([]));
    let (status, _) = post_any(
        &c,
        &STAFF,
        "attachment/remove",
        Some(json!({"id": a["id"]})),
    )
    .await;
    assert_eq!(status, StatusCode::NOT_FOUND);

    post_ok(&c, &STAFF, "idea/withdraw", Some(json!({"id": id}))).await;
}

#[tokio::test]
async fn only_your_own_uploads_attach() {
    let c = client();
    let theirs = create_idea(&c, &STAFF2, "E2E Attachment numbat").await;
    let staffs_file = upload_ok(&STAFF, "numbat.txt").await;
    let (status, err) = post_any(
        &c,
        &STAFF2,
        "attachment/add",
        Some(json!({"idea_id": theirs["id"], "file_uuid": staffs_file["uuid"]})),
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST, "{err}");

    let (status, _) = post_any(
        &c,
        &STAFF2,
        "attachment/add",
        Some(json!({"idea_id": theirs["id"], "file_uuid": "00000000-0000-4000-a000-00000000dead"})),
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST, "unknown file");

    post_ok(
        &c,
        &STAFF2,
        "idea/withdraw",
        Some(json!({"id": theirs["id"]})),
    )
    .await;
}

#[tokio::test]
async fn an_idea_under_review_takes_no_attachments_from_its_author() {
    let file = upload_ok(&STAFF2, "kiosk.txt").await;
    let (status, err) = post_any(
        &client(),
        &STAFF2,
        "attachment/add",
        Some(json!({"idea_id": ZEBRACORN_KIOSK, "file_uuid": file["uuid"]})),
    )
    .await;
    assert_eq!(status, StatusCode::CONFLICT);
    assert_eq!(err["code"], "IDEA_LOCKED");
}
