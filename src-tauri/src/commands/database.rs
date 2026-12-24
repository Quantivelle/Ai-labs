use std::time::{SystemTime, UNIX_EPOCH};

use rusqlite::Connection;
use tauri::{AppHandle, Manager};

use crate::db::{Database, DatabaseError};

/// Runs database work on a background thread.
pub async fn with_database<T: Send + 'static>(
    app: AppHandle,
    work: impl FnOnce(&mut Connection) -> Result<T, DatabaseError> + Send + 'static,
) -> Result<T, DatabaseError> {
    tauri::async_runtime::spawn_blocking(move || app.state::<Database>().run(work))
        .await
        .map_err(|error| {
            log::error!("The database task failed: {error}");
            DatabaseError::Unavailable
        })?
}

/// The current time in milliseconds since 1970-01-01 UTC.
pub fn now() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |time| time.as_millis() as i64)
}
