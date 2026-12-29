//! idea/create, get, update, withdraw, list, similar, support, follow.
//!
//! List and search tests read the fixture ideas by their unusual words;
//! tests that change things create their own ideas.

use integration_tests::*;
use reqwest::StatusCode;
use serde_json::{Value, json};

/// A title no other test or fixture uses, so reruns don't collide.
fn unique(prefix: &str) -> String {
    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    format!("{prefix} {nanos}")
}

fn update_body(idea: &Value, changes: Value) -> Value {
    let mut b = json!({
        "id": idea["id"],
        "updated_at": idea["updated_at"],
        "title": idea["title"],
        "summary": idea["summary"],
        "details": idea["details"],
        "problem_opportunity": idea["problem_opportunity"],
        "beneficiary": idea["beneficiary"],
        "category_id": idea["category"]["id"],
        "impact_org_unit": idea["impact"]["uuid"],
        "goal_ids": idea["goals"].as_array().unwrap().iter().map(|g| g["id"].clone()).collect::<Vec<_>>(),
    });
    for (k, v) in changes.as_object().unwrap() {
        b[k] = v.clone();
    }
    b
}

async fn goal_id(code: &str) -> i64 {
    let goals = post_ok(&client(), &STAFF, "goal/list", None).await;
    goals["rows"]
        .as_array()
        .unwrap()
        .iter()
        .find(|g| g["code"] == code)
        .unwrap()["id"]
        .as_i64()
        .unwrap()
}

async fn list(user: &TestUser, filter: Value) -> Value {
    post_ok(&client(), user, "idea/list", Some(filter)).await
}

#[tokio::test]
async fn an_idea_is_created_edited_and_withdrawn() {
    let c = client();
    let goal = goal_id("organizational_excellence").await;
    let mut fields = new_idea(&unique("E2E Pangolin book bike"));
    fields["goal_ids"] = json!([goal]);
    fields["beneficiary"] = json!("  Teens  ");
    let idea = post_ok(&c, &STAFF, "idea/create", Some(fields)).await;
    let id = idea["id"].as_i64().unwrap();

    assert_eq!(idea["stage"], "submitted");
    assert_eq!(idea["author"]["uuid"], STAFF.uuid);
    assert!(idea["author"]["display_name"].is_string());
    assert_eq!(idea["category"]["id"], E2E_CATEGORY);
    assert_eq!(idea["impact"]["uuid"], MAIN_BRANCH);
    assert_eq!(idea["impact"]["label"], "Main Street Branch");
    assert_eq!(idea["impact"]["is_root"], false);
    assert_eq!(idea["goals"][0]["code"], "organizational_excellence");
    assert_eq!(idea["beneficiary"], "Teens");
    assert_eq!(idea["following"], true, "authors follow their ideas");
    assert_eq!(
        (idea["can_edit"].clone(), idea["can_withdraw"].clone()),
        (json!(true), json!(true))
    );

    let theirs = post_ok(&c, &STAFF2, "idea/get", Some(json!({"id": id}))).await;
    assert_eq!(theirs["can_edit"], false);
    assert_eq!(theirs["can_withdraw"], false);
    assert_eq!(theirs["following"], false);

    // A stale read is refused.
    let mut stale = update_body(&idea, json!({"summary": "Changed."}));
    stale["updated_at"] = json!("2000-01-01T00:00:00Z");
    let (status, err) = post_any(&c, &STAFF, "idea/update", Some(stale)).await;
    assert_eq!(status, StatusCode::CONFLICT);
    assert_eq!(err["code"], "IDEA_CHANGED");

    // Its author edits it while Submitted.
    let edited = post_ok(
        &c,
        &STAFF,
        "idea/update",
        Some(update_body(
            &idea,
            json!({"summary": "Edited by its author.", "goal_ids": []}),
        )),
    )
    .await;
    assert_eq!(edited["summary"], "Edited by its author.");
    assert_eq!(edited["goals"], json!([]));
    assert_ne!(edited["updated_at"], idea["updated_at"]);

    // Another user can't; a director can.
    let (status, _) = post_any(
        &c,
        &STAFF2,
        "idea/update",
        Some(update_body(&edited, json!({}))),
    )
    .await;
    assert_eq!(status, StatusCode::FORBIDDEN);
    let directed = post_ok(
        &c,
        &DIRECTOR,
        "idea/update",
        Some(update_body(
            &edited,
            json!({"details": "A director's note."}),
        )),
    )
    .await;
    assert_eq!(directed["details"], "A director's note.");

    // Only its author withdraws it; then it's gone.
    let (status, _) = post_any(&c, &STAFF2, "idea/withdraw", Some(json!({"id": id}))).await;
    assert_eq!(status, StatusCode::FORBIDDEN);
    post_ok(&c, &STAFF, "idea/withdraw", Some(json!({"id": id}))).await;
    for who in [&STAFF, &DIRECTOR] {
        let (status, _) = post_any(&c, who, "idea/get", Some(json!({"id": id}))).await;
        assert_eq!(status, StatusCode::NOT_FOUND, "{}", who.username);
    }
}

#[tokio::test]
async fn bad_fields_are_refused_by_name() {
    let c = client();
    let base = new_idea("E2E never created");
    let cases = [
        (json!({"title": "ab"}), "title"),
        (json!({"summary": " "}), "summary"),
        (json!({"category_id": 999999}), "category_id"),
        (json!({"category_id": RETIRED_CATEGORY}), "category_id"),
        (
            json!({"impact_org_unit": "00000000-0000-4000-a000-00000000dead"}),
            "impact_org_unit",
        ),
        (json!({"goal_ids": [1, 2, 3, 4, 5]}), "goal_ids"),
        (json!({"goal_ids": [999999]}), "goal_ids"),
    ];
    for (change, field) in cases {
        let mut body = base.clone();
        for (k, v) in change.as_object().unwrap() {
            body[k] = v.clone();
        }
        let (status, err) = post_any(&c, &STAFF, "idea/create", Some(body)).await;
        assert_eq!(status, StatusCode::BAD_REQUEST, "{field}: {err}");
        assert!(
            err["message"].as_str().unwrap().contains(field),
            "{field}: {err}"
        );
    }
}

#[tokio::test]
async fn an_idea_under_review_is_locked_for_its_author() {
    let c = client();
    let kiosk = post_ok(
        &c,
        &STAFF2,
        "idea/get",
        Some(json!({"id": ZEBRACORN_KIOSK})),
    )
    .await;
    assert_eq!(kiosk["can_edit"], false);
    let (status, err) = post_any(
        &c,
        &STAFF2,
        "idea/update",
        Some(update_body(&kiosk, json!({}))),
    )
    .await;
    assert_eq!(status, StatusCode::CONFLICT);
    assert_eq!(err["code"], "IDEA_LOCKED");
    let (status, err) = post_any(
        &c,
        &STAFF2,
        "idea/withdraw",
        Some(json!({"id": ZEBRACORN_KIOSK})),
    )
    .await;
    assert_eq!(status, StatusCode::CONFLICT);
    assert_eq!(err["code"], "IDEA_LOCKED");
}

#[tokio::test]
async fn hidden_ideas_are_for_moderators_and_withdrawn_ones_for_nobody() {
    let c = client();
    let (status, _) = post_any(&c, &STAFF, "idea/get", Some(json!({"id": HIDDEN_MARMOT}))).await;
    assert_eq!(status, StatusCode::NOT_FOUND);
    let hidden = post_ok(
        &c,
        &DIRECTOR,
        "idea/get",
        Some(json!({"id": HIDDEN_MARMOT})),
    )
    .await;
    assert_eq!(hidden["hidden"], true);
    let (status, _) = post_any(
        &c,
        &DIRECTOR,
        "idea/get",
        Some(json!({"id": WITHDRAWN_OCELOT})),
    )
    .await;
    assert_eq!(status, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn search_finds_ideas_by_their_words() {
    let found = list(&STAFF, json!({"q": "zebracorn"})).await;
    assert_eq!(found["total"], 2);
    let mut ids = row_ids(&found);
    ids.sort_unstable();
    assert_eq!(ids, vec![ZEBRACORN_LOUNGE, ZEBRACORN_KIOSK]);

    // Stemmed: "kiosks" finds "kiosk".
    assert_eq!(
        row_ids(&list(&STAFF, json!({"q": "kiosks zebracorn"})).await),
        vec![ZEBRACORN_KIOSK]
    );
    // Details are searched too.
    assert_eq!(
        row_ids(&list(&STAFF, json!({"q": "zebracorn windows"})).await),
        vec![ZEBRACORN_LOUNGE]
    );
}

#[tokio::test]
async fn filters_narrow_a_search() {
    let z = |extra: Value| {
        let mut f = json!({"q": "zebracorn"});
        for (k, v) in extra.as_object().unwrap() {
            f[k] = v.clone();
        }
        f
    };
    assert_eq!(
        row_ids(&list(&STAFF, z(json!({"area": EAST_REGION}))).await),
        vec![ZEBRACORN_LOUNGE]
    );
    assert_eq!(
        row_ids(&list(&STAFF, z(json!({"area": HILL_BRANCH}))).await),
        vec![ZEBRACORN_KIOSK]
    );
    assert_eq!(
        row_ids(&list(&STAFF, z(json!({"stages": ["feasibility_review"]}))).await),
        vec![ZEBRACORN_KIOSK]
    );
    assert_eq!(
        row_ids(&list(&STAFF, z(json!({"mine": true}))).await),
        vec![ZEBRACORN_LOUNGE]
    );
    assert_eq!(
        row_ids(&list(&STAFF, z(json!({"following": true}))).await),
        vec![ZEBRACORN_LOUNGE]
    );
    assert_eq!(
        row_ids(&list(&STAFF, z(json!({"category_id": RETIRED_CATEGORY}))).await),
        Vec::<i64>::new()
    );

    let (status, _) = post_any(
        &client(),
        &STAFF,
        "idea/list",
        Some(z(json!({"stages": ["approved"]}))),
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
}

#[tokio::test]
async fn lists_sort_and_page() {
    let z = |sort: &str| json!({"q": "zebracorn", "sort_by": sort});
    assert_eq!(
        row_ids(&list(&STAFF, z("supported")).await),
        vec![ZEBRACORN_LOUNGE, ZEBRACORN_KIOSK]
    );
    assert_eq!(
        row_ids(&list(&STAFF, z("newest")).await),
        vec![ZEBRACORN_KIOSK, ZEBRACORN_LOUNGE]
    );
    assert_eq!(
        row_ids(&list(&STAFF, z("discussed")).await),
        vec![ZEBRACORN_LOUNGE, ZEBRACORN_KIOSK]
    );

    let page = list(
        &STAFF,
        json!({"q": "zebracorn", "sort_by": "newest", "limit": 1, "offset": 1}),
    )
    .await;
    assert_eq!(page["total"], 2);
    assert_eq!(row_ids(&page), vec![ZEBRACORN_LOUNGE]);

    let (status, _) = post_any(
        &client(),
        &STAFF,
        "idea/list",
        Some(json!({"sort_by": "loudest"})),
    )
    .await;
    assert!(status.is_client_error(), "{status}");
}

#[tokio::test]
async fn list_rows_carry_counts_and_the_callers_support() {
    let rows = list(&STAFF2, json!({"q": "zebracorn reading"})).await;
    let lounge = &rows["rows"][0];
    assert_eq!(lounge["id"], ZEBRACORN_LOUNGE);
    assert_eq!(lounge["support_count"], 2);
    assert_eq!(
        lounge["comment_count"], 2,
        "the deleted comment isn't counted"
    );
    assert_eq!(lounge["supported"], true);
    assert_eq!(lounge["category"]["name"], "E2E Category");
    assert_eq!(lounge["departments"], json!([]), "not routed");

    let quokka = list(&STAFF, json!({"q": "quokka"})).await;
    assert_eq!(quokka["rows"][0]["impact"]["is_root"], true, "system-wide");
    assert_eq!(quokka["rows"][0]["support_count"], 3);

    // Everyone sees which departments are reviewing an idea.
    let wombat = list(&STAFF, json!({"q": "overdue wombat"})).await;
    assert_eq!(wombat["rows"][0]["id"], OVERDUE_WOMBAT);
    assert_eq!(
        wombat["rows"][0]["departments"],
        json!([{"id": TEAM_A, "name": "E2E Review Team A", "is_primary": true}])
    );
}

#[tokio::test]
async fn hidden_and_withdrawn_ideas_stay_out_of_lists() {
    assert_eq!(list(&STAFF, json!({"q": "marmot"})).await["total"], 0);
    assert_eq!(
        list(&STAFF, json!({"q": "marmot", "include_hidden": true})).await["total"],
        0
    );
    let hidden = list(&DIRECTOR, json!({"q": "marmot", "include_hidden": true})).await;
    assert_eq!(row_ids(&hidden), vec![HIDDEN_MARMOT]);
    assert_eq!(hidden["rows"][0]["hidden"], true);
    assert_eq!(list(&DIRECTOR, json!({"q": "marmot"})).await["total"], 0);
    assert_eq!(
        list(&DIRECTOR, json!({"q": "ocelot", "include_hidden": true})).await["total"],
        0
    );
}

#[tokio::test]
async fn similar_titles_are_suggested() {
    let c = client();
    let similar = |body: Value| {
        let c = c.clone();
        async move {
            let r = post_ok(&c, &DIRECTOR, "idea/similar", Some(body)).await;
            row_ids(&r)
        }
    };
    assert!(
        similar(json!({"title": "Zebracorn reading lounges"}))
            .await
            .contains(&ZEBRACORN_LOUNGE)
    );
    assert!(
        !similar(json!({"title": "Zebracorn reading lounges", "exclude_id": ZEBRACORN_LOUNGE}))
            .await
            .contains(&ZEBRACORN_LOUNGE)
    );
    // Not hidden or withdrawn ones, even for a moderator.
    assert!(
        !similar(json!({"title": "E2E Hidden marmot idea"}))
            .await
            .contains(&HIDDEN_MARMOT)
    );
    assert!(
        !similar(json!({"title": "E2E Withdrawn ocelot idea"}))
            .await
            .contains(&WITHDRAWN_OCELOT)
    );
    assert_eq!(similar(json!({"title": "ab"})).await, Vec::<i64>::new());
}

#[tokio::test]
async fn support_toggles_and_counts() {
    let c = client();
    let idea = create_idea(&c, &STAFF, &unique("E2E Support armadillo")).await;
    let id = idea["id"].clone();
    let set = |on: bool| Some(json!({"id": id, "supported": on}));

    let s = post_ok(&c, &STAFF2, "idea/support", set(true)).await;
    assert_eq!(s, json!({"supported": true, "support_count": 1}));
    let s = post_ok(&c, &STAFF2, "idea/support", set(true)).await;
    assert_eq!(s["support_count"], 1, "supporting twice counts once");
    let s = post_ok(&c, &STAFF2, "idea/support", set(false)).await;
    assert_eq!(s, json!({"supported": false, "support_count": 0}));

    let (status, _) = post_any(&c, &OUTSIDER, "idea/support", set(true)).await;
    assert_eq!(status, StatusCode::FORBIDDEN);
    let (status, _) = post_any(
        &c,
        &STAFF,
        "idea/support",
        Some(json!({"id": HIDDEN_MARMOT, "supported": true})),
    )
    .await;
    assert_eq!(status, StatusCode::NOT_FOUND);

    post_ok(&c, &STAFF, "idea/withdraw", Some(json!({"id": id}))).await;
}

#[tokio::test]
async fn follow_toggles() {
    let c = client();
    let idea = create_idea(&c, &STAFF, &unique("E2E Follow tapir")).await;
    let id = idea["id"].clone();
    for on in [true, false] {
        let f = post_ok(
            &c,
            &STAFF2,
            "idea/follow",
            Some(json!({"id": id, "following": on})),
        )
        .await;
        assert_eq!(f["following"], on);
        let got = post_ok(&c, &STAFF2, "idea/get", Some(json!({"id": id}))).await;
        assert_eq!(got["following"], on);
    }

    post_ok(&c, &STAFF, "idea/withdraw", Some(json!({"id": id}))).await;
}
