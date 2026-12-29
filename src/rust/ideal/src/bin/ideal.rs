use std::env;
use std::sync::Arc;

use axum::Router;
use axum::middleware;
use axum::routing::{get, post};
use ideal::{
    AppState, attachments, clock, comments, departments, documents, ideas, me, moderation, notify,
    reference, review, routing, settings, timeline, workflow,
};
use odo_client::auth::TokenManager;
use odo_client::client::ServiceClient;
use odo_service::health;
use odo_service::middleware::{log_access, request_tracing, require_auth};
use tracing::info;
use utoipa::OpenApi;

#[derive(OpenApi)]
#[openapi(
    info(
        title = "IdeaL",
        version = "0.1.0",
        description = "IdeaL: KCLS's staff idea portal"
    ),
    paths(
        me::get_me,
        me::update_preferences,
        settings::get_settings,
        settings::update_settings,
        reference::list_categories,
        reference::create_category,
        reference::update_category,
        reference::list_goals,
        ideas::create_idea,
        ideas::get_idea,
        ideas::update_idea,
        ideas::withdraw_idea,
        ideas::list_ideas,
        ideas::similar_ideas,
        ideas::support_idea,
        ideas::follow_idea,
        comments::list_comments,
        comments::create_comment,
        comments::update_comment,
        comments::delete_comment,
        moderation::hide_idea,
        moderation::restore_idea,
        moderation::hide_comment,
        moderation::restore_comment,
        attachments::add_attachment,
        attachments::remove_attachment,
        timeline::timeline,
        departments::list_departments,
        departments::create_department,
        departments::update_department,
        departments::add_member,
        departments::remove_member,
        review::queue,
        review::get_review,
        review::history,
        review::list_messages,
        review::create_message,
        routing::route,
        routing::set_manager,
        routing::update_tracking,
        workflow::transition,
        workflow::panel_decision,
        documents::save_feasibility,
        documents::save_scoping,
        documents::add_note,
        documents::remove_note,
    ),
    components(schemas(
        me::MeResponse,
        me::Preferences,
        settings::Settings,
        settings::SettingsResponse,
        settings::UpdateSettingsRequest,
        reference::CategoryRow,
        reference::CategoryList,
        reference::ListCategoriesRequest,
        reference::CategoryFields,
        reference::UpdateCategoryRequest,
        reference::GoalRow,
        reference::GoalList,
        ideal::lookup::UserRef,
        ideal::lookup::OrgUnitRef,
        ideas::CategoryRef,
        ideas::GoalRef,
        ideas::IdeaSummary,
        ideas::IdeaDetail,
        ideas::IdeaPage,
        ideas::AttachmentRow,
        ideas::IdeaFields,
        ideas::IdeaId,
        ideas::UpdateIdeaRequest,
        ideas::Done,
        ideas::IdeaSort,
        ideas::ListIdeasRequest,
        ideas::SimilarRequest,
        ideas::SimilarIdea,
        ideas::SimilarIdeas,
        ideas::SupportRequest,
        ideas::SupportState,
        ideas::FollowRequest,
        ideas::FollowState,
        comments::CommentRow,
        comments::CommentList,
        comments::ListCommentsRequest,
        comments::CreateCommentRequest,
        comments::UpdateCommentRequest,
        comments::CommentId,
        moderation::Moderation,
        moderation::HideRequest,
        moderation::RestoreRequest,
        attachments::AddAttachmentRequest,
        attachments::AttachmentId,
        timeline::EntryKind,
        timeline::TimelineEntry,
        timeline::Timeline,
        timeline::TimelineRequest,
        departments::RoutedDepartment,
        departments::DepartmentRow,
        departments::DepartmentList,
        departments::ListDepartmentsRequest,
        departments::DepartmentFields,
        departments::UpdateDepartmentRequest,
        departments::MemberRequest,
        departments::MemberRemoved,
        clock::DueStatus,
        review::QueueScope,
        review::QueueSort,
        review::DueFilter,
        review::ReviewQueueRequest,
        review::QueueRow,
        review::ReviewQueuePage,
        review::RoutingRow,
        review::PanelDecisionRow,
        review::RoleView,
        review::ReviewDetail,
        review::ReviewId,
        review::DepartmentRef,
        review::HistoryRow,
        review::History,
        review::MessageRow,
        review::MessageList,
        review::CreateMessageRequest,
        routing::Updated,
        routing::RouteRequest,
        routing::ManagerRequest,
        routing::TrackingRequest,
        workflow::Who,
        workflow::Need,
        workflow::Move,
        workflow::TransitionRequest,
        workflow::StageChanged,
        workflow::Scores,
        workflow::PanelDecisionRequest,
        documents::SaveFeasibilityRequest,
        documents::FeasibilitySummary,
        documents::SaveScopingRequest,
        documents::ScopingPlan,
        documents::StatusNote,
        documents::AddNoteRequest,
        documents::NoteId,
    )),
    modifiers(&SecuritySchemes),
    security(("bearer" = []))
)]
struct ApiDoc;

/// The scheme every operation names: odo's bearer JWT.
struct SecuritySchemes;

impl utoipa::Modify for SecuritySchemes {
    fn modify(&self, openapi: &mut utoipa::openapi::OpenApi) {
        use utoipa::openapi::security::{HttpAuthScheme, HttpBuilder, SecurityScheme};
        openapi
            .components
            .get_or_insert_with(Default::default)
            .add_security_scheme(
                "bearer",
                SecurityScheme::Http(
                    HttpBuilder::new()
                        .scheme(HttpAuthScheme::Bearer)
                        .bearer_format("JWT")
                        .build(),
                ),
            );
    }
}

fn odo_url(var: &str, service: &str) -> String {
    env::var(var).unwrap_or_else(|_| format!("http://{service}:8080"))
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    // Spec dump: write the OpenAPI JSON and exit before any startup work.
    if let Some(code) = odo_service::openapi::maybe_dump(ApiDoc::openapi()) {
        std::process::exit(code);
    }

    odo_service::logging::init("info,sqlx::query=info");

    let port = env::var("PORT").unwrap_or_else(|_| "8080".to_string());
    let auth_url = odo_url("ODO_AUTH_URL", "odo-auth");

    info!(
        svc = "ideal",
        version = env!("CARGO_PKG_VERSION"),
        "starting"
    );

    let db = odo_service::db::connect().await?;
    info!("database connected");

    // JWT verification keys come from odo-auth's JWKS endpoint (retried
    // until reachable, refreshed in the background so key rotations are
    // picked up). JWT_PUBLIC_KEY overrides it for tests and environments
    // without a live odo-auth.
    let tokens = match env::var("JWT_PUBLIC_KEY") {
        Ok(pem) => TokenManager::rsa_verifier(&pem),
        Err(_) => {
            let jwks_url = format!("{auth_url}/.well-known/jwks.json");
            TokenManager::jwks_verifier(&jwks_url, 300).await
        }
    };

    let state = Arc::new(AppState {
        db,
        tokens,
        auth_client: ServiceClient::new(auth_url).into(),
        org_client: ServiceClient::new(odo_url("ODO_ORG_URL", "odo-org")).into(),
        asset_client: ServiceClient::new(odo_url("ODO_ASSET_URL", "odo-asset")).into(),
        root_unit: Default::default(),
        time_zone: Default::default(),
        fallback_time_zone: clock::fallback_from_env()?,
        notifier: notify::Notifier::from_env(ServiceClient::new(odo_url(
            "ODO_NOTIFY_URL",
            "odo-notify",
        ))),
    });

    let api = "/api/v1/ideal";

    let app = Router::new()
        .route(&format!("{api}/me/get"), post(me::get_me))
        .route(
            &format!("{api}/me/preferences/update"),
            post(me::update_preferences),
        )
        .route(&format!("{api}/settings/get"), post(settings::get_settings))
        .route(
            &format!("{api}/settings/update"),
            post(settings::update_settings),
        )
        .route(
            &format!("{api}/category/list"),
            post(reference::list_categories),
        )
        .route(
            &format!("{api}/category/create"),
            post(reference::create_category),
        )
        .route(
            &format!("{api}/category/update"),
            post(reference::update_category),
        )
        .route(&format!("{api}/goal/list"), post(reference::list_goals))
        .route(&format!("{api}/idea/create"), post(ideas::create_idea))
        .route(&format!("{api}/idea/get"), post(ideas::get_idea))
        .route(&format!("{api}/idea/update"), post(ideas::update_idea))
        .route(&format!("{api}/idea/withdraw"), post(ideas::withdraw_idea))
        .route(&format!("{api}/idea/list"), post(ideas::list_ideas))
        .route(&format!("{api}/idea/similar"), post(ideas::similar_ideas))
        .route(&format!("{api}/idea/support"), post(ideas::support_idea))
        .route(&format!("{api}/idea/follow"), post(ideas::follow_idea))
        .route(
            &format!("{api}/comment/list"),
            post(comments::list_comments),
        )
        .route(
            &format!("{api}/comment/create"),
            post(comments::create_comment),
        )
        .route(
            &format!("{api}/comment/update"),
            post(comments::update_comment),
        )
        .route(
            &format!("{api}/comment/delete"),
            post(comments::delete_comment),
        )
        .route(&format!("{api}/idea/hide"), post(moderation::hide_idea))
        .route(
            &format!("{api}/idea/restore"),
            post(moderation::restore_idea),
        )
        .route(
            &format!("{api}/comment/hide"),
            post(moderation::hide_comment),
        )
        .route(
            &format!("{api}/comment/restore"),
            post(moderation::restore_comment),
        )
        .route(
            &format!("{api}/attachment/add"),
            post(attachments::add_attachment),
        )
        .route(
            &format!("{api}/attachment/remove"),
            post(attachments::remove_attachment),
        )
        .route(&format!("{api}/idea/timeline"), post(timeline::timeline))
        .route(
            &format!("{api}/department/list"),
            post(departments::list_departments),
        )
        .route(
            &format!("{api}/department/create"),
            post(departments::create_department),
        )
        .route(
            &format!("{api}/department/update"),
            post(departments::update_department),
        )
        .route(
            &format!("{api}/department/member/add"),
            post(departments::add_member),
        )
        .route(
            &format!("{api}/department/member/remove"),
            post(departments::remove_member),
        )
        .route(&format!("{api}/review/queue"), post(review::queue))
        .route(&format!("{api}/review/get"), post(review::get_review))
        .route(&format!("{api}/review/history"), post(review::history))
        .route(
            &format!("{api}/review/message/list"),
            post(review::list_messages),
        )
        .route(
            &format!("{api}/review/message/create"),
            post(review::create_message),
        )
        .route(&format!("{api}/review/route"), post(routing::route))
        .route(&format!("{api}/review/manager"), post(routing::set_manager))
        .route(
            &format!("{api}/review/tracking"),
            post(routing::update_tracking),
        )
        .route(
            &format!("{api}/review/transition"),
            post(workflow::transition),
        )
        .route(
            &format!("{api}/review/panel-decision"),
            post(workflow::panel_decision),
        )
        .route(
            &format!("{api}/review/feasibility/save"),
            post(documents::save_feasibility),
        )
        .route(
            &format!("{api}/review/scoping/save"),
            post(documents::save_scoping),
        )
        .route(&format!("{api}/review/note/add"), post(documents::add_note))
        .route(
            &format!("{api}/review/note/remove"),
            post(documents::remove_note),
        )
        .layer(middleware::from_fn(log_access))
        .layer(middleware::from_fn_with_state(state.clone(), require_auth))
        .layer(middleware::from_fn(request_tracing))
        .route(
            &format!("{api}/api-doc/openapi.json"),
            get(|| async { axum::Json(ApiDoc::openapi()) }),
        )
        .route("/health", get(health::check::<AppState>))
        .with_state(state);

    let addr = format!("[::]:{port}");
    let listener = tokio::net::TcpListener::bind(&addr).await?;
    info!(addr = %addr, "listening");

    odo_service::server::serve(listener, app).await?;

    info!("shutdown complete");
    Ok(())
}
