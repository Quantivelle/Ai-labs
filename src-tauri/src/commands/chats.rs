use rusqlite::Connection;
use tauri::AppHandle;

use super::database::{now, with_database};
use crate::db::DatabaseError;
use crate::db::chats::{self, Chat, Message, Role};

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
pub async fn rename_chat(
    app: AppHandle,
    chat_id: i64,
    title: String,
) -> Result<Chat, DatabaseError> {
    with_database(app, move |db| {
        chats::rename_chat(db, chat_id, &title, now())
    })
    .await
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
