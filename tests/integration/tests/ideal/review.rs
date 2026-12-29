//! The review workflow: departments, routing, the transition table, the
//! panel, the documents, the queue, the workspace and the public timeline.
//!
//! Tests drive ideas they create, and finish them (launched or closed) so
//! the queues don't fill up across runs.

use integration_tests::*;
use reqwest::StatusCode;
use serde_json::{Value, json};

#[tokio::test]
async fn reviewers_see_their_departments() {
    let c = client();
    let deps = post_ok(&c, &REVIEWER, "department/list", None).await;
    let team_a = deps["rows"]
        .as_array()
        .unwrap()
        .iter()
        .find(|d| d["id"] == TEAM_A)
        .expect("team A");
    assert_eq!(team_a["mine"], true);
    assert_eq!(team_a["members"][0]["uuid"], REVIEWER.uuid);
    assert!(
        !deps["rows"]
            .as_array()
            .unwrap()
            .iter()
            .any(|d| d["id"] == ARCHIVED_TEAM)
    );
    let (status, _) = post_any(&c, &STAFF, "department/list", None).await;
    assert_eq!(status, StatusCode::FORBIDDEN);
}

#[tokio::test]
async fn an_idea_goes_from_submission_to_launch() {
    let c = client();
    let idea = create_idea(&c, &STAFF, "E2E Workflow bilby").await;
    let id = idea["id"].clone();

    // Intake: route to team A, name the manager, start the feasibility review.
    route(&id, json!([TEAM_A])).await;
    review_ok(
        &DIRECTOR,
        "manager",
        json!({"id": id, "updated_at": stamp(&id).await, "responsible_manager": REVIEWER.uuid}),
    )
    .await;
    let (status, moved) = move_to(&DIRECTOR, &id, "feasibility_review", json!({})).await;
    assert_eq!(status, StatusCode::OK, "{moved}");
    let due: chrono::NaiveDate = moved["feasibility_due_on"]
        .as_str()
        .unwrap()
        .parse()
        .unwrap();
    let days = (due - chrono::Utc::now().date_naive()).num_days();
    assert!(
        (13..=15).contains(&days),
        "due in 14 days of the organisation's calendar: {days}"
    );

    // The public sees who's handling it.
    let public = post_ok(&c, &STAFF2, "idea/get", Some(json!({"id": id}))).await;
    assert_eq!(public["departments"][0]["id"], TEAM_A);
    assert_eq!(public["responsible_manager"]["uuid"], REVIEWER.uuid);
    assert_eq!(public["can_edit"], false);

    // The workspace: team A's reviewer, not team B's, not the author.
    let ws = review_ok(&REVIEWER, "get", json!({"id": id})).await;
    assert_eq!(
        ws["role"],
        json!({"director": false, "routed_member": true})
    );
    let moves: Vec<&str> = ws["moves"]
        .as_array()
        .unwrap()
        .iter()
        .map(|m| m["to_stage"].as_str().unwrap())
        .collect();
    assert_eq!(moves, vec!["panel_review"]);
    for outsider in [&REVIEWER2, &STAFF] {
        let (status, _) = review(outsider, "get", json!({"id": id})).await;
        assert_eq!(status, StatusCode::FORBIDDEN, "{}", outsider.username);
    }

    // To the panel: needs the summary first.
    let (status, err) = move_to(&REVIEWER, &id, "panel_review", json!({})).await;
    assert_eq!(
        (status, err["code"].as_str()),
        (StatusCode::CONFLICT, Some("TRANSITION_NOT_READY"))
    );
    let mut body = feasibility(Value::Null);
    body["id"] = id.clone();
    let summary = review_ok(&REVIEWER, "feasibility/save", body.clone()).await;
    let (status, err) = review(&REVIEWER, "feasibility/save", body).await;
    assert_eq!(
        (status, err["code"].as_str()),
        (StatusCode::CONFLICT, Some("FEASIBILITY_CHANGED")),
        "a stale save"
    );
    let mut revised = feasibility(summary["updated_at"].clone());
    revised["id"] = id.clone();
    revised["recommendation"] = json!("Pilot it at one branch.");
    review_ok(&REVIEWER, "feasibility/save", revised).await;
    let (status, _) = move_to(&REVIEWER, &id, "panel_review", json!({})).await;
    assert_eq!(status, StatusCode::OK);

    // The panel decides; reviewers can't.
    let decision = |who: &'static TestUser| {
        let id = id.clone();
        async move {
            review(who, "panel-decision", json!({
                "id": id, "updated_at": stamp(&id).await, "outcome": "approved",
                "rationale": "Strong fit with the strategic goals.",
                "scores": {"impact": 5, "cost": 3, "risk": 2, "equity": 4, "scalability": 4, "alignment": 5},
                "meeting_on": "2026-12-07",
            }))
            .await
        }
    };
    assert_eq!(decision(&REVIEWER).await.0, StatusCode::FORBIDDEN);
    let (status, moved) = decision(&DIRECTOR).await;
    assert_eq!(
        (status, moved["stage"].as_str()),
        (StatusCode::OK, Some("scoping"))
    );

    // Scoping, then implementation by a pathway, then launch.
    review_ok(
        &REVIEWER,
        "scoping/save",
        json!({"id": id, "updated_at": null, "pilot_design": "One branch for a month."}),
    )
    .await;
    let (status, err) = move_to(&DIRECTOR, &id, "implementation", json!({})).await;
    assert_eq!(
        (status, err["code"].as_str()),
        (StatusCode::CONFLICT, Some("TRANSITION_NOT_READY"))
    );
    let (status, _) = move_to(
        &DIRECTOR,
        &id,
        "implementation",
        json!({"implementation_path": "pilot"}),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    review_ok(
        &DIRECTOR,
        "tracking",
        json!({
            "id": id, "updated_at": stamp(&id).await, "priority": "high",
            "next_step_on": "2027-01-15", "est_completion": "Q1 2027",
            "project_url": "https://example.org/projects/bilby",
        }),
    )
    .await;
    let (status, _) = move_to(
        &DIRECTOR,
        &id,
        "launched",
        json!({"public_note": "Live at Main Street."}),
    )
    .await;
    assert_eq!(status, StatusCode::OK);

    // Launched leaves only by a director's reopen (the potoroo reopens).
    let (status, err) = move_to(&DIRECTOR, &id, "scoping", json!({})).await;
    assert_eq!(
        (status, err["code"].as_str()),
        (StatusCode::CONFLICT, Some("TRANSITION_NOT_ALLOWED"))
    );
    let (status, _) = move_to(&REVIEWER, &id, "submitted", json!({"note": "Oops"})).await;
    assert_eq!(status, StatusCode::FORBIDDEN);

    // The public timeline: progress and the panel's reasons, not its scores.
    let timeline = post_ok(&c, &STAFF2, "idea/timeline", Some(json!({"id": id}))).await;
    let rows = timeline["rows"].as_array().unwrap();
    let kinds: Vec<String> = rows
        .iter()
        .map(|r| match r["kind"].as_str().unwrap() {
            "stage" => format!("stage:{}", r["stage"].as_str().unwrap()),
            k => k.to_string(),
        })
        .collect();
    assert_eq!(
        kinds,
        vec![
            "submitted",
            "stage:feasibility_review",
            "stage:panel_review",
            "panel_decision",
            "stage:scoping",
            "stage:implementation",
            "pathway",
            "stage:launched",
            "note",
        ]
    );
    let decided = rows.iter().find(|r| r["kind"] == "panel_decision").unwrap();
    assert_eq!(decided["rationale"], "Strong fit with the strategic goals.");
    assert!(
        !timeline.to_string().contains("scores"),
        "no scores in public"
    );

    // The history has it all, for the workspace.
    let history = review_ok(&DIRECTOR, "history", json!({"id": id})).await;
    let kinds: Vec<&str> = history["rows"]
        .as_array()
        .unwrap()
        .iter()
        .map(|r| r["kind"].as_str().unwrap())
        .collect();
    for k in [
        "submitted",
        "routed",
        "manager_assigned",
        "stage_changed",
        "feasibility_saved",
        "panel_decided",
        "scoping_saved",
        "pathway_set",
        "tracking_updated",
        "note_added",
    ] {
        assert!(kinds.contains(&k), "{k}: {kinds:?}");
    }
    let ws = review_ok(&DIRECTOR, "get", json!({"id": id})).await;
    assert_eq!(ws["decisions"][0]["scores"]["impact"], 5);
    assert_eq!(ws["priority"], "high");
    assert_eq!(ws["idea"]["implementation_path"], "pilot");
    assert_eq!(
        ws["feasibility"]["recommendation"],
        "Pilot it at one branch."
    );
}

#[tokio::test]
async fn revisions_return_to_intake_close_and_reopen() {
    let c = client();
    let idea = create_idea(&c, &STAFF, "E2E Workflow potoroo").await;
    let id = idea["id"].clone();
    route(&id, json!([TEAM_A])).await;
    assert_eq!(
        move_to(&DIRECTOR, &id, "feasibility_review", json!({}))
            .await
            .0,
        StatusCode::OK
    );
    let mut body = feasibility(Value::Null);
    body["id"] = id.clone();
    review_ok(&REVIEWER, "feasibility/save", body).await;
    assert_eq!(
        move_to(&REVIEWER, &id, "panel_review", json!({})).await.0,
        StatusCode::OK
    );
    let (status, moved) = review(&DIRECTOR, "panel-decision", json!({
        "id": id, "updated_at": stamp(&id).await, "outcome": "revisions_requested", "rationale": "Say more about cost.",
    }))
    .await;
    assert_eq!(
        (status, moved["stage"].as_str()),
        (StatusCode::OK, Some("revisions_requested"))
    );

    // Straight back to the panel (the summary stands), then back to intake.
    assert_eq!(
        move_to(&DIRECTOR, &id, "panel_review", json!({})).await.0,
        StatusCode::OK
    );
    let (status, err) = move_to(&DIRECTOR, &id, "submitted", json!({})).await;
    assert_eq!(
        (status, err["code"].as_str()),
        (StatusCode::CONFLICT, Some("TRANSITION_NOT_READY")),
        "needs a reason"
    );
    let (status, _) = move_to(
        &DIRECTOR,
        &id,
        "submitted",
        json!({"note": "Needs a different team."}),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    let back = post_ok(&c, &STAFF, "idea/get", Some(json!({"id": id}))).await;
    assert_eq!(back["departments"], json!([]));
    assert_eq!(back["can_edit"], true, "its author may edit it again");

    // Closing needs a public reason, which the timeline shows.
    let (status, _) = move_to(&DIRECTOR, &id, "closed_criteria", json!({})).await;
    assert_eq!(status, StatusCode::CONFLICT);
    let (status, _) = move_to(
        &DIRECTOR,
        &id,
        "closed_criteria",
        json!({"public_note": "Outside the program's scope."}),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    let timeline = post_ok(&c, &STAFF2, "idea/timeline", Some(json!({"id": id}))).await;
    let last = timeline["rows"].as_array().unwrap().last().unwrap().clone();
    assert_eq!(
        (last["kind"].as_str(), last["body"].as_str()),
        (Some("note"), Some("Outside the program's scope."))
    );
    assert!(
        !timeline.to_string().contains("Needs a different team."),
        "internal reasons stay internal"
    );

    // A director reopens it to intake, with a reason.
    let (status, err) = move_to(&DIRECTOR, &id, "submitted", json!({})).await;
    assert_eq!(
        (status, err["code"].as_str()),
        (StatusCode::CONFLICT, Some("TRANSITION_NOT_READY")),
        "needs a reason"
    );
    let (status, moved) = move_to(
        &DIRECTOR,
        &id,
        "submitted",
        json!({"note": "New funding makes it possible."}),
    )
    .await;
    assert_eq!(
        (status, moved["stage"].as_str()),
        (StatusCode::OK, Some("submitted"))
    );
    let timeline = post_ok(&c, &STAFF2, "idea/timeline", Some(json!({"id": id}))).await;
    let last = timeline["rows"].as_array().unwrap().last().unwrap().clone();
    assert_eq!(
        (last["kind"].as_str(), last["stage"].as_str()),
        (Some("stage"), Some("submitted"))
    );
    let history = review_ok(&DIRECTOR, "history", json!({"id": id})).await;
    let reopened = history["rows"]
        .as_array()
        .unwrap()
        .iter()
        .find(|r| r["from_stage"] == "closed_criteria")
        .expect("the reopen");
    assert_eq!(
        (reopened["kind"].as_str(), reopened["note"].as_str()),
        (
            Some("returned_to_intake"),
            Some("New funding makes it possible.")
        )
    );
    post_ok(&c, &STAFF, "idea/withdraw", Some(json!({"id": id}))).await;
}

#[tokio::test]
async fn routing_follows_its_rules() {
    let c = client();
    let idea = create_idea(&c, &STAFF, "E2E Routing quolls").await;
    let id = idea["id"].clone();

    let (status, _) = review(
        &REVIEWER,
        "route",
        json!({"id": id, "updated_at": stamp(&id).await, "department_ids": [TEAM_A]}),
    )
    .await;
    assert_eq!(status, StatusCode::FORBIDDEN, "directors route");
    for bad in [json!([ARCHIVED_TEAM]), json!([999999])] {
        let (status, _) = review(
            &DIRECTOR,
            "route",
            json!({"id": id, "updated_at": stamp(&id).await, "department_ids": bad}),
        )
        .await;
        assert_eq!(status, StatusCode::BAD_REQUEST, "{bad}");
    }
    let (status, err) = review(
        &DIRECTOR,
        "route",
        json!({"id": id, "updated_at": "2000-01-01T00:00:00Z", "department_ids": [TEAM_A]}),
    )
    .await;
    assert_eq!(
        (status, err["code"].as_str()),
        (StatusCode::CONFLICT, Some("IDEA_CHANGED"))
    );

    // Co-review, with A primary; the manager must be in a reviewing team.
    route(&id, json!([TEAM_A, TEAM_B])).await;
    let got = post_ok(&c, &STAFF, "idea/get", Some(json!({"id": id}))).await;
    assert_eq!(
        got["departments"],
        json!([
            {"id": TEAM_A, "name": "E2E Review Team A", "is_primary": true},
            {"id": TEAM_B, "name": "E2E Review Team B", "is_primary": false},
        ])
    );
    let (status, _) = review(
        &DIRECTOR,
        "manager",
        json!({"id": id, "updated_at": stamp(&id).await, "responsible_manager": STAFF.uuid}),
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST, "not a member");
    review_ok(
        &DIRECTOR,
        "manager",
        json!({"id": id, "updated_at": stamp(&id).await, "responsible_manager": REVIEWER.uuid}),
    )
    .await;

    // Dropping team A drops its member as manager; B becomes primary.
    route(&id, json!([TEAM_B])).await;
    let got = post_ok(&c, &STAFF, "idea/get", Some(json!({"id": id}))).await;
    assert_eq!(got["responsible_manager"], Value::Null);
    assert_eq!(got["departments"][0]["id"], TEAM_B);
    assert_eq!(got["departments"][0]["is_primary"], true);

    // In review, an idea keeps at least one department.
    assert_eq!(
        move_to(&DIRECTOR, &id, "feasibility_review", json!({}))
            .await
            .0,
        StatusCode::OK
    );
    let (status, _) = review(
        &DIRECTOR,
        "route",
        json!({"id": id, "updated_at": stamp(&id).await, "department_ids": []}),
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    finish(&id).await;
}

#[tokio::test]
async fn the_queue_is_scoped_and_flags_due_dates() {
    let ids = |page: &Value| row_ids(page);
    let q = |who: &'static TestUser, body: Value| async move { review(who, "queue", body).await };

    let (status, mine) = q(&REVIEWER, json!({})).await;
    assert_eq!(status, StatusCode::OK);
    assert!(ids(&mine).contains(&OVERDUE_WOMBAT));
    assert!(!ids(&mine).contains(&DUE_SOON_WALLABY), "team B's");

    let (_, overdue) = q(&REVIEWER, json!({"due": "overdue"})).await;
    let wombat = overdue["rows"]
        .as_array()
        .unwrap()
        .iter()
        .find(|r| r["id"] == OVERDUE_WOMBAT)
        .unwrap();
    assert_eq!(wombat["due_status"], "overdue");
    assert_eq!(wombat["departments"][0]["id"], TEAM_A);
    assert_eq!(wombat["responsible_manager"]["uuid"], REVIEWER.uuid);

    let (_, soon) = q(&REVIEWER2, json!({"due": "due_soon"})).await;
    let wallaby = soon["rows"]
        .as_array()
        .unwrap()
        .iter()
        .find(|r| r["id"] == DUE_SOON_WALLABY);
    assert_eq!(
        wallaby.expect("the wallaby is due soon (reload fixtures if stale)")["due_status"],
        "due_soon"
    );

    for scope in ["intake", "all"] {
        let (status, _) = q(&REVIEWER, json!({"scope": scope})).await;
        assert_eq!(status, StatusCode::FORBIDDEN, "{scope}");
    }
    let (_, by_team) = q(
        &DIRECTOR,
        json!({"scope": "all", "department_id": TEAM_A, "due": "overdue"}),
    )
    .await;
    assert!(ids(&by_team).contains(&OVERDUE_WOMBAT));
    assert!(!ids(&by_team).contains(&DUE_SOON_WALLABY));
    let (status, _) = q(&STAFF, json!({})).await;
    assert_eq!(status, StatusCode::FORBIDDEN);
}

#[tokio::test]
async fn intake_lists_submitted_ideas_for_directors() {
    let c = client();
    let idea = create_idea(&c, &STAFF, "E2E Intake bandicoot").await;
    let (_, intake) = review(
        &DIRECTOR,
        "queue",
        json!({"scope": "intake", "sort_by": "newest", "limit": 200}),
    )
    .await;
    assert!(row_ids(&intake).contains(&idea["id"].as_i64().unwrap()));
    post_ok(&c, &STAFF, "idea/withdraw", Some(json!({"id": idea["id"]}))).await;
}

#[tokio::test]
async fn the_discussion_and_notes_stay_where_they_belong() {
    let c = client();
    let idea = create_idea(&c, &STAFF, "E2E Discussion dunnart").await;
    let id = idea["id"].clone();
    route(&id, json!([TEAM_A])).await;

    review_ok(
        &REVIEWER,
        "message/create",
        json!({"id": id, "body": "Asked vendor for pricing."}),
    )
    .await;
    let msgs = review_ok(&DIRECTOR, "message/list", json!({"id": id})).await;
    assert_eq!(msgs["rows"][0]["body"], "Asked vendor for pricing.");
    assert_eq!(msgs["rows"][0]["author"]["uuid"], REVIEWER.uuid);
    for outsider in [&STAFF, &REVIEWER2] {
        let (status, _) = review(outsider, "message/list", json!({"id": id})).await;
        assert_eq!(status, StatusCode::FORBIDDEN, "{}", outsider.username);
    }

    let note = review_ok(
        &REVIEWER,
        "note/add",
        json!({"id": id, "body": "Waiting on vendor pricing."}),
    )
    .await;
    let timeline = post_ok(&c, &STAFF2, "idea/timeline", Some(json!({"id": id}))).await;
    assert!(timeline.to_string().contains("Waiting on vendor pricing."));
    assert!(
        !timeline.to_string().contains("Asked vendor"),
        "the discussion is private"
    );
    let (status, _) = review(&REVIEWER2, "note/remove", json!({"note_id": note["id"]})).await;
    assert_eq!(status, StatusCode::FORBIDDEN);
    review_ok(&DIRECTOR, "note/remove", json!({"note_id": note["id"]})).await;
    let timeline = post_ok(&c, &STAFF2, "idea/timeline", Some(json!({"id": id}))).await;
    assert!(!timeline.to_string().contains("Waiting on vendor pricing."));

    finish(&id).await;
}
