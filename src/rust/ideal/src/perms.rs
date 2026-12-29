//! The odo permissions IdeaL checks.
//!
//! Each one is installed in odo, with its description and role grants, by
//! `src/sqitch/odo-registration`; the tests below keep the two in step. `docs/permissions.md` says what each covers. Grants are
//! `min_depth` 0 and checks are made at the root org unit, so a role held
//! anywhere in the tree applies everywhere.

pub const ACCESS: &str = "ideal.access";
pub const IDEA_WRITE: &str = "ideal.idea.write";
pub const REVIEW_ACCESS: &str = "ideal.review.access";
pub const REVIEW_MANAGE: &str = "ideal.review.manage";
pub const MODERATE: &str = "ideal.moderate";
pub const REFERENCE_ADMIN: &str = "ideal.reference.admin";
pub const SETTINGS_ADMIN: &str = "ideal.settings.admin";

/// Every IdeaL permission, in the order `me/get` reports them.
pub const ALL: &[&str] = &[
    ACCESS,
    IDEA_WRITE,
    REVIEW_ACCESS,
    REVIEW_MANAGE,
    MODERATE,
    REFERENCE_ADMIN,
    SETTINGS_ADMIN,
];

/// The roles, lowest first. Each holds everything the one before it does.
pub const USER_ROLE: &str = "ideal-user";
pub const REVIEWER_ROLE: &str = "ideal-reviewer";
pub const DIRECTOR_ROLE: &str = "ideal-director";
pub const ADMIN_ROLE: &str = "ideal-admin";
pub const ROLES: &[&str] = &[USER_ROLE, REVIEWER_ROLE, DIRECTOR_ROLE, ADMIN_ROLE];

#[cfg(test)]
mod tests {
    use super::*;
    use crate::registration::{Row, rows};
    use std::collections::BTreeSet;

    fn column<'a>(rows: &'a [Row], key: &str) -> BTreeSet<&'a str> {
        rows.iter().map(|r| r[key].as_str().unwrap()).collect()
    }

    fn grants<'a>(all: &'a [Row], role: &str) -> BTreeSet<&'a str> {
        all.iter()
            .filter(|g| g["role"] == role)
            .map(|g| g["perm"].as_str().unwrap())
            .collect()
    }

    #[test]
    fn registration_installs_exactly_these_ideal_permissions() {
        let perms = rows("authz.permission");
        let registered: BTreeSet<&str> = column(&perms, "code")
            .into_iter()
            .filter(|p| !p.starts_with("odo."))
            .collect();
        let ours: BTreeSet<&str> = ALL.iter().copied().collect();
        assert_eq!(registered, ours);
        assert_eq!(ours.len(), ALL.len(), "ALL has no duplicates");
    }

    #[test]
    fn grants_name_known_roles_and_permissions_at_depth_zero() {
        let roles = rows("authz.role");
        let roles = column(&roles, "code");
        assert_eq!(roles, ROLES.iter().copied().collect());
        let perms = rows("authz.permission");
        let registered = column(&perms, "code");
        for g in rows("authz.role_permission") {
            let perm = g["perm"].as_str().unwrap();
            assert!(roles.contains(g["role"].as_str().unwrap()), "{g:?}");
            // Odo's own permissions (sessions, user reads) are installed
            // by Odo; the rest by IdeaL's registration.
            assert!(
                registered.contains(perm) || perm.starts_with("odo.auth."),
                "{g:?}"
            );
            assert_eq!(g["min_depth"], 0, "{g:?}");
        }
    }

    #[test]
    fn each_role_holds_everything_the_one_below_does() {
        let all = rows("authz.role_permission");
        for pair in ROLES.windows(2) {
            let lower = grants(&all, pair[0]);
            let upper = grants(&all, pair[1]);
            assert!(
                lower.is_subset(&upper),
                "{} lacks {:?}",
                pair[1],
                lower.difference(&upper)
            );
        }
        let ours: BTreeSet<&str> = ALL.iter().copied().collect();
        let admin = grants(&all, ADMIN_ROLE);
        assert!(ours.is_subset(&admin), "{:?}", ours.difference(&admin));
    }

    #[test]
    fn every_role_can_sign_in_and_use_the_app() {
        let all = rows("authz.role_permission");
        for role in ROLES {
            let g = grants(&all, role);
            for perm in ["odo.auth.session", ACCESS] {
                assert!(g.contains(perm), "{role} lacks {perm}");
            }
        }
    }

    #[test]
    fn no_role_can_send_notifications_itself() {
        // The service sends as odo-notify-service (TODO Q10).
        let all = rows("authz.role_permission");
        for role in ROLES {
            assert!(!grants(&all, role).contains("odo.notify.send"), "{role}");
        }
    }

    #[test]
    fn every_saml_user_gets_the_user_role() {
        let defaults = rows("authz.saml_default_role");
        assert_eq!(column(&defaults, "role"), [USER_ROLE].into());
    }
}
