//! Reference lists every user reads: categories and strategic goals; and
//! the admin's (`ideal.reference.admin`) category management (TODO Q33).
//!
//! Categories are deactivated, never deleted: ideas keep the one they
//! have. Names are unique ignoring case. A cover is an image the admin
//! uploads to odo-asset as a category cover. Strategic goals are seeded and
//! have no admin in v1.

use std::sync::Arc;

use axum::Json;
use axum::extract::State;
use chrono::{DateTime, Utc};
use odo_client::client::FileUploadMetadata;
use odo_client::error::{ApiResult, LocalError, LocalResult};
use sea_orm::{
    ActiveModelTrait, ActiveValue::Set, ColumnTrait, EntityTrait, QueryFilter, QueryOrder,
    QuerySelect, TransactionTrait,
};
use serde::{Deserialize, Serialize};
use utoipa::ToSchema;
use uuid::Uuid;

use crate::entity::{category, strategic_goal};
use crate::time::utc;
use crate::{AppState, caller, form, perms};

/// Where odo-asset puts category covers (the odo registration's
/// `asset.directory` row: `entity_type` "category", `category` "photo").
pub const CATEGORY_DIRECTORY: &str = "ideal/categories/";
pub const NAME_MAX: usize = 60;
pub const DESCRIPTION_MAX: usize = 500;
pub const DISPLAY_ORDER_MAX: i32 = 9999;

#[derive(Serialize, ToSchema)]
pub struct CategoryRow {
    pub id: i32,
    pub name: String,
    pub description: Option<String>,
    /// odo-asset file shown as the cover of this category's ideas.
    pub cover_file_uuid: Option<Uuid>,
    pub display_order: i32,
    pub is_active: bool,
    /// For `category/update`.
    pub updated_at: DateTime<Utc>,
}

impl From<category::Model> for CategoryRow {
    fn from(c: category::Model) -> Self {
        Self {
            id: c.id,
            name: c.name,
            description: c.description,
            cover_file_uuid: c.cover_file_uuid,
            display_order: c.display_order,
            is_active: c.is_active,
            updated_at: utc(c.updated_at),
        }
    }
}

#[derive(Deserialize, ToSchema, Default)]
pub struct ListCategoriesRequest {
    /// Include inactive categories, which existing ideas may still name.
    #[serde(default)]
    pub include_inactive: bool,
}

#[derive(Serialize, ToSchema)]
pub struct CategoryList {
    pub rows: Vec<CategoryRow>,
}

#[utoipa::path(
    post,
    path = "/api/v1/ideal/category/list",
    request_body = ListCategoriesRequest,
    responses((status = 200, body = CategoryList, description = "Categories in display order")),
    security(("bearer" = [])),
    tag = "reference"
)]
pub async fn list_categories(
    State(state): State<Arc<AppState>>,
    req: Option<Json<ListCategoriesRequest>>,
) -> ApiResult<Json<CategoryList>> {
    caller::authorize(&state, perms::ACCESS).await?;
    let req = req.map(|Json(r)| r).unwrap_or_default();

    let mut query = category::Entity::find();
    if !req.include_inactive {
        query = query.filter(category::Column::IsActive.eq(true));
    }
    let rows = query
        .order_by_asc(category::Column::DisplayOrder)
        .order_by_asc(category::Column::Name)
        .all(&state.db)
        .await?;
    Ok(Json(CategoryList {
        rows: rows.into_iter().map(CategoryRow::from).collect(),
    }))
}

#[derive(Serialize, ToSchema)]
pub struct GoalRow {
    pub id: i32,
    pub code: String,
    pub label: String,
    pub display_order: i32,
    pub is_active: bool,
}

#[derive(Serialize, ToSchema)]
pub struct GoalList {
    pub rows: Vec<GoalRow>,
}

#[utoipa::path(
    post,
    path = "/api/v1/ideal/goal/list",
    responses((status = 200, body = GoalList, description = "Strategic goals in display order, inactive ones included")),
    security(("bearer" = [])),
    tag = "reference"
)]
pub async fn list_goals(State(state): State<Arc<AppState>>) -> ApiResult<Json<GoalList>> {
    caller::authorize(&state, perms::ACCESS).await?;
    let rows = strategic_goal::Entity::find()
        .order_by_asc(strategic_goal::Column::DisplayOrder)
        .all(&state.db)
        .await?;
    Ok(Json(GoalList {
        rows: rows
            .into_iter()
            .map(|g| GoalRow {
                id: g.id,
                code: g.code,
                label: g.label,
                display_order: g.display_order,
                is_active: g.is_active,
            })
            .collect(),
    }))
}

fn yes() -> bool {
    true
}

/// What an admin sets on a category. An update sends every field.
#[derive(Deserialize, ToSchema, Clone, Debug)]
pub struct CategoryFields {
    pub name: String,
    #[serde(default)]
    pub description: Option<String>,
    /// An image uploaded to odo-asset as a category cover (`entity_type`
    /// "category", `category` "photo"), or null for none.
    #[serde(default)]
    pub cover_file_uuid: Option<Uuid>,
    /// Lower first (0-9999); ties by name.
    #[serde(default)]
    pub display_order: i32,
    /// Inactive categories aren't offered for new ideas.
    #[serde(default = "yes")]
    pub is_active: bool,
}

/// The fields after their checks.
#[derive(Debug, PartialEq)]
struct CleanCategory {
    name: String,
    description: Option<String>,
    display_order: i32,
}

fn clean_category(f: &CategoryFields) -> LocalResult<CleanCategory> {
    if !(0..=DISPLAY_ORDER_MAX).contains(&f.display_order) {
        return Err(LocalError::invalid_input(format!(
            "display_order must be from 0 to {DISPLAY_ORDER_MAX}"
        )));
    }
    Ok(CleanCategory {
        name: form::required(&f.name, "name", 1, NAME_MAX)?,
        description: form::optional(f.description.as_deref(), "description", DESCRIPTION_MAX)?,
        display_order: f.display_order,
    })
}

/// The file is an image uploaded as a category cover.
fn check_cover(file: &FileUploadMetadata) -> LocalResult<()> {
    if !file
        .relative_path
        .trim_start_matches('/')
        .starts_with(CATEGORY_DIRECTORY)
    {
        return Err(LocalError::invalid_input(
            "cover_file_uuid was not uploaded as a category cover (entity_type \"category\")",
        ));
    }
    if !file
        .file_type
        .as_deref()
        .is_some_and(|t| t.starts_with("image/"))
    {
        return Err(LocalError::invalid_input("cover_file_uuid is not an image"));
    }
    Ok(())
}

/// Refuse a cover that isn't an uploaded category image. Asked as the
/// caller: odo-asset leaves out files they can't read.
async fn require_cover(state: &AppState, file_uuid: Uuid) -> LocalResult<()> {
    let file = state
        .asset_client
        .get_files_by_uuid(&[file_uuid])
        .await?
        .into_iter()
        .next()
        .ok_or_else(|| LocalError::invalid_input("cover_file_uuid is not a known file"))?;
    check_cover(&file)
}

fn name_taken(e: sea_orm::DbErr) -> LocalError {
    form::unique(
        e,
        "CATEGORY_EXISTS",
        "name",
        "A category with that name already exists.",
    )
}

#[utoipa::path(
    post,
    path = "/api/v1/ideal/category/create",
    request_body = CategoryFields,
    responses(
        (status = 200, body = CategoryRow, description = "The new category"),
        (status = 409, description = "CATEGORY_EXISTS: the name is taken, ignoring case"),
    ),
    security(("bearer" = [])),
    tag = "reference"
)]
pub async fn create_category(
    State(state): State<Arc<AppState>>,
    Json(req): Json<CategoryFields>,
) -> ApiResult<Json<CategoryRow>> {
    caller::authorize(&state, perms::REFERENCE_ADMIN).await?;
    let c = clean_category(&req)?;
    if let Some(cover) = req.cover_file_uuid {
        require_cover(&state, cover).await?;
    }
    let row = category::ActiveModel {
        name: Set(c.name),
        description: Set(c.description),
        cover_file_uuid: Set(req.cover_file_uuid),
        display_order: Set(c.display_order),
        is_active: Set(req.is_active),
        ..Default::default()
    }
    .insert(&state.db)
    .await
    .map_err(name_taken)?;
    Ok(Json(row.into()))
}

#[derive(Deserialize, ToSchema)]
pub struct UpdateCategoryRequest {
    pub id: i32,
    /// The `updated_at` the caller read; refused (`CATEGORY_CHANGED`) if
    /// the category has changed since.
    pub updated_at: DateTime<Utc>,
    #[serde(flatten)]
    pub fields: CategoryFields,
}

#[utoipa::path(
    post,
    path = "/api/v1/ideal/category/update",
    request_body = UpdateCategoryRequest,
    responses(
        (status = 200, body = CategoryRow, description = "The category, as saved"),
        (status = 409, description = "CATEGORY_CHANGED: changed since read; CATEGORY_EXISTS: the name is taken"),
    ),
    security(("bearer" = [])),
    tag = "reference"
)]
pub async fn update_category(
    State(state): State<Arc<AppState>>,
    Json(req): Json<UpdateCategoryRequest>,
) -> ApiResult<Json<CategoryRow>> {
    caller::authorize(&state, perms::REFERENCE_ADMIN).await?;
    let c = clean_category(&req.fields)?;

    let txn = state.db.begin().await?;
    let found = category::Entity::find_by_id(req.id)
        .lock_exclusive()
        .one(&txn)
        .await?
        .ok_or_else(|| LocalError::not_found("category"))?;
    if utc(found.updated_at) != req.updated_at {
        return Err(LocalError::conflict(
            "CATEGORY_CHANGED",
            None,
            "This category was changed by someone else. Reload it and try again.",
        )
        .into());
    }
    let cover = req.fields.cover_file_uuid;
    if let Some(new) = cover.filter(|c| found.cover_file_uuid != Some(*c)) {
        require_cover(&state, new).await?;
    }
    let mut row: category::ActiveModel = found.into();
    row.name = Set(c.name);
    row.description = Set(c.description);
    row.cover_file_uuid = Set(cover);
    row.display_order = Set(c.display_order);
    row.is_active = Set(req.fields.is_active);
    let row = row.update(&txn).await.map_err(name_taken)?;
    txn.commit().await?;
    Ok(Json(row.into()))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fields(name: &str, order: i32) -> CategoryFields {
        CategoryFields {
            name: name.into(),
            description: Some("  ".into()),
            cover_file_uuid: None,
            display_order: order,
            is_active: true,
        }
    }

    fn file(path: &str, file_type: Option<&str>) -> FileUploadMetadata {
        FileUploadMetadata {
            id: 1,
            uuid: Uuid::nil(),
            file_name: "cover.png".into(),
            file_type: file_type.map(String::from),
            file_size: Some(10),
            storage_path: format!("/data/{path}"),
            relative_path: path.into(),
            uploaded_by: 1,
            uploaded_by_uuid: None,
            uploaded_at: "2026-11-27T12:00:00Z".into(),
        }
    }

    #[test]
    fn category_fields_are_trimmed_and_bounded() {
        assert_eq!(
            clean_category(&fields("  Facilities ", 3)).unwrap(),
            CleanCategory {
                name: "Facilities".into(),
                description: None,
                display_order: 3,
            }
        );
        assert!(clean_category(&fields(" ", 0)).is_err());
        assert!(clean_category(&fields(&"x".repeat(NAME_MAX + 1), 0)).is_err());
        assert!(clean_category(&fields("A", -1)).is_err());
        assert!(clean_category(&fields("A", DISPLAY_ORDER_MAX + 1)).is_err());
    }

    #[test]
    fn a_cover_is_an_image_from_the_category_directory() {
        assert!(check_cover(&file("ideal/categories/2026/a.png", Some("image/png"))).is_ok());
        assert!(check_cover(&file("/ideal/categories/a.jpg", Some("image/jpeg"))).is_ok());
        let err = check_cover(&file("ideal/ideas/a.png", Some("image/png"))).unwrap_err();
        assert!(err.message().contains("category cover"), "{err}");
        let err = check_cover(&file("ideal/categories/a.pdf", Some("application/pdf")));
        assert!(err.unwrap_err().message().contains("not an image"));
        assert!(check_cover(&file("ideal/categories/a", None)).is_err());
    }
}
