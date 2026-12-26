use tauri::AppHandle;

use super::database::{now, with_database};
use crate::db::DatabaseError;
use crate::db::notes::{self, Note, NoteSummary};

#[tauri::command]
pub async fn create_note(
    app: AppHandle,
    title: String,
    body: String,
) -> Result<Note, DatabaseError> {
    with_database(app, move |db| notes::create_note(db, &title, &body, now())).await
}

#[tauri::command]
pub async fn update_note(
    app: AppHandle,
    note_id: i64,
    title: String,
    body: String,
) -> Result<Note, DatabaseError> {
    with_database(app, move |db| {
        notes::update_note(db, note_id, &title, &body, now())
    })
    .await
}

#[tauri::command]
pub async fn get_note(app: AppHandle, note_id: i64) -> Result<Note, DatabaseError> {
    with_database(app, move |db| notes::get_note(db, note_id)).await
}

#[tauri::command]
pub async fn delete_note(app: AppHandle, note_id: i64) -> Result<(), DatabaseError> {
    with_database(app, move |db| notes::delete_note(db, note_id)).await
}

#[tauri::command]
pub async fn list_notes(
    app: AppHandle,
    query: String,
    offset: u32,
) -> Result<Vec<NoteSummary>, DatabaseError> {
    with_database(app, move |db| notes::list_notes(db, &query, offset)).await
}
