//! What IdeaL installs in odo's database, read back for the tests: the
//! deploy scripts of `src/sqitch/odo-registration`.
//!
//! The scripts are SQL written to a fixed shape so that tests can read
//! them. A table's rows are one `INSERT INTO <table> (<columns>) VALUES`
//! with a row per line, up to its `ON CONFLICT`. Templates are a JSON
//! array between `$templates$` tags, one object per template with its
//! `sample_data`. Every deploy script is read, in name order, so a later
//! change that adds rows is seen; one that updates or removes rows is
//! not, and needs reading here when one is written.
//!
//! Compiled for tests only (see lib.rs).

use std::collections::BTreeMap;
use std::fs;
use std::path::PathBuf;

use serde_json::Value;

const TAG: &str = "$templates$";

/// A row: column name to value (text, integer, boolean or NULL).
pub type Row = BTreeMap<String, Value>;

/// Every deploy script, as (file name, text), in name order.
fn deploy_scripts() -> Vec<(String, String)> {
    let dir =
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../sqitch/odo-registration/deploy");
    let mut paths: Vec<_> = fs::read_dir(&dir)
        .unwrap_or_else(|e| panic!("read {}: {e}", dir.display()))
        .map(|e| e.expect("directory entry").path())
        .filter(|p| p.extension().is_some_and(|x| x == "sql"))
        .collect();
    paths.sort();
    let scripts: Vec<_> = paths
        .into_iter()
        .map(|p| {
            let name = p.file_name().unwrap().to_string_lossy().into_owned();
            let sql = fs::read_to_string(&p).expect("read deploy script");
            (name, sql)
        })
        .collect();
    assert!(
        !scripts.is_empty(),
        "no deploy scripts in {}",
        dir.display()
    );
    scripts
}

/// Every row the deploy scripts insert into `table`, in order.
pub fn rows(table: &str) -> Vec<Row> {
    let head = format!("INSERT INTO {table} (");
    let mut out = Vec::new();
    for (name, sql) in deploy_scripts() {
        let mut rest = sql.as_str();
        while let Some(start) = rest.find(&head) {
            let after = &rest[start + head.len()..];
            let (columns, after) = after
                .split_once(") VALUES\n")
                .unwrap_or_else(|| panic!("{name}: {table}: no VALUES list"));
            let columns: Vec<&str> = columns.split(',').map(str::trim).collect();
            let (body, after) = after
                .split_once("\nON CONFLICT")
                .unwrap_or_else(|| panic!("{name}: {table}: no ON CONFLICT"));
            for line in body.lines() {
                let values = line
                    .trim()
                    .trim_end_matches(',')
                    .strip_prefix('(')
                    .and_then(|l| l.strip_suffix(')'))
                    .and_then(tuple)
                    .unwrap_or_else(|| panic!("{name}: {table}: not a row: {line}"));
                assert_eq!(
                    values.len(),
                    columns.len(),
                    "{name}: {table}: {line} doesn't match {columns:?}"
                );
                out.push(columns.iter().map(|c| c.to_string()).zip(values).collect());
            }
            rest = after;
        }
    }
    out
}

/// The values of one row, without its parentheses: quoted text (with
/// `''` for a quote), integers, `true`, `false` and `NULL`.
fn tuple(text: &str) -> Option<Vec<Value>> {
    let mut values = Vec::new();
    let mut chars = text.chars().peekable();
    loop {
        while chars.next_if(|c| c.is_whitespace()).is_some() {}
        if chars.next_if_eq(&'\'').is_some() {
            let mut s = String::new();
            loop {
                match chars.next()? {
                    '\'' if chars.next_if_eq(&'\'').is_some() => s.push('\''),
                    '\'' => break,
                    c => s.push(c),
                }
            }
            values.push(Value::String(s));
        } else {
            let mut word = String::new();
            while let Some(c) = chars.next_if(|c| *c != ',') {
                word.push(c);
            }
            values.push(match word.trim() {
                "NULL" => Value::Null,
                "true" => Value::Bool(true),
                "false" => Value::Bool(false),
                n => Value::from(n.parse::<i64>().ok()?),
            });
        }
        while chars.next_if(|c| c.is_whitespace()).is_some() {}
        match chars.next() {
            None => return Some(values),
            Some(',') => continue,
            Some(_) => return None,
        }
    }
}

/// Every template in a `$templates$` block, as (file name, template).
pub fn templates() -> Vec<(String, Value)> {
    let mut out = Vec::new();
    for (name, sql) in deploy_scripts() {
        let mut rest = sql.as_str();
        while let Some(start) = rest.find(TAG) {
            let after = &rest[start + TAG.len()..];
            let end = after
                .find(TAG)
                .unwrap_or_else(|| panic!("{name}: unterminated {TAG} block"));
            let block: Vec<Value> = serde_json::from_str(&after[..end])
                .unwrap_or_else(|e| panic!("{name}: {TAG} block is not a JSON array: {e}"));
            out.extend(block.into_iter().map(|t| (name.clone(), t)));
            rest = &after[end + TAG.len()..];
        }
    }
    out
}

mod tests {
    use super::*;
    use odo_service::template::{render, render_text};

    #[test]
    fn rows_are_read_with_their_types() {
        assert_eq!(
            tuple("'it''s', NULL, 0, true,  'a, b'"),
            Some(vec![
                "it's".into(),
                Value::Null,
                0.into(),
                true.into(),
                "a, b".into()
            ])
        );
        assert_eq!(tuple("'unterminated"), None);
        assert_eq!(tuple("bare"), None);
        assert_eq!(tuple("'a' 'b'"), None);
    }

    #[test]
    fn every_template_renders_with_its_sample_data() {
        // odo-notify's API compiled a template against its sample data on
        // create and refused one that failed. The registration writes
        // odo's table directly, so this is that check: without it a broken
        // template would surface only as a render error when a
        // notification is sent. It renders as odo-notify sends: subject
        // and text body as text, the HTML body with its variables escaped.
        let templates = templates();
        assert!(!templates.is_empty(), "no {TAG} blocks found");
        let mut failures = Vec::new();
        for (file, t) in &templates {
            let code = t["code"].as_str().unwrap_or("<no code>");
            let sample = t.get("sample_data").cloned().unwrap_or(Value::Null);
            if !sample.is_object() {
                failures.push(format!("{file} {code}: no sample_data object"));
                continue;
            }
            for (field, html) in [
                ("subject_template", false),
                ("body_template", false),
                ("body_template_html", true),
            ] {
                let Some(text) = t[field].as_str() else {
                    continue;
                };
                let rendered = if html {
                    render(text, &sample)
                } else {
                    render_text(text, &sample)
                };
                if let Err(e) = rendered {
                    failures.push(format!("{file} {code} {field}: {e}"));
                }
            }
        }
        assert!(
            failures.is_empty(),
            "templates that fail to render:\n{}",
            failures.join("\n")
        );
    }

    #[test]
    fn a_broken_template_is_caught() {
        assert!(render_text("{{#if x}}unclosed", &serde_json::json!({"x": true})).is_err());
    }
}
