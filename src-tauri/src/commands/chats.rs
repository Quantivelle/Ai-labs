use std::time::{SystemTime, UNIX_EPOCH};

use rusqlite::Connection;
use tauri::{AppHandle, Manager};

use crate::db::chats::{self, Chat, Message, Role};
use crate::db::{Database, DatabaseError};

#[tauri::command]
pub async fn create_chat(app: AppHandle, title: String) -> Result<Chat, DatabaseError> {
    with_database(app, move |db| chats::create_chat(db, &title, now())).await
}

#[tauri::command]
pub async fn list_chats(app: AppHandle, offset: u32) -> Result<Vec<Chat>, DatabaseError> {
    with_database(app, move |db| chats::list_chats(db, offset)).await
}

#[tauri::command]
pub async fn delete_chat(app: AppHandle, chat_id: i64) -> Result<(), DatabaseError> {
    with_database(app, move |db| chats::delete_chat(db, chat_id)).await
}

#[tauri::command]
pub async fn add_message(
    app: AppHandle,
    chat_id: i64,
    role: Role,
    content: String,
) -> Result<Message, DatabaseError> {
    let work = move |db: &mut Connection| chats::add_message(db, chat_id, role, content, now());
    with_database(app, work).await
}

#[tauri::command]
pub async fn list_messages(
    app: AppHandle,
    chat_id: i64,
    before_id: Option<i64>,
) -> Result<Vec<Message>, DatabaseError> {
    let work = move |db: &mut Connection| chats::list_messages(db, chat_id, before_id);
    with_database(app, work).await
}

/// Runs database work on a background thread.
async fn with_database<T: Send + 'static>(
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

fn now() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |time| time.as_millis() as i64)
}
