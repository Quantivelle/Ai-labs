use super::*;
use crate::db::Database;
use crate::test_support::TempFolder;

fn with_cache(name: &str, test: impl FnOnce(&Connection) -> Result<(), DatabaseError>) {
    let folder = TempFolder::new(name);
    let database = Database::new(folder.0.join("database/test.db"));
    database.run(|connection| test(connection)).unwrap();
}

fn entry(id: &str, name: &str, context_length: i64, pricing: &str) -> String {
    format!(
        "{{\"id\":\"{id}\",\"name\":\"{name}\",\"context_length\":{context_length},\"pricing\":{pricing}}}"
    )
}

fn catalog(entries: &[String]) -> String {
    format!("{{\"data\":[{}]}}", entries.join(","))
}

fn ids(models: &[FreeModel]) -> Vec<&str> {
    models.iter().map(|model| model.id.as_str()).collect()
}

#[test]
fn keeps_only_models_listed_at_zero_in_every_price() {
    let all_zero = "{\"prompt\":\"0\",\"completion\":\"0\",\"request\":\"0\",\
        \"image\":\"0\",\"web_search\":\"0\",\"internal_reasoning\":\"0\"}";
    let entries = vec![
        entry("zeta/free", "Zeta", 128000, all_zero),
        entry(
            "alpha/free",
            "Alpha",
            64000,
            "{\"prompt\":\"0\",\"completion\":\"0\"}",
        ),
        entry(
            "paid",
            "Paid",
            64000,
            "{\"prompt\":\"0\",\"completion\":\"0.000001\"}",
        ),
        entry(
            "per-request",
            "Per Request",
            64000,
            "{\"prompt\":\"0\",\"completion\":\"0\",\"request\":\"0.001\"}",
        ),
        entry(
            "tiny",
            "Tiny",
            64000,
            "{\"prompt\":\"1e-9\",\"completion\":\"0\"}",
        ),
        entry(
            "router",
            "Router",
            64000,
            "{\"prompt\":\"-1\",\"completion\":\"-1\"}",
        ),
        entry("no-prices", "No Prices", 64000, "{}"),
        entry(
            "numeric/free",
            "Numeric",
            32000,
            "{\"prompt\":0,\"completion\":0.0}",
        ),
    ];
    let without_pricing =
        "{\"id\":\"unpriced\",\"name\":\"Unpriced\",\"context_length\":64000}".to_string();
    let mut all = entries;
    all.push(without_pricing);

    let models = free_models_from_json(&catalog(&all)).unwrap();
    // Sorted by name: Alpha, Numeric, Zeta.
    assert_eq!(ids(&models), ["alpha/free", "numeric/free", "zeta/free"]);
    assert_eq!(models[0].context_length, 64000);
}

#[test]
fn drops_broken_and_duplicate_entries() {
    let long_id = "x".repeat(MAX_ID_CHARS + 1);
    let all_zero = "{\"prompt\":\"0\",\"completion\":\"0\"}";
    let entries = vec![
        entry("keep", "Keep", 1000, all_zero),
        entry("keep", "Keep Again", 2000, all_zero),
        entry("no-name", "   ", 1000, all_zero),
        entry("no-context", "No Context", 0, all_zero),
        entry(&long_id, "Long", 1000, all_zero),
    ];
    let models = free_models_from_json(&catalog(&entries)).unwrap();
    assert_eq!(ids(&models), ["keep"]);
    assert_eq!(models[0].name, "Keep");
}

#[test]
fn bad_catalogs_are_unavailable() {
    assert_eq!(
        free_models_from_json("not json"),
        Err(DatabaseError::Unavailable)
    );
    assert_eq!(free_models_from_json("{}"), Err(DatabaseError::Unavailable));
}

#[test]
fn a_refreshed_list_is_cached_then_goes_stale() {
    with_cache("models-refresh", |connection| {
        let all_zero = "{\"prompt\":\"0\",\"completion\":\"0\"}";
        let json = catalog(&[entry("a/free", "A", 1000, all_zero)]);

        let fresh = apply_refresh(connection, 1000, Ok(json))?;
        assert!(fresh.updated);
        assert!(!fresh.stale);
        assert_eq!(fresh.fetched_at, 1000);
        assert_eq!(ids(&fresh.models), ["a/free"]);

        let later = 1000 + STALE_AFTER_MS + 1;
        let stale = list_cached(connection, later)?;
        assert!(!stale.updated);
        assert!(stale.stale);
        assert_eq!(stale.fetched_at, 1000);
        assert_eq!(ids(&stale.models), ["a/free"]);
        Ok(())
    });
}

#[test]
fn a_failed_refresh_keeps_the_cached_list() {
    with_cache("models-fallback", |connection| {
        let all_zero = "{\"prompt\":\"0\",\"completion\":\"0\"}";
        let json = catalog(&[entry("a/free", "A", 1000, all_zero)]);
        apply_refresh(connection, 1000, Ok(json))?;

        let kept = apply_refresh(connection, 2000, Err(DatabaseError::Unavailable))?;
        assert!(!kept.updated);
        assert_eq!(kept.fetched_at, 1000);
        assert_eq!(ids(&kept.models), ["a/free"]);
        Ok(())
    });
}

#[test]
fn a_failed_refresh_without_a_cache_is_unavailable() {
    with_cache("models-empty", |connection| {
        assert_eq!(
            apply_refresh(connection, 1000, Err(DatabaseError::Unavailable)),
            Err(DatabaseError::Unavailable)
        );
        let empty = list_cached(connection, 1000)?;
        assert!(empty.models.is_empty());
        assert_eq!(empty.fetched_at, 0);
        assert!(empty.stale);
        Ok(())
    });
}

#[test]
fn a_corrupt_cache_reads_as_empty() {
    with_cache("models-corrupt", |connection| {
        let all_zero = "{\"prompt\":\"0\",\"completion\":\"0\"}";
        let json = catalog(&[entry("a/free", "A", 1000, all_zero)]);
        apply_refresh(connection, 1000, Ok(json))?;
        connection.execute("UPDATE model_cache SET models_json = 'not json'", [])?;

        let empty = list_cached(connection, 2000)?;
        assert!(empty.models.is_empty());
        assert_eq!(empty.fetched_at, 0);
        Ok(())
    });
}
