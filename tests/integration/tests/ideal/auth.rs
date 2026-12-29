//! Sign-in, permissions and the open routes.

use integration_tests::*;
use reqwest::StatusCode;

#[tokio::test]
async fn health_needs_no_token() {
    let resp = client()
        .get(format!("{}/health", ideal_base()))
        .send()
        .await
        .unwrap();
    assert_eq!(resp.status(), StatusCode::OK);
}

#[tokio::test]
async fn the_api_document_needs_no_token() {
    for base in [ideal_base(), gateway_base()] {
        let resp = client()
            .get(format!("{base}/api/v1/ideal/api-doc/openapi.json"))
            .send()
            .await
            .unwrap();
        assert_eq!(resp.status(), StatusCode::OK, "{base}");
        let doc: serde_json::Value = resp.json().await.unwrap();
        assert!(doc["paths"]["/api/v1/ideal/me/get"].is_object(), "{base}");
    }
}

#[tokio::test]
async fn the_api_refuses_a_missing_token() {
    for base in [ideal_base(), gateway_base()] {
        let resp = post_at(&client(), base, None, "me/get", None).await;
        assert_eq!(resp.status(), StatusCode::UNAUTHORIZED, "{base}");
    }
}

#[tokio::test]
async fn the_gateway_passes_a_signed_in_user() {
    let c = client();
    let token = token(&c, &STAFF).await;
    let resp = post_at(&c, gateway_base(), Some(&token), "me/get", None).await;
    assert_eq!(resp.status(), StatusCode::OK);
}

#[tokio::test]
async fn a_user_without_an_ideal_role_is_refused() {
    let c = client();
    for path in ["me/get", "settings/get", "me/preferences/update"] {
        let body = (path == "me/preferences/update")
            .then(|| serde_json::json!({"email_notifications": true}));
        let (status, err) = post_any(&c, &OUTSIDER, path, body).await;
        assert_eq!(status, StatusCode::FORBIDDEN, "{path}");
        assert_eq!(err["code"], "PERMISSION_DENIED", "{path}");
    }
}
