use rusqlite::{Connection, OptionalExtension, params};
use serde::Serialize;

use super::DatabaseError;

/// Rows returned at a time, so long lists stay fast on low-end devices.
const PAGE_SIZE: u32 = 50;
const EXCERPT_CHARS: u32 = 120;
const MAX_TITLE_CHARS: usize = 200;
const MAX_BODY_BYTES: usize = 1024 * 1024;
const MAX_QUERY_CHARS: usize = 200;

const INSERT_NOTE: &str = "
    INSERT INTO notes (title, body, created_at, updated_at)
    VALUES (?1, ?2, ?3, ?3)";
// `max` keeps the order sensible if the device clock moves backwards.
const UPDATE_NOTE: &str = "
    UPDATE notes SET title = ?2, body = ?3, updated_at = max(updated_at, ?4)
    WHERE id = ?1";
const GET_NOTE: &str = "
    SELECT id, title, body, created_at, updated_at FROM notes WHERE id = ?1";
const DELETE_NOTE: &str = "DELETE FROM notes WHERE id = ?1";
const LIST_NOTES: &str = r"
    SELECT id, title, substr(body, 1, ?2), updated_at FROM notes
    WHERE title LIKE ?1 ESCAPE '\' OR body LIKE ?1 ESCAPE '\'
    ORDER BY updated_at DESC, id DESC LIMIT ?3 OFFSET ?4";

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Note {
    pub id: i64,
    pub title: String,
    pub body: String,
    pub created_at: i64,
    pub updated_at: i64,
}

/// A note in a list. It has only the start of the text, to save memory.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NoteSummary {
    pub id: i64,
    pub title: String,
    pub excerpt: String,
    pub updated_at: i64,
}

pub fn create_note(
    connection: &Connection,
    title: &str,
    body: &str,
    now: i64,
) -> Result<Note, DatabaseError> {
    let title = validate(title, body)?;
    connection.execute(INSERT_NOTE, params![title, body, now])?;
    get_note(connection, connection.last_insert_rowid())
}

/// Replaces the title and text, and refreshes `updated_at`.
pub fn update_note(
    connection: &Connection,
    note_id: i64,
    title: &str,
    body: &str,
    now: i64,
) -> Result<Note, DatabaseError> {
    let title = validate(title, body)?;
    connection.execute(UPDATE_NOTE, params![note_id, title, body, now])?;
    // Reports `NotFound` when there was nothing to update.
    get_note(connection, note_id)
}

pub fn get_note(connection: &Connection, note_id: i64) -> Result<Note, DatabaseError> {
    connection
        .query_row(GET_NOTE, params![note_id], |row| {
            Ok(Note {
                id: row.get(0)?,
                title: row.get(1)?,
                body: row.get(2)?,
                created_at: row.get(3)?,
                updated_at: row.get(4)?,
            })
        })
        .optional()?
        .ok_or(DatabaseError::NotFound)
}

pub fn delete_note(connection: &Connection, note_id: i64) -> Result<(), DatabaseError> {
    match connection.execute(DELETE_NOTE, params![note_id])? {
        0 => Err(DatabaseError::NotFound),
        _ => Ok(()),
    }
}

/// Returns one page of notes that contain `query`, most recently edited first.
/// An empty query matches every note.
pub fn list_notes(
    connection: &Connection,
    query: &str,
    offset: u32,
) -> Result<Vec<NoteSummary>, DatabaseError> {
    let query = query.trim();
    if query.chars().count() > MAX_QUERY_CHARS {
        return Err(DatabaseError::InvalidInput);
    }

    let mut statement = connection.prepare(LIST_NOTES)?;
    let values = params![like_pattern(query), EXCERPT_CHARS, PAGE_SIZE, offset];
    let rows = statement.query_map(values, |row| {
        Ok(NoteSummary {
            id: row.get(0)?,
            title: row.get(1)?,
            excerpt: row.get(2)?,
            updated_at: row.get(3)?,
        })
    })?;
    Ok(rows.collect::<Result<_, _>>()?)
}

/// Checks a note and returns its trimmed title. The text is kept as typed.
fn validate<'a>(title: &'a str, body: &str) -> Result<&'a str, DatabaseError> {
    let title = title.trim();
    let is_empty = title.is_empty() && body.trim().is_empty();
    let is_too_long = title.chars().count() > MAX_TITLE_CHARS || body.len() > MAX_BODY_BYTES;
    if is_empty || is_too_long {
        return Err(DatabaseError::InvalidInput);
    }
    Ok(title)
}

/// Builds a "contains" pattern in which `%` and `_` have no special meaning.
fn like_pattern(query: &str) -> String {
    let escaped = query
        .replace('\\', r"\\")
        .replace('%', r"\%")
        .replace('_', r"\_");
    format!("%{escaped}%")
}

#[cfg(test)]
#[path = "notes_tests.rs"]
mod tests;
