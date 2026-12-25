use tauri::State;

use crate::keys::{KeyError, KeyService, KeyStatus};

#[tauri::command]
pub async fn get_openrouter_key_status(
    keys: State<'_, KeyService>,
) -> Result<KeyStatus, KeyError> {
    run((*keys).clone(), KeyService::status).await
}

#[tauri::command]
pub async fn set_openrouter_key(
    keys: State<'_, KeyService>,
    api_key: String,
) -> Result<KeyStatus, KeyError> {
    run((*keys).clone(), move |service| {
        service.set_openrouter_key(&api_key)
    })
    .await
}

#[tauri::command]
pub async fn delete_openrouter_key(
    keys: State<'_, KeyService>,
) -> Result<KeyStatus, KeyError> {
    run((*keys).clone(), KeyService::delete_openrouter_key).await
}

/// Runs key work on a background thread: secure stores can block.
async fn run<T: Send + 'static>(
    keys: KeyService,
    work: impl FnOnce(&KeyService) -> Result<T, KeyError> + Send + 'static,
) -> Result<T, KeyError> {
    tauri::async_runtime::spawn_blocking(move || work(&keys))
        .await
        .map_err(|error| {
            log::error!("The key task failed: {error}");
            KeyError::Unavailable
        })?
}
