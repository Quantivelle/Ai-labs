//! The local SQLite database. Only this module opens it.

pub mod chats;
pub mod notes;

use std::fs::DirBuilder;
use std::io;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, PoisonError};

use rusqlite::{Connection, TransactionBehavior};
use serde::Serialize;

/// Android leaves `no_backup` out of cloud backups, so chats stay on the device.
#[cfg(target_os = "android")]
pub const DATABASE_FILE: &str = "no_backup/ai-labs.db";
#[cfg(not(target_os = "android"))]
pub const DATABASE_FILE: &str = "database/ai-labs.db";

/// Never edit a migration that has shipped. Add a new one at the end.
const MIGRATIONS: &[&str] = &[
    include_str!("../../migrations/0001_create_chats.sql"),
    include_str!("../../migrations/0002_create_notes.sql"),
    include_str!("../../migrations/0003_create_model_cache.sql"),
    include_str!("../../migrations/0004_create_document_attachments.sql"),
];

/// Sent to the UI as a code such as `not_found`. The UI owns the wording.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum DatabaseError {
    InvalidInput,
    NotFound,
    /// The file was written by a newer version of the app.
    NewerVersion,
    Unavailable,
}

impl From<rusqlite::Error> for DatabaseError {
    fn from(error: rusqlite::Error) -> Self {
        // SQL uses bound parameters, so errors do not contain chat text.
        log::error!("Database error: {error}");
        Self::Unavailable
    }
}

impl From<io::Error> for DatabaseError {
    fn from(error: io::Error) -> Self {
        log::error!("Could not create the database folder: {}", error.kind());
        Self::Unavailable
    }
}

/// The shared connection. It opens on first use and retries after a failure, so
/// a database problem never stops the rest of the app.
pub struct Database {
    path: PathBuf,
    connection: Mutex<Option<Connection>>,
}

impl Database {
    pub fn new(path: PathBuf) -> Self {
        Self {
            path,
            connection: Mutex::new(None),
        }
    }

    /// Runs `work` with the connection. This blocks, so call it off the UI thread.
    pub fn run<T>(
        &self,
        work: impl FnOnce(&mut Connection) -> Result<T, DatabaseError>,
    ) -> Result<T, DatabaseError> {
        let mut slot = self
            .connection
            .lock()
            .unwrap_or_else(PoisonError::into_inner);
        if slot.is_none() {
            *slot = Some(open(&self.path)?);
        }
        work(slot.as_mut().ok_or(DatabaseError::Unavailable)?)
    }
}

fn open(path: &Path) -> Result<Connection, DatabaseError> {
    if let Some(folder) = path.parent() {
        create_private_folder(folder)?;
    }

    let mut connection = Connection::open(path)?;
    // Cascading deletes need foreign keys, which SQLite sets per connection.
    // Secure delete overwrites removed chats instead of leaving them in the file.
    connection.execute_batch("PRAGMA foreign_keys = ON; PRAGMA secure_delete = ON;")?;
    migrate(&mut connection, MIGRATIONS)?;
    Ok(connection)
}

/// Creates a folder that other users of the same computer cannot open.
fn create_private_folder(folder: &Path) -> io::Result<()> {
    let mut builder = DirBuilder::new();
    builder.recursive(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::DirBuilderExt;
        builder.mode(0o700);
    }
    builder.create(folder)
}

/// Applies missing migrations. If one fails, none of them are kept.
fn migrate(connection: &mut Connection, migrations: &[&str]) -> Result<(), DatabaseError> {
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    let version: i64 = transaction.pragma_query_value(None, "user_version", |row| row.get(0))?;
    let applied = usize::try_from(version).map_err(|_| DatabaseError::Unavailable)?;
    if applied > migrations.len() {
        return Err(DatabaseError::NewerVersion);
    }

    for migration in &migrations[applied..] {
        transaction.execute_batch(migration)?;
    }
    transaction.pragma_update(None, "user_version", migrations.len() as i64)?;
    transaction.commit()?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_support::TempFolder;

    fn version(connection: &Connection) -> i64 {
        connection
            .pragma_query_value(None, "user_version", |row| row.get(0))
            .unwrap()
    }

    #[test]
    fn errors_use_stable_codes() {
        let codes = [
            (DatabaseError::InvalidInput, "invalid_input"),
            (DatabaseError::NotFound, "not_found"),
            (DatabaseError::NewerVersion, "newer_version"),
            (DatabaseError::Unavailable, "unavailable"),
        ];
        for (error, code) in codes {
            assert_eq!(serde_json::to_value(error).unwrap(), code);
        }
    }

    #[test]
    fn applies_only_missing_migrations() {
        let mut connection = Connection::open_in_memory().unwrap();
        let first = "CREATE TABLE a (id INTEGER);";
        let second = "CREATE TABLE b (id INTEGER);";

        migrate(&mut connection, &[first]).unwrap();
        // Running `first` again would fail, because table `a` exists.
        migrate(&mut connection, &[first, second]).unwrap();
        migrate(&mut connection, &[first, second]).unwrap();
        assert_eq!(version(&connection), 2);
    }

    #[test]
    fn a_failed_migration_changes_nothing() {
        let mut connection = Connection::open_in_memory().unwrap();
        let migrations = ["CREATE TABLE a (id INTEGER);", "BROKEN"];
        let result = migrate(&mut connection, &migrations);
        assert_eq!(result, Err(DatabaseError::Unavailable));
        assert_eq!(version(&connection), 0);

        let sql = "SELECT count(*) FROM sqlite_schema";
        let tables: i64 = connection.query_row(sql, [], |row| row.get(0)).unwrap();
        assert_eq!(tables, 0);
    }

    #[test]
    fn refuses_a_database_from_a_newer_app() {
        let mut connection = Connection::open_in_memory().unwrap();
        connection.pragma_update(None, "user_version", 99).unwrap();
        let result = migrate(&mut connection, MIGRATIONS);
        assert_eq!(result, Err(DatabaseError::NewerVersion));
        assert_eq!(version(&connection), 99);
    }

    #[test]
    fn opening_can_be_retried_after_a_failure() {
        let folder = TempFolder::new("retry");
        // A file where the folder should be makes the first attempt fail.
        let blocker = folder.file("database", b"");
        let database = Database::new(folder.0.join("database/test.db"));
        assert_eq!(database.run(|_| Ok(())), Err(DatabaseError::Unavailable));

        std::fs::remove_file(blocker).unwrap();
        assert_eq!(database.run(|_| Ok(())), Ok(()));
    }

    #[cfg(unix)]
    #[test]
    fn the_folder_is_private() {
        use std::os::unix::fs::PermissionsExt;

        let folder = TempFolder::new("private");
        let database = Database::new(folder.0.join("database/test.db"));
        database.run(|_| Ok(())).unwrap();
        let metadata = std::fs::metadata(folder.0.join("database")).unwrap();
        assert_eq!(metadata.permissions().mode() & 0o777, 0o700);
    }
}
