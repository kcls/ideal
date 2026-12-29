//! category/list and goal/list.

use integration_tests::*;
use serde_json::json;

fn names(list: &serde_json::Value) -> Vec<&str> {
    list["rows"]
        .as_array()
        .unwrap()
        .iter()
        .map(|r| r["name"].as_str().unwrap())
        .collect()
}

#[tokio::test]
async fn categories_list_active_ones_unless_asked() {
    let c = client();
    let active = post_ok(&c, &STAFF, "category/list", None).await;
    let active = names(&active);
    assert!(active.contains(&"Technology Innovations"), "{active:?}");
    assert!(active.contains(&"E2E Category"));
    assert!(!active.contains(&"E2E Retired Category"));

    let all = post_ok(
        &c,
        &STAFF,
        "category/list",
        Some(json!({"include_inactive": true})),
    )
    .await;
    assert!(names(&all).contains(&"E2E Retired Category"));
}

#[tokio::test]
async fn goals_list_the_seeded_four() {
    let goals = post_ok(&client(), &STAFF, "goal/list", None).await;
    let codes: Vec<&str> = goals["rows"]
        .as_array()
        .unwrap()
        .iter()
        .map(|g| g["code"].as_str().unwrap())
        .collect();
    for code in [
        "organizational_excellence",
        "strategic_communication",
        "responsive_service",
        "inclusion_belonging",
    ] {
        assert!(codes.contains(&code), "{code}: {codes:?}");
    }
}
