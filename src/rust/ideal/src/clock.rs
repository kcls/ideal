//! "Today" in the organisation's time zone, and due dates measured in its
//! calendar days, never UTC's.
//!
//! The zone is the root org unit's, from odo-org, which Odo's core data
//! sets (odo `016_root_timezone`; TODO Q23). `IDEAL_TIME_ZONE` (default
//! America/Los_Angeles) stands in, with a warning, when the root has none
//! or one chrono-tz doesn't know.

use chrono::{Days, NaiveDate, Utc};
use chrono_tz::Tz;
use odo_client::error::{LocalError, LocalResult};
use serde::Serialize;
use tracing::warn;
use utoipa::ToSchema;

use crate::{AppState, lookup};

pub const DEFAULT_TIME_ZONE: &str = "America/Los_Angeles";

/// The fallback zone from the environment, checked at startup.
pub fn fallback_from_env() -> Result<Tz, String> {
    let name = std::env::var("IDEAL_TIME_ZONE").unwrap_or_else(|_| DEFAULT_TIME_ZONE.into());
    name.parse::<Tz>()
        .map_err(|_| format!("IDEAL_TIME_ZONE is not a time zone: {name}"))
}

/// The organisation's time zone: the root unit's, else the fallback.
/// Looked up once per process.
pub async fn zone(state: &AppState) -> LocalResult<Tz> {
    state
        .time_zone
        .get_or_try_init(|| async {
            let root = lookup::root_unit(state).await?;
            let detail = state.org_client.get_unit_detail_by_uuid(&root).await?;
            Ok::<Tz, LocalError>(match detail["org_unit"]["timezone"].as_str() {
                Some(name) => name.parse().unwrap_or_else(|_| {
                    warn!(
                        zone = name,
                        "root org unit has an unknown time zone; using the fallback"
                    );
                    state.fallback_time_zone
                }),
                None => {
                    warn!("root org unit has no time zone; using the fallback");
                    state.fallback_time_zone
                }
            })
        })
        .await
        .copied()
}

/// Today's date in `tz`.
pub fn today_in(tz: Tz) -> NaiveDate {
    Utc::now().with_timezone(&tz).date_naive()
}

pub async fn today(state: &AppState) -> LocalResult<NaiveDate> {
    Ok(today_in(zone(state).await?))
}

/// `days` calendar days after `from`.
pub fn add_days(from: NaiveDate, days: i32) -> NaiveDate {
    from.checked_add_days(Days::new(days.max(0) as u64))
        .unwrap_or(from)
}

/// Where a feasibility review stands against its due date.
#[derive(Serialize, ToSchema, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum DueStatus {
    /// Past its due date.
    Overdue,
    /// Due within the "due soon" window (a setting).
    DueSoon,
}

/// A review due on `due`, seen `today`, with a `soon_days` window. Only
/// a review in progress has a status; the caller decides that.
pub fn due_status(due: NaiveDate, today: NaiveDate, soon_days: i32) -> Option<DueStatus> {
    if due < today {
        Some(DueStatus::Overdue)
    } else if due <= add_days(today, soon_days) {
        Some(DueStatus::DueSoon)
    } else {
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn d(s: &str) -> NaiveDate {
        s.parse().unwrap()
    }

    #[test]
    fn due_status_counts_calendar_days() {
        let today = d("2026-11-25");
        assert_eq!(
            due_status(d("2026-11-24"), today, 3),
            Some(DueStatus::Overdue)
        );
        assert_eq!(
            due_status(d("2026-11-25"), today, 3),
            Some(DueStatus::DueSoon)
        );
        assert_eq!(
            due_status(d("2026-11-28"), today, 3),
            Some(DueStatus::DueSoon)
        );
        assert_eq!(due_status(d("2026-11-29"), today, 3), None);
        assert_eq!(
            due_status(d("2026-11-25"), today, 0),
            Some(DueStatus::DueSoon)
        );
        assert_eq!(due_status(d("2026-11-26"), today, 0), None);
    }

    #[test]
    fn adding_days_crosses_months() {
        assert_eq!(add_days(d("2026-11-25"), 14), d("2026-12-09"));
        assert_eq!(add_days(d("2026-11-25"), -3), d("2026-11-25"));
    }

    #[test]
    fn today_is_the_zones_date_not_utcs() {
        // 2026-11-26 03:00 UTC is still the 25th in Seattle.
        let utc = chrono::DateTime::parse_from_rfc3339("2026-11-26T03:00:00Z")
            .unwrap()
            .with_timezone(&Utc);
        let tz: Tz = "America/Los_Angeles".parse().unwrap();
        assert_eq!(utc.with_timezone(&tz).date_naive(), d("2026-11-25"));
    }

    #[test]
    fn the_default_zone_parses() {
        assert!(DEFAULT_TIME_ZONE.parse::<Tz>().is_ok());
    }
}
