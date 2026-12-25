use tauri::AppHandle;

use super::database::{now, with_database};
use crate::db::DatabaseError;
use crate::models::{self, FreeModelList};

#[tauri::command]
pub async fn list_free_models(app: AppHandle) -> Result<FreeModelList, DatabaseError> {
    with_database(app, |db| models::list_cached(db, now())).await
}

#[tauri::command]
pub async fn refresh_free_models(app: AppHandle) -> Result<FreeModelList, DatabaseError> {
    // The network wait happens off the database thread; only the result
    // comes back to be stored or traded for the cached list.
    let fetched = tauri::async_runtime::spawn_blocking(models::fetch_catalog_json)
        .await
        .unwrap_or_else(|error| {
            log::error!("The model fetch task failed: {error}");
            Err(DatabaseError::Unavailable)
        });
    with_database(app, move |db| models::apply_refresh(db, now(), fetched)).await
}
