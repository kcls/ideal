//! me/get and me/preferences/update.

use integration_tests::*;
use serde_json::json;

fn perms(me: &serde_json::Value) -> Vec<&str> {
    me["permissions"]
        .as_array()
        .unwrap()
        .iter()
        .map(|p| p.as_str().unwrap())
        .collect()
}

#[tokio::test]
async fn each_role_sees_what_it_holds() {
    let c = client();
    let user = ["ideal.access", "ideal.idea.write"];
    let reviewer = [&user[..], &["ideal.review.access"]].concat();
    let director = [&reviewer[..], &["ideal.review.manage", "ideal.moderate"]].concat();
    let admin = [
        &director[..],
        &["ideal.reference.admin", "ideal.settings.admin"],
    ]
    .concat();
    for (who, expected) in [
        (&STAFF, user.to_vec()),
        (&REVIEWER, reviewer),
        (&DIRECTOR, director),
        (&ADMIN, admin),
    ] {
        let me = post_ok(&c, who, "me/get", None).await;
        assert_eq!(perms(&me), expected, "{}", who.username);
    }
}

#[tokio::test]
async fn me_names_the_caller() {
    let me = post_ok(&client(), &STAFF, "me/get", None).await;
    assert_eq!(me["user_uuid"], STAFF.uuid);
    let name = me["display_name"].as_str().expect("a display name");
    assert!(!name.trim().is_empty());
    assert_eq!(
        me["time_zone"], "America/Los_Angeles",
        "the root org unit's zone: odo's default root_timezone"
    );
}

#[tokio::test]
async fn preferences_default_on_and_round_trip() {
    // STAFF2 is this test's alone: no other test changes its preferences.
    let c = client();
    let set = |on: bool| json!({"email_notifications": on});

    let saved = post_ok(&c, &STAFF2, "me/preferences/update", Some(set(false))).await;
    assert_eq!(saved, set(false));
    let me = post_ok(&c, &STAFF2, "me/get", None).await;
    assert_eq!(me["preferences"], set(false));

    // Back to the default, so a re-run starts where this one did.
    let saved = post_ok(&c, &STAFF2, "me/preferences/update", Some(set(true))).await;
    assert_eq!(saved, set(true));
}

#[tokio::test]
async fn preferences_need_a_body() {
    let (status, _) = post_any(&client(), &STAFF, "me/preferences/update", None).await;
    assert!(status.is_client_error(), "{status}");
}
