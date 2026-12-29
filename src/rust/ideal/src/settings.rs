//! Site-wide settings (`ideal.setting`): one row per named setting,
//! read through typed fields that fall back to the defaults the seed
//! installs when a row is missing or unreadable.

use std::sync::Arc;

use axum::Json;
use axum::extract::State;
use chrono::{DateTime, Utc};
use odo_client::error::{ApiResult, LocalError, LocalResult};
use sea_orm::{
    ActiveValue::Set, ColumnTrait, ConnectionTrait, EntityTrait, QueryFilter, QuerySelect,
    TransactionTrait,
};
use serde::{Deserialize, Serialize};
use tracing::warn;
use utoipa::ToSchema;

use crate::caller::{self, Caller};
use crate::entity::setting;
use crate::time::utc;
use crate::{AppState, perms};

#[derive(Serialize, Deserialize, ToSchema, Clone, Debug, PartialEq, Eq)]
pub struct Settings {
    /// Days a responsible manager has for a feasibility review (1-365).
    pub feasibility_sla_days: i32,
    /// How many days before its due date a review shows as due soon
    /// (0-60).
    pub feasibility_due_soon_days: i32,
    /// Day of the week the criteria panel usually meets: 0 = Sunday ...
    /// 6 = Saturday.
    pub panel_default_weekday: i32,
    /// Which occurrence of that weekday in the month: 1-4, or 5 for the
    /// last.
    pub panel_default_week_of_month: i32,
}

/// The seed's values (src/sqitch/core/deploy/002_seed.sql): KCLS's
/// 14-day feasibility review and first-Monday panel.
impl Default for Settings {
    fn default() -> Self {
        Self {
            feasibility_sla_days: 14,
            feasibility_due_soon_days: 3,
            panel_default_weekday: 1,
            panel_default_week_of_month: 1,
        }
    }
}

/// One setting: its row name, its API field and its allowed range.
struct Field {
    name: &'static str,
    field: &'static str,
    min: i32,
    max: i32,
    get: fn(&Settings) -> i32,
    set: fn(&mut Settings, i32),
}

const FIELDS: [Field; 4] = [
    Field {
        name: "feasibility.sla_days",
        field: "feasibility_sla_days",
        min: 1,
        max: 365,
        get: |s| s.feasibility_sla_days,
        set: |s, v| s.feasibility_sla_days = v,
    },
    Field {
        name: "feasibility.due_soon_days",
        field: "feasibility_due_soon_days",
        min: 0,
        max: 60,
        get: |s| s.feasibility_due_soon_days,
        set: |s, v| s.feasibility_due_soon_days = v,
    },
    Field {
        name: "panel.default_weekday",
        field: "panel_default_weekday",
        min: 0,
        max: 6,
        get: |s| s.panel_default_weekday,
        set: |s, v| s.panel_default_weekday = v,
    },
    Field {
        name: "panel.default_week_of_month",
        field: "panel_default_week_of_month",
        min: 1,
        max: 5,
        get: |s| s.panel_default_week_of_month,
        set: |s, v| s.panel_default_week_of_month = v,
    },
];

impl Settings {
    /// The settings the rows hold, a default standing in for any row that
    /// is missing or out of range.
    fn from_rows(rows: &[setting::Model]) -> Self {
        let mut settings = Self::default();
        for f in &FIELDS {
            let Some(row) = rows.iter().find(|r| r.name == f.name) else {
                continue;
            };
            match row.value.as_i64().and_then(|v| i32::try_from(v).ok()) {
                Some(v) if (f.min..=f.max).contains(&v) => (f.set)(&mut settings, v),
                _ => warn!(
                    setting = f.name,
                    value = %row.value,
                    "unreadable setting; using its default"
                ),
            }
        }
        settings
    }

    fn validate(&self) -> LocalResult<()> {
        for f in &FIELDS {
            let v = (f.get)(self);
            if !(f.min..=f.max).contains(&v) {
                return Err(LocalError::invalid_input(format!(
                    "{} must be between {} and {}",
                    f.field, f.min, f.max
                )));
            }
        }
        Ok(())
    }
}

fn names() -> impl Iterator<Item = &'static str> {
    FIELDS.iter().map(|f| f.name)
}

/// The current settings, for code that needs them.
pub async fn load(db: &impl ConnectionTrait) -> LocalResult<Settings> {
    let rows = setting::Entity::find()
        .filter(setting::Column::Name.is_in(names()))
        .all(db)
        .await?;
    Ok(Settings::from_rows(&rows))
}

/// When the settings last changed: the newest of their rows.
fn last_changed(rows: &[setting::Model]) -> Option<DateTime<Utc>> {
    rows.iter().map(|r| utc(r.updated_at)).max()
}

#[derive(Serialize, ToSchema)]
pub struct SettingsResponse {
    #[serde(flatten)]
    pub settings: Settings,
    /// When any of them last changed; send it back with an update.
    pub updated_at: Option<DateTime<Utc>>,
}

#[derive(Deserialize, ToSchema)]
pub struct UpdateSettingsRequest {
    #[serde(flatten)]
    pub settings: Settings,
    /// The `updated_at` the caller read. The update is refused
    /// (`SETTINGS_CHANGED`) if the settings have changed since.
    pub updated_at: Option<DateTime<Utc>>,
}

async fn read(db: &impl ConnectionTrait) -> LocalResult<SettingsResponse> {
    let rows = setting::Entity::find()
        .filter(setting::Column::Name.is_in(names()))
        .all(db)
        .await?;
    Ok(SettingsResponse {
        settings: Settings::from_rows(&rows),
        updated_at: last_changed(&rows),
    })
}

#[utoipa::path(
    post,
    path = "/api/v1/ideal/settings/get",
    responses((status = 200, body = SettingsResponse, description = "IdeaL's settings")),
    security(("bearer" = [])),
    tag = "settings"
)]
pub async fn get_settings(State(state): State<Arc<AppState>>) -> ApiResult<Json<SettingsResponse>> {
    caller::authorize(&state, perms::ACCESS).await?;
    Ok(Json(read(&state.db).await?))
}

#[utoipa::path(
    post,
    path = "/api/v1/ideal/settings/update",
    request_body = UpdateSettingsRequest,
    responses(
        (status = 200, body = SettingsResponse, description = "The settings, as saved"),
        (status = 409, description = "SETTINGS_CHANGED: changed since the caller read them"),
    ),
    security(("bearer" = [])),
    tag = "settings"
)]
pub async fn update_settings(
    State(state): State<Arc<AppState>>,
    Json(req): Json<UpdateSettingsRequest>,
) -> ApiResult<Json<SettingsResponse>> {
    let Caller { uuid } = caller::authorize(&state, perms::SETTINGS_ADMIN).await?;
    req.settings.validate()?;

    let txn = state.db.begin().await?;
    let rows = setting::Entity::find()
        .filter(setting::Column::Name.is_in(names()))
        .lock_exclusive()
        .all(&txn)
        .await?;
    if last_changed(&rows) != req.updated_at {
        return Err(LocalError::conflict(
            "SETTINGS_CHANGED",
            None,
            "The settings were changed by someone else. Reload them and try again.",
        )
        .into());
    }

    let current = Settings::from_rows(&rows);
    let now = Utc::now();
    for f in &FIELDS {
        let wanted = (f.get)(&req.settings);
        let row = rows.iter().find(|r| r.name == f.name);
        // Rewrite only what changed, so updated_by names whoever changed
        // each value.
        if row.is_some() && (f.get)(&current) == wanted {
            continue;
        }
        let active = setting::ActiveModel {
            name: Set(f.name.to_string()),
            value: Set(serde_json::json!(wanted)),
            updated_at: Set(now.into()),
            updated_by: Set(Some(uuid)),
            ..Default::default()
        };
        if row.is_some() {
            setting::Entity::update(active).exec(&txn).await?;
        } else {
            setting::Entity::insert(active).exec(&txn).await?;
        }
    }

    let saved = read(&txn).await?;
    txn.commit().await?;
    Ok(Json(saved))
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::TimeZone;

    fn row(name: &str, value: serde_json::Value, minute: u32) -> setting::Model {
        setting::Model {
            name: name.to_string(),
            value,
            description: None,
            updated_at: Utc
                .with_ymd_and_hms(2026, 11, 25, 12, minute, 0)
                .unwrap()
                .into(),
            updated_by: None,
        }
    }

    #[test]
    fn missing_rows_take_the_seed_defaults() {
        assert_eq!(Settings::from_rows(&[]), Settings::default());
    }

    #[test]
    fn rows_override_the_defaults() {
        let s = Settings::from_rows(&[
            row("feasibility.sla_days", serde_json::json!(21), 0),
            row("panel.default_week_of_month", serde_json::json!(5), 0),
        ]);
        assert_eq!(s.feasibility_sla_days, 21);
        assert_eq!(s.panel_default_week_of_month, 5);
        assert_eq!(s.feasibility_due_soon_days, 3);
    }

    #[test]
    fn unreadable_or_out_of_range_rows_fall_back() {
        let s = Settings::from_rows(&[
            row("feasibility.sla_days", serde_json::json!("fourteen"), 0),
            row("panel.default_weekday", serde_json::json!(7), 0),
            row("feasibility.due_soon_days", serde_json::json!(1.5), 0),
        ]);
        assert_eq!(s, Settings::default());
    }

    #[test]
    fn validation_names_the_field_and_its_range() {
        let mut s = Settings::default();
        assert!(s.validate().is_ok());
        s.panel_default_weekday = 7;
        let err = s.validate().unwrap_err();
        assert!(
            err.message()
                .contains("panel_default_weekday must be between 0 and 6"),
            "{}",
            err.message()
        );
        s = Settings {
            feasibility_sla_days: 0,
            ..Settings::default()
        };
        assert!(s.validate().is_err());
    }

    #[test]
    fn last_changed_is_the_newest_row() {
        let rows = [
            row("feasibility.sla_days", serde_json::json!(14), 5),
            row("panel.default_weekday", serde_json::json!(1), 9),
        ];
        assert_eq!(
            last_changed(&rows),
            Some(Utc.with_ymd_and_hms(2026, 11, 25, 12, 9, 0).unwrap())
        );
        assert_eq!(last_changed(&[]), None);
    }
}
