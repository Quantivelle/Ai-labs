use rusqlite::types::{FromSql, FromSqlError, FromSqlResult, ValueRef};
use rusqlite::{Connection, OptionalExtension, Row, params};
use serde::{Deserialize, Serialize};

use super::DatabaseError;
use crate::documents::MAX_FILE_BYTES;

/// Rows returned at a time, so long histories stay fast on low-end devices.
const PAGE_SIZE: u32 = 50;
const MAX_TITLE_CHARS: usize = 200;
pub(crate) const MAX_CONTENT_BYTES: usize = 1024 * 1024;

const INSERT_CHAT: &str = "
    INSERT INTO chats (title, created_at, updated_at) VALUES (?1, ?2, ?2)";
const LIST_CHATS: &str = "
    SELECT id, title, created_at, updated_at FROM chats
    ORDER BY updated_at DESC, id DESC LIMIT ?1 OFFSET ?2";
const DELETE_CHAT: &str = "DELETE FROM chats WHERE id = ?1";
const RENAME_CHAT: &str = "
    UPDATE chats SET title = ?1, updated_at = max(updated_at, ?2) WHERE id = ?3";
const READ_CHAT: &str = "
    SELECT id, title, created_at, updated_at FROM chats WHERE id = ?1";
// `max` keeps the order sensible if the device clock moves backwards.
const TOUCH_CHAT: &str = "
    UPDATE chats SET updated_at = max(updated_at, ?2) WHERE id = ?1";
const INSERT_MESSAGE: &str = "
    INSERT INTO messages (chat_id, role, content, created_at)
    VALUES (?1, ?2, ?3, ?4)";
const LIST_MESSAGES: &str = "
    SELECT id, chat_id, role, content, created_at FROM messages
    WHERE chat_id = ?1 AND (?2 IS NULL OR id < ?2)
    ORDER BY id DESC LIMIT ?3";

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Chat {
    pub id: i64,
    pub title: String,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Role {
    User,
    Assistant,
    /// Only ever built in memory for a request; never stored as a message.
    System,
}

impl Role {
    pub(crate) fn as_str(self) -> &'static str {
        match self {
            Self::User => "user",
            Self::Assistant => "assistant",
            Self::System => "system",
        }
    }
}

impl FromSql for Role {
    fn column_result(value: ValueRef<'_>) -> FromSqlResult<Self> {
        match value.as_str()? {
            "user" => Ok(Self::User),
            "assistant" => Ok(Self::Assistant),
            "system" => Ok(Self::System),
            _ => Err(FromSqlError::InvalidType),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Message {
    pub id: i64,
    pub chat_id: i64,
    pub role: Role,
    pub content: String,
    pub created_at: i64,
}

fn clean_title(title: &str) -> Result<&str, DatabaseError> {
    let title = title.trim();
    if title.is_empty() || title.chars().count() > MAX_TITLE_CHARS {
        return Err(DatabaseError::InvalidInput);
    }
    Ok(title)
}

pub fn create_chat(connection: &Connection, title: &str, now: i64) -> Result<Chat, DatabaseError> {
    let title = clean_title(title)?;

    connection.execute(INSERT_CHAT, params![title, now])?;
    Ok(Chat {
        id: connection.last_insert_rowid(),
        title: title.to_owned(),
        created_at: now,
        updated_at: now,
    })
}

/// Returns one page of chats, most recently used first.
pub fn list_chats(connection: &Connection, offset: u32) -> Result<Vec<Chat>, DatabaseError> {
    let mut statement = connection.prepare(LIST_CHATS)?;
    let rows = statement.query_map(params![PAGE_SIZE, offset], |row| {
        Ok(Chat {
            id: row.get(0)?,
            title: row.get(1)?,
            created_at: row.get(2)?,
            updated_at: row.get(3)?,
        })
    })?;
    Ok(rows.collect::<Result<_, _>>()?)
}

/// Deletes a chat. The database deletes its messages with it.
pub fn delete_chat(connection: &Connection, chat_id: i64) -> Result<(), DatabaseError> {
    match connection.execute(DELETE_CHAT, params![chat_id])? {
        0 => Err(DatabaseError::NotFound),
        _ => Ok(()),
    }
}

/// Renames a chat and marks it freshly used, like any activity.
pub fn rename_chat(
    connection: &Connection,
    chat_id: i64,
    title: &str,
    now: i64,
) -> Result<Chat, DatabaseError> {
    let title = clean_title(title)?;
    if connection.execute(RENAME_CHAT, params![title, now, chat_id])? == 0 {
        return Err(DatabaseError::NotFound);
    }
    read_chat(connection, chat_id)
}

fn read_chat(connection: &Connection, chat_id: i64) -> Result<Chat, DatabaseError> {
    connection
        .query_row(READ_CHAT, params![chat_id], |row| {
            Ok(Chat {
                id: row.get(0)?,
                title: row.get(1)?,
                created_at: row.get(2)?,
                updated_at: row.get(3)?,
            })
        })
        .optional()?
        .ok_or(DatabaseError::NotFound)
}

/// A document attached to a chat for asking the AI about it. The text
/// stays on this device; only the consented `shared_text` prefix is ever
/// sent, and only as request context, never as a saved message.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Attachment {
    pub name: String,
    pub text: String,
    pub shared_text: Option<String>,
}

const INSERT_ATTACHMENT: &str = "
    INSERT INTO document_attachments (chat_id, name, text, created_at)
    VALUES (?1, ?2, ?3, ?4)";
const READ_ATTACHMENT: &str = "
    SELECT name, text, shared_text FROM document_attachments WHERE chat_id = ?1";
const SHARE_ATTACHMENT: &str = "
    UPDATE document_attachments SET shared_text = ?1 WHERE chat_id = ?2";
const DELETE_ATTACHMENT: &str = "DELETE FROM document_attachments WHERE chat_id = ?1";
const MAX_ATTACHMENT_NAME_CHARS: usize = 512;

/// Creates a chat titled with the document's name, with the document
/// attached to it: both or neither.
pub fn create_chat_with_document(
    connection: &mut Connection,
    name: &str,
    text: &str,
    now: i64,
) -> Result<Chat, DatabaseError> {
    let name = name.trim();
    if name.is_empty() || name.chars().count() > MAX_ATTACHMENT_NAME_CHARS {
        return Err(DatabaseError::InvalidInput);
    }
    if text.trim().is_empty() || text.len() as u64 > MAX_FILE_BYTES {
        return Err(DatabaseError::InvalidInput);
    }
    let short: String = name.chars().take(MAX_TITLE_CHARS).collect();
    let title = clean_title(&short)?;

    let transaction = connection.transaction()?;
    transaction.execute(INSERT_CHAT, params![title, now])?;
    let chat_id = transaction.last_insert_rowid();
    let values = params![chat_id, name, text, now];
    transaction.execute(INSERT_ATTACHMENT, values)?;
    transaction.commit()?;

    Ok(Chat {
        id: chat_id,
        title: title.to_owned(),
        created_at: now,
        updated_at: now,
    })
}

/// The document attached to a chat, if there is one.
pub fn get_attachment(
    connection: &Connection,
    chat_id: i64,
) -> Result<Option<Attachment>, DatabaseError> {
    Ok(connection
        .query_row(READ_ATTACHMENT, params![chat_id], |row| {
            Ok(Attachment {
                name: row.get(0)?,
                text: row.get(1)?,
                shared_text: row.get(2)?,
            })
        })
        .optional()?)
}

/// Records the exact document prefix the user consented to share. It must
/// be a prefix of the attached text: consent covers no more than this.
pub fn share_attachment(
    connection: &Connection,
    chat_id: i64,
    shared_text: &str,
) -> Result<(), DatabaseError> {
    let attachment = get_attachment(connection, chat_id)?.ok_or(DatabaseError::NotFound)?;
    if shared_text.trim().is_empty()
        || shared_text.len() as u64 > MAX_FILE_BYTES
        || !attachment.text.starts_with(shared_text)
    {
        return Err(DatabaseError::InvalidInput);
    }
    if connection.execute(SHARE_ATTACHMENT, params![shared_text, chat_id])? == 0 {
        return Err(DatabaseError::NotFound);
    }
    Ok(())
}

/// Detaches the document from a chat. Text already sent stays sent;
/// future messages simply no longer include it.
pub fn remove_attachment(connection: &Connection, chat_id: i64) -> Result<(), DatabaseError> {
    connection.execute(DELETE_ATTACHMENT, params![chat_id])?;
    Ok(())
}

pub fn add_message(
    connection: &mut Connection,
    chat_id: i64,
    role: Role,
    content: String,
    now: i64,
) -> Result<Message, DatabaseError> {
    if content.trim().is_empty() || content.len() > MAX_CONTENT_BYTES {
        return Err(DatabaseError::InvalidInput);
    }

    let transaction = connection.transaction()?;
    if transaction.execute(TOUCH_CHAT, params![chat_id, now])? == 0 {
        return Err(DatabaseError::NotFound);
    }
    let values = params![chat_id, role.as_str(), content, now];
    transaction.execute(INSERT_MESSAGE, values)?;
    let id = transaction.last_insert_rowid();
    transaction.commit()?;

    Ok(Message {
        id,
        chat_id,
        role,
        content,
        created_at: now,
    })
}

/// Returns up to one page of messages, oldest first.
///
/// Without `before_id` this is the end of the chat. Pass the id of the first
/// message already shown to get the page before it.
pub fn list_messages(
    connection: &Connection,
    chat_id: i64,
    before_id: Option<i64>,
) -> Result<Vec<Message>, DatabaseError> {
    let mut statement = connection.prepare(LIST_MESSAGES)?;
    let rows = statement.query_map(params![chat_id, before_id, PAGE_SIZE], read_message)?;
    let mut messages = rows.collect::<Result<Vec<_>, _>>()?;
    messages.reverse();
    Ok(messages)
}

/// Returns the most recent `limit` messages, oldest first. Sending
/// picks its context window from these; the full history stays saved.
pub fn list_recent_messages(
    connection: &Connection,
    chat_id: i64,
    limit: u32,
) -> Result<Vec<Message>, DatabaseError> {
    let mut statement = connection.prepare(
        "SELECT id, chat_id, role, content, created_at FROM messages
         WHERE chat_id = ?1 ORDER BY id DESC LIMIT ?2",
    )?;
    let rows = statement.query_map(params![chat_id, limit], read_message)?;
    let mut messages = rows.collect::<Result<Vec<_>, _>>()?;
    messages.reverse();
    Ok(messages)
}

fn read_message(row: &Row<'_>) -> rusqlite::Result<Message> {
    Ok(Message {
        id: row.get(0)?,
        chat_id: row.get(1)?,
        role: row.get(2)?,
        content: row.get(3)?,
        created_at: row.get(4)?,
    })
}

#[cfg(test)]
#[path = "chats_tests.rs"]
mod tests;
