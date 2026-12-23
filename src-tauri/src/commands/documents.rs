use tauri::{AppHandle, Manager};
use tauri_plugin_dialog::{DialogExt, FilePath};
use tauri_plugin_fs::{FsExt, OpenOptions};

use crate::documents::{self, Document, DocumentError};

/// Lets the user pick a text or Markdown file and returns its content.
///
/// Rust opens the picker, so the UI never sees a path or link and has no general
/// file access. Returns `None` when the user closes the picker.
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
        .add_filter(filter_name, documents::PICKER_TYPES)
        .blocking_pick_file();

    picked.map(|file| read_picked(app, file)).transpose()
}

fn read_picked(app: &AppHandle, file: FilePath) -> Result<Document, DocumentError> {
    match file {
        FilePath::Path(path) => documents::read_path(&path),
        // Android returns a link that grants access to this one file only.
        FilePath::Url(link) if link.scheme() == "content" => {
            let name = app.path().file_name(link.as_str()).unwrap_or_default();
            documents::read_document(name, || {
                let mut options = OpenOptions::new();
                options.read(true);
                app.fs().open(link, options)
            })
        }
        // Any Android app can answer the picker. Refusing `file://` links stops
        // one from pointing at this app's private files.
        FilePath::Url(_) => Err(DocumentError::UnsupportedLocation),
    }
}
