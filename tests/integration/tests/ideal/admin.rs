//! The admin's reference data: categories (with covers), departments and
//! their members. Nothing here is ever deleted, so each test makes its own
//! rows under unique names and retires them at the end.

use integration_tests::*;
use reqwest::StatusCode;
use serde_json::{Value, json};

fn category(name: &str) -> Value {
    json!({"name": name, "description": "Made by the integration suite.", "display_order": 950})
}

/// The row's fields with `changes` applied, read at its `updated_at`, as an
/// update sends them.
fn edit(row: &Value, changes: Value) -> Value {
    let mut body = row.clone();
    for (k, v) in changes.as_object().unwrap() {
        body[k] = v.clone();
    }
    body
}

fn names(list: &Value) -> Vec<String> {
    list["rows"]
        .as_array()
        .unwrap()
        .iter()
        .map(|r| r["name"].as_str().unwrap().to_string())
        .collect()
}

#[tokio::test]
async fn admins_create_edit_and_retire_categories() {
    let c = client();
    let name = unique_name("E2E Admin category");
    for user in [&STAFF, &DIRECTOR] {
        let (status, _) = post_any(&c, user, "category/create", Some(category(&name))).await;
        assert_eq!(status, StatusCode::FORBIDDEN, "{}", user.username);
    }

    let row = post_ok(&c, &ADMIN, "category/create", Some(category(&name))).await;
    assert_eq!(row["name"], name.as_str());
    assert_eq!(row["is_active"], true);
    assert!(row["cover_file_uuid"].is_null());

    let (status, err) = post_any(
        &c,
        &ADMIN,
        "category/create",
        Some(category(&name.to_uppercase())),
    )
    .await;
    assert_eq!(
        (status, &err["code"], &err["field"]),
        (
            StatusCode::CONFLICT,
            &json!("CATEGORY_EXISTS"),
            &json!("name")
        ),
        "{err}"
    );

    // A cover is an image uploaded as a category cover.
    let (status, cover) = upload_bytes(&c, &ADMIN, "cover.png", PNG, "photo", "category").await;
    assert_eq!(status, StatusCode::OK, "{cover}");
    assert!(
        cover["relative_path"]
            .as_str()
            .unwrap()
            .trim_start_matches('/')
            .starts_with("ideal/categories/"),
        "{cover}"
    );
    let (status, attachment) = upload(&c, &ADMIN, "not-a-cover.txt", "idea").await;
    assert_eq!(status, StatusCode::OK, "{attachment}");
    let (status, err) = post_any(
        &c,
        &ADMIN,
        "category/update",
        Some(edit(&row, json!({"cover_file_uuid": attachment["uuid"]}))),
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST, "{err}");

    let row = post_ok(
        &c,
        &ADMIN,
        "category/update",
        Some(edit(
            &row,
            json!({"cover_file_uuid": cover["uuid"], "display_order": 951}),
        )),
    )
    .await;
    assert_eq!(row["cover_file_uuid"], cover["uuid"]);
    assert_eq!(row["display_order"], 951);
    assert!(names(&post_ok(&c, &STAFF, "category/list", None).await).contains(&name));

    // An update made from a stale read is refused.
    let (status, err) = post_any(
        &c,
        &ADMIN,
        "category/update",
        Some(edit(
            &row,
            json!({"updated_at": "2020-01-01T00:00:00Z", "display_order": 1}),
        )),
    )
    .await;
    assert_eq!(
        (status, &err["code"]),
        (StatusCode::CONFLICT, &json!("CATEGORY_CHANGED"))
    );

    // Retired: no longer offered, still listed when asked.
    let row = post_ok(
        &c,
        &ADMIN,
        "category/update",
        Some(edit(&row, json!({"is_active": false}))),
    )
    .await;
    assert_eq!(row["is_active"], false);
    assert!(!names(&post_ok(&c, &STAFF, "category/list", None).await).contains(&name));
    let all = post_ok(
        &c,
        &STAFF,
        "category/list",
        Some(json!({"include_inactive": true})),
    )
    .await;
    assert!(names(&all).contains(&name));
}

/// The department's member uuids.
fn members(department: &Value) -> Vec<&str> {
    department["members"]
        .as_array()
        .unwrap()
        .iter()
        .map(|m| m["uuid"].as_str().unwrap())
        .collect()
}

async fn new_department(c: &reqwest::Client, prefix: &str) -> Value {
    post_ok(
        c,
        &ADMIN,
        "department/create",
        Some(json!({"name": unique_name(prefix), "description": "Made by the integration suite."})),
    )
    .await
}

async fn archive(c: &reqwest::Client, department: &Value) {
    let id = department["id"].clone();
    let list = post_ok(
        c,
        &ADMIN,
        "department/list",
        Some(json!({"include_inactive": true})),
    )
    .await;
    let current = list["rows"]
        .as_array()
        .unwrap()
        .iter()
        .find(|d| d["id"] == id)
        .expect("listed")
        .clone();
    post_ok(
        c,
        &ADMIN,
        "department/update",
        Some(edit(&current, json!({"is_active": false}))),
    )
    .await;
}

#[tokio::test]
async fn admins_manage_departments_and_their_members() {
    let c = client();
    let (status, _) = post_any(
        &c,
        &DIRECTOR,
        "department/create",
        Some(json!({"name": unique_name("E2E Refused department")})),
    )
    .await;
    assert_eq!(status, StatusCode::FORBIDDEN);

    let d = new_department(&c, "E2E Admin department").await;
    let id = d["id"].clone();
    assert!(members(&d).is_empty());
    assert_eq!(d["is_active"], true);
    let (status, err) = post_any(
        &c,
        &ADMIN,
        "department/create",
        Some(json!({"name": d["name"].as_str().unwrap().to_lowercase()})),
    )
    .await;
    assert_eq!(
        (status, &err["code"]),
        (StatusCode::CONFLICT, &json!("DEPARTMENT_EXISTS"))
    );

    // Members are Odo users; adding one twice changes nothing.
    let member = json!({"department_id": id, "user_uuid": REVIEWER2.uuid});
    let (status, _) = post_any(&c, &DIRECTOR, "department/member/add", Some(member.clone())).await;
    assert_eq!(status, StatusCode::FORBIDDEN);
    let d = post_ok(&c, &ADMIN, "department/member/add", Some(member.clone())).await;
    assert_eq!(members(&d), [REVIEWER2.uuid]);
    let d = post_ok(&c, &ADMIN, "department/member/add", Some(member.clone())).await;
    assert_eq!(members(&d), [REVIEWER2.uuid]);
    let (status, err) = post_any(
        &c,
        &ADMIN,
        "department/member/add",
        Some(json!({"department_id": id, "user_uuid": "e2e00000-0000-4000-a000-0000000004ff"})),
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST, "{err}");

    // The new member sees it as theirs.
    let theirs = post_ok(&c, &REVIEWER2, "department/list", None).await;
    let row = theirs["rows"]
        .as_array()
        .unwrap()
        .iter()
        .find(|r| r["id"] == id)
        .expect("listed");
    assert_eq!(row["mine"], true);

    // Renamed, then a stale update is refused.
    let renamed = format!("{} renamed", d["name"].as_str().unwrap());
    let d = post_ok(
        &c,
        &ADMIN,
        "department/update",
        Some(edit(&d, json!({"name": renamed}))),
    )
    .await;
    assert_eq!(d["name"], renamed.as_str());
    let (status, err) = post_any(
        &c,
        &ADMIN,
        "department/update",
        Some(edit(&d, json!({"updated_at": "2020-01-01T00:00:00Z"}))),
    )
    .await;
    assert_eq!(
        (status, &err["code"]),
        (StatusCode::CONFLICT, &json!("DEPARTMENT_CHANGED"))
    );

    let removed = post_ok(&c, &ADMIN, "department/member/remove", Some(member.clone())).await;
    assert!(members(&removed["department"]).is_empty());
    assert_eq!(removed["cleared_manager"], json!([]));
    let (status, _) = post_any(&c, &ADMIN, "department/member/remove", Some(member)).await;
    assert_eq!(status, StatusCode::NOT_FOUND);

    // Archived: listed only when asked, and no longer routed to.
    archive(&c, &d).await;
    let active = post_ok(&c, &ADMIN, "department/list", None).await;
    assert!(!row_ids(&active).contains(&id.as_i64().unwrap()));
    let idea = create_idea(&c, &STAFF, "E2E Admin archived routing").await;
    let (status, err) = review(
        &DIRECTOR,
        "route",
        json!({"id": idea["id"], "updated_at": idea["updated_at"], "department_ids": [id]}),
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST, "{err}");
    post_ok(&c, &STAFF, "idea/withdraw", Some(json!({"id": idea["id"]}))).await;
}

#[tokio::test]
async fn removing_a_member_clears_them_as_manager_where_no_department_keeps_them() {
    let c = client();
    let d = new_department(&c, "E2E Manager department").await;
    let dept = d["id"].clone();
    post_ok(
        &c,
        &ADMIN,
        "department/member/add",
        Some(json!({"department_id": dept, "user_uuid": REVIEWER2.uuid})),
    )
    .await;

    // REVIEWER2 manages two ideas: one reviewed by the new department
    // alone, one by it and team B, which they are also a member of.
    let alone = create_idea(&c, &STAFF, "E2E Manager wombat").await["id"].clone();
    let shared = create_idea(&c, &STAFF, "E2E Manager wallaby").await["id"].clone();
    route(&alone, json!([dept])).await;
    route(&shared, json!([dept, TEAM_B])).await;
    for id in [&alone, &shared] {
        review_ok(
            &DIRECTOR,
            "manager",
            json!({"id": id, "updated_at": stamp(id).await, "responsible_manager": REVIEWER2.uuid}),
        )
        .await;
    }

    let removed = post_ok(
        &c,
        &ADMIN,
        "department/member/remove",
        Some(json!({"department_id": dept, "user_uuid": REVIEWER2.uuid})),
    )
    .await;
    assert_eq!(removed["cleared_manager"], json!([alone]));

    let manager = |idea: Value| idea["responsible_manager"]["uuid"].clone();
    let a = post_ok(&c, &DIRECTOR, "idea/get", Some(json!({"id": alone}))).await;
    assert!(manager(a).is_null());
    let s = post_ok(&c, &DIRECTOR, "idea/get", Some(json!({"id": shared}))).await;
    assert_eq!(manager(s), REVIEWER2.uuid);
    let history = review_ok(&DIRECTOR, "history", json!({"id": alone})).await;
    let last = history["rows"].as_array().unwrap().last().unwrap().clone();
    assert_eq!(last["kind"], "manager_assigned", "{last}");
    assert_eq!(last["actor"]["uuid"], ADMIN.uuid);
    assert!(last["detail"]["manager"].is_null(), "{last}");

    finish(&alone).await;
    finish(&shared).await;
    archive(&c, &d).await;
}
