//! Field checks the write endpoints share. Errors name the API field, so
//! the UI can put the message next to it.

use odo_client::error::{LocalError, LocalResult};
use sea_orm::{DbErr, SqlErr};

/// A required text field: trimmed, at least `min` and at most `max`
/// characters.
pub fn required(value: &str, field: &str, min: usize, max: usize) -> LocalResult<String> {
    let v = value.trim();
    let n = v.chars().count();
    if n < min {
        return Err(LocalError::invalid_input(if min <= 1 {
            format!("{field} is required")
        } else {
            format!("{field} must be at least {min} characters")
        }));
    }
    if n > max {
        return Err(LocalError::invalid_input(format!(
            "{field} must be at most {max} characters"
        )));
    }
    Ok(v.to_string())
}

/// An optional text field: trimmed, empty as none, at most `max`
/// characters.
pub fn optional(value: Option<&str>, field: &str, max: usize) -> LocalResult<Option<String>> {
    let Some(v) = value.map(str::trim).filter(|v| !v.is_empty()) else {
        return Ok(None);
    };
    if v.chars().count() > max {
        return Err(LocalError::invalid_input(format!(
            "{field} must be at most {max} characters"
        )));
    }
    Ok(Some(v.to_string()))
}

/// A write's database error, a unique-index violation becoming a 409
/// (`code`) that names `field`.
pub fn unique(e: DbErr, code: &'static str, field: &str, message: &str) -> LocalError {
    match e.sql_err() {
        Some(SqlErr::UniqueConstraintViolation(_)) => {
            LocalError::conflict(code, Some(field), message)
        }
        _ => e.into(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn required_trims_and_bounds() {
        assert_eq!(required("  Kiosks  ", "title", 3, 120).unwrap(), "Kiosks");
        let err = required(" ab ", "title", 3, 120).unwrap_err();
        assert_eq!(
            err.message(),
            "Invalid input: title must be at least 3 characters"
        );
        let err = required("   ", "body", 1, 10).unwrap_err();
        assert_eq!(err.message(), "Invalid input: body is required");
        let err = required(&"x".repeat(121), "title", 3, 120).unwrap_err();
        assert_eq!(
            err.message(),
            "Invalid input: title must be at most 120 characters"
        );
        // Characters, not bytes.
        assert!(required(&"é".repeat(120), "title", 3, 120).is_ok());
    }

    #[test]
    fn optional_treats_blank_as_none() {
        assert_eq!(optional(None, "details", 10).unwrap(), None);
        assert_eq!(optional(Some("   "), "details", 10).unwrap(), None);
        assert_eq!(
            optional(Some(" hi "), "details", 10).unwrap(),
            Some("hi".to_string())
        );
        assert!(optional(Some(&"x".repeat(11)), "details", 10).is_err());
    }
}
