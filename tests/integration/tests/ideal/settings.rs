//! settings/get and settings/update.
//!
//! The update test changes shared settings and puts them back, so it is
//! the only test here that writes; anything else reading settings must not
//! depend on their values.

use integration_tests::*;
use reqwest::StatusCode;
use serde_json::{Value, json};

const FIELDS: [&str; 4] = [
    "feasibility_sla_days",
    "feasibility_due_soon_days",
    "panel_default_weekday",
    "panel_default_week_of_month",
];

fn body(settings: &Value, updated_at: &Value) -> Value {
    let mut b = json!({"updated_at": updated_at});
    for f in FIELDS {
        b[f] = settings[f].clone();
    }
    b
}

#[tokio::test]
async fn every_user_can_read_the_settings() {
    let s = post_ok(&client(), &STAFF, "settings/get", None).await;
    for f in FIELDS {
        assert!(s[f].is_i64(), "{f}: {s}");
    }
}

#[tokio::test]
async fn an_admin_updates_the_settings_against_what_they_read() {
    let c = client();
    let original = post_ok(&c, &ADMIN, "settings/get", None).await;
    let stamp = original["updated_at"].clone();

    // Only ideal.settings.admin may write.
    for who in [&STAFF, &DIRECTOR] {
        let (status, _) = post_any(&c, who, "settings/update", Some(body(&original, &stamp))).await;
        assert_eq!(status, StatusCode::FORBIDDEN, "{}", who.username);
    }

    // Out of range: refused, naming the field.
    let mut bad = body(&original, &stamp);
    bad["panel_default_weekday"] = json!(7);
    let (status, err) = post_any(&c, &ADMIN, "settings/update", Some(bad)).await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert!(
        err["message"]
            .as_str()
            .unwrap_or_default()
            .contains("panel_default_weekday"),
        "{err}"
    );

    // A stale read: refused.
    let (status, err) = post_any(
        &c,
        &ADMIN,
        "settings/update",
        Some(body(&original, &json!("2000-01-01T00:00:00Z"))),
    )
    .await;
    assert_eq!(status, StatusCode::CONFLICT);
    assert_eq!(err["code"], "SETTINGS_CHANGED");

    // A change: saved, with a new stamp.
    let mut changed = body(&original, &stamp);
    let sla = original["feasibility_sla_days"].as_i64().unwrap();
    let new_sla = if sla == 365 { 364 } else { sla + 1 };
    changed["feasibility_sla_days"] = json!(new_sla);
    let saved = post_ok(&c, &ADMIN, "settings/update", Some(changed.clone())).await;
    assert_eq!(saved["feasibility_sla_days"], new_sla);
    assert_ne!(saved["updated_at"], stamp);

    // The old stamp no longer works.
    let (status, _) = post_any(&c, &ADMIN, "settings/update", Some(changed)).await;
    assert_eq!(status, StatusCode::CONFLICT);

    // Put it back.
    let restored = post_ok(
        &c,
        &ADMIN,
        "settings/update",
        Some(body(&original, &saved["updated_at"])),
    )
    .await;
    for f in FIELDS {
        assert_eq!(restored[f], original[f], "{f}");
    }
}
