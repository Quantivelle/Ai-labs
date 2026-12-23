use tauri::AppHandle;
use tauri_plugin_dialog::DialogExt;

use crate::documents::{self, Document, DocumentError};

/// Lets the user pick a text or Markdown file and returns its content.
///
/// Rust opens the picker, so the UI never sends a path and has no general file
/// access. Returns `None` when the user closes the picker.
#[tauri::command]
pub async fn open_document(
    app: AppHandle,
    filter_name: String,
) -> Result<Option<Document>, DocumentError> {
    // Both the picker and the file read block, so keep them off async threads.
    tauri::async_runtime::spawn_blocking(move || pick_and_read(&app, filter_name))
        .await
        .map_err(|error| {
            log::error!("The document task failed: {error}");
            DocumentError::ReadFailed
        })?
}

fn pick_and_read(app: &AppHandle, filter_name: String) -> Result<Option<Document>, DocumentError> {
    let picked = app
        .dialog()
        .file()
        .add_filter(filter_name, documents::PICKER_EXTENSIONS)
        .blocking_pick_file();

    let Some(file) = picked else {
        return Ok(None);
    };

    // TODO: Android returns `content://` links, which `std::fs` cannot open.
    // Supporting them needs the Owner's decision on `tauri-plugin-fs`.
    let path = file
        .into_path()
        .map_err(|_| DocumentError::UnsupportedLocation)?;

    documents::read_document(&path).map(Some)
}
