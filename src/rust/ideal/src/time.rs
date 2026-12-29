//! Timestamps leave the API as UTC RFC 3339.

use chrono::{DateTime, Utc};
use sea_orm::prelude::DateTimeWithTimeZone;

pub fn utc(t: DateTimeWithTimeZone) -> DateTime<Utc> {
    t.with_timezone(&Utc)
}
