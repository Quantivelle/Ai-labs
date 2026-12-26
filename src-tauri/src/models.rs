//! The free model list. Rust fetches OpenRouter's catalog, keeps only
//! models listed at $0 in every pricing field, and caches the result in
//! SQLite so the chat screen works offline and rarely touches the network.

use std::collections::HashSet;
use std::time::Duration;

use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::db::DatabaseError;

/// Chat-capable models only, to keep the reply small on slow connections.
const MODELS_URL: &str = "https://openrouter.ai/api/v1/models?endpoints=/api/v1/chat/completions";
const MAX_CATALOG_BYTES: u64 = 2 * 1024 * 1024;
/// A cached list older than this is refreshed when the chat screen opens.
const STALE_AFTER_MS: i64 = 24 * 60 * 60 * 1000;
const MAX_ID_CHARS: usize = 200;
const MAX_NAME_CHARS: usize = 200;
const MAX_CONTEXT: i64 = 10_000_000;
/// The cache is a single row.
const CACHE_ID: i64 = 1;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FreeModel {
    pub id: String,
    pub name: String,
    pub context_length: i64,
}

/// The list shown by the UI, plus where it came from. `updated` is true
/// only when a network refresh supplied it just now.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FreeModelList {
    pub models: Vec<FreeModel>,
    pub fetched_at: i64,
    pub stale: bool,
    pub updated: bool,
}

/// The cached list, without any network work. Empty and stale when there
/// is no cache yet, so the UI knows to ask for a refresh.
pub fn list_cached(db: &Connection, now_ms: i64) -> Result<FreeModelList, DatabaseError> {
    Ok(match read_cache(db)? {
        Some((models, fetched_at)) => FreeModelList {
            stale: is_stale(fetched_at, now_ms),
            models,
            fetched_at,
            updated: false,
        },
        None => FreeModelList {
            models: Vec::new(),
            fetched_at: 0,
            stale: true,
            updated: false,
        },
    })
}

/// The saved free list's entry for one model, if it is listed at $0
/// there. Sending checks this first, so a model that is not on the
/// free list can never be used by mistake.
pub fn cached_free_model(db: &Connection, id: &str) -> Result<Option<FreeModel>, DatabaseError> {
    let models = match read_cache(db)? {
        Some((models, _)) => models,
        None => Vec::new(),
    };
    Ok(models.into_iter().find(|model| model.id == id))
}

/// Stores a freshly fetched catalog, or keeps the cached list when the
/// fetch failed. Only fails when there is nothing to show.
pub fn apply_refresh(
    db: &Connection,
    now_ms: i64,
    fetched: Result<String, DatabaseError>,
) -> Result<FreeModelList, DatabaseError> {
    let refreshed = fetched.and_then(|json| free_models_from_json(&json));
    match refreshed {
        Ok(models) => {
            store_cache(db, &models, now_ms)?;
            Ok(FreeModelList {
                models,
                fetched_at: now_ms,
                stale: false,
                updated: true,
            })
        }
        Err(error) => match read_cache(db)? {
            Some((models, fetched_at)) => Ok(FreeModelList {
                stale: is_stale(fetched_at, now_ms),
                models,
                fetched_at,
                updated: false,
            }),
            None => Err(error),
        },
    }
}

/// Downloads the catalog. The URL is fixed and needs no key, so nothing
/// personal is sent. Blocks, so callers run it on a background thread.
pub fn fetch_catalog_json() -> Result<String, DatabaseError> {
    let agent = ureq::Agent::new_with_config(
        ureq::config::Config::builder()
            .https_only(true)
            .timeout_global(Some(Duration::from_secs(30)))
            .build(),
    );
    let mut response = agent.get(MODELS_URL).call().map_err(|error| {
        log::warn!("The model list could not be fetched: {error}");
        DatabaseError::Unavailable
    })?;
    response
        .body_mut()
        .with_config()
        .limit(MAX_CATALOG_BYTES)
        .read_to_string()
        .map_err(|error| {
            log::warn!("The model list could not be read: {error}");
            DatabaseError::Unavailable
        })
}

/// Keeps only the models listed at $0 in every pricing field. Anything
/// else — a tiny price, a `-1` dynamic router, a missing price — is
/// dropped, so a listed model can never cost the user money by surprise.
/// Network data is untrusted, so every entry is checked before use.
pub fn free_models_from_json(json: &str) -> Result<Vec<FreeModel>, DatabaseError> {
    let catalog: Value = serde_json::from_str(json).map_err(|error| {
        log::warn!("The model list was not valid JSON: {error}");
        DatabaseError::Unavailable
    })?;
    let entries = catalog
        .get("data")
        .and_then(Value::as_array)
        .ok_or_else(|| {
            log::warn!("The model list had no model data.");
            DatabaseError::Unavailable
        })?;
    let mut models = Vec::new();
    let mut seen = HashSet::new();
    for entry in entries {
        let Some(model) = free_model(entry) else {
            continue;
        };
        if seen.insert(model.id.clone()) {
            models.push(model);
        }
    }
    models.sort_by(|a, b| a.name.cmp(&b.name).then_with(|| a.id.cmp(&b.id)));
    Ok(models)
}

fn free_model(entry: &Value) -> Option<FreeModel> {
    if !all_zero_pricing(entry.get("pricing")?) {
        return None;
    }
    let id = clean_text(entry.get("id")?, MAX_ID_CHARS)?;
    let name = clean_text(entry.get("name")?, MAX_NAME_CHARS)?;
    let context_length = entry.get("context_length")?.as_i64()?;
    if !(1..=MAX_CONTEXT).contains(&context_length) {
        return None;
    }
    Some(FreeModel {
        id,
        name,
        context_length,
    })
}

/// Prompt and completion must be present and $0, and every other price
/// the provider lists must be $0 as well.
fn all_zero_pricing(pricing: &Value) -> bool {
    let Some(fields) = pricing.as_object() else {
        return false;
    };
    fields.get("prompt").is_some_and(is_zero_price)
        && fields.get("completion").is_some_and(is_zero_price)
        && fields.values().all(is_zero_price)
}

fn is_zero_price(value: &Value) -> bool {
    match value {
        Value::String(text) => text
            .trim()
            .parse::<f64>()
            .is_ok_and(|price| price.to_bits() == 0),
        Value::Number(number) => {
            number.as_i64() == Some(0) || number.as_f64().is_some_and(|v| v.to_bits() == 0)
        }
        _ => false,
    }
}

fn clean_text(value: &Value, max_chars: usize) -> Option<String> {
    let text = value.as_str()?.trim();
    let length = text.chars().count();
    if length == 0 || length > max_chars {
        None
    } else {
        Some(text.to_string())
    }
}

fn is_stale(fetched_at: i64, now_ms: i64) -> bool {
    now_ms.saturating_sub(fetched_at) > STALE_AFTER_MS
}

fn read_cache(db: &Connection) -> Result<Option<(Vec<FreeModel>, i64)>, DatabaseError> {
    let row = db
        .query_row(
            "SELECT models_json, fetched_at FROM model_cache WHERE id = ?1",
            params![CACHE_ID],
            |row| Ok((row.get::<_, String>(0)?, row.get::<_, i64>(1)?)),
        )
        .optional()?;
    let Some((json, fetched_at)) = row else {
        return Ok(None);
    };
    match serde_json::from_str::<Vec<FreeModel>>(&json) {
        Ok(models) => Ok(Some((models, fetched_at))),
        Err(error) => {
            // Only our own writing should be here; a refresh replaces it.
            log::warn!("The saved model list could not be read: {error}");
            Ok(None)
        }
    }
}

fn store_cache(
    db: &Connection,
    models: &[FreeModel],
    fetched_at: i64,
) -> Result<(), DatabaseError> {
    let json = serde_json::to_string(models).map_err(|error| {
        log::error!("The model list could not be saved: {error}");
        DatabaseError::Unavailable
    })?;
    db.execute(
        "INSERT INTO model_cache (id, models_json, fetched_at) VALUES (?1, ?2, ?3)
         ON CONFLICT (id) DO UPDATE SET \
         models_json = excluded.models_json, fetched_at = excluded.fetched_at",
        params![CACHE_ID, json, fetched_at],
    )?;
    Ok(())
}

#[cfg(test)]
#[path = "models_tests.rs"]
mod tests;
