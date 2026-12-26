use super::super::Database;
use super::*;
use crate::test_support::TempFolder;

fn with_notes(name: &str, test: impl FnOnce(&Connection) -> Result<(), DatabaseError>) {
    let folder = TempFolder::new(name);
    let database = Database::new(folder.0.join("database/test.db"));
    database.run(|connection| test(connection)).unwrap();
}

fn titles(connection: &Connection, query: &str) -> Vec<String> {
    let notes = list_notes(connection, query, 0).unwrap();
    notes.into_iter().map(|note| note.title).collect()
}

#[test]
fn a_note_is_still_there_after_a_restart() {
    let folder = TempFolder::new("note-restart");
    let path = folder.0.join("database/test.db");
    let body = "  गति = दूरी / समय\n\n'); DROP TABLE notes; --\n";

    let first_run = Database::new(path.clone());
    let saved = first_run
        .run(|connection| create_note(connection, "  Physics ", body, 5))
        .unwrap();
    drop(first_run);

    let loaded = Database::new(path)
        .run(|connection| get_note(connection, saved.id))
        .unwrap();
    assert_eq!(loaded, saved);
    assert_eq!(loaded.title, "Physics");
    assert_eq!(loaded.body, body);
    assert_eq!((loaded.created_at, loaded.updated_at), (5, 5));
}

#[test]
fn an_edit_refreshes_the_time_and_moves_the_note_up() {
    with_notes("note-edit", |connection| {
        let first = create_note(connection, "First", "", 1)?;
        create_note(connection, "Second", "", 2)?;
        assert_eq!(titles(connection, ""), ["Second", "First"]);

        let edited = update_note(connection, first.id, "First, edited", "text", 3)?;
        assert_eq!((edited.created_at, edited.updated_at), (1, 3));
        assert_eq!(edited.body, "text");
        assert_eq!(titles(connection, ""), ["First, edited", "Second"]);

        // An earlier clock must not move the time back.
        let edited = update_note(connection, first.id, "First", "", 0)?;
        assert_eq!(edited.updated_at, 3);
        Ok(())
    });
}

#[test]
fn deletes_only_the_chosen_note() {
    with_notes("note-delete", |connection| {
        let doomed = create_note(connection, "Doomed", "", 1)?;
        create_note(connection, "Kept", "", 1)?;
        delete_note(connection, doomed.id)?;
        assert_eq!(titles(connection, ""), ["Kept"]);

        let missing = DatabaseError::NotFound;
        assert_eq!(delete_note(connection, doomed.id), Err(missing));
        assert_eq!(get_note(connection, doomed.id), Err(missing));
        let update = update_note(connection, doomed.id, "Back", "", 2);
        assert_eq!(update, Err(missing));
        Ok(())
    });
}

#[test]
fn searches_titles_and_text() {
    with_notes("note-search", |connection| {
        create_note(connection, "Shopping", "milk, 100% cotton", 1)?;
        create_note(connection, "भौतिकी", "file_name and C:\\temp", 2)?;

        assert_eq!(titles(connection, "SHOP"), ["Shopping"]);
        assert_eq!(titles(connection, " milk "), ["Shopping"]);
        assert_eq!(titles(connection, "भौति"), ["भौतिकी"]);
        assert_eq!(titles(connection, "0% c"), ["Shopping"]);
        assert_eq!(titles(connection, "e_n"), ["भौतिकी"]);
        assert_eq!(titles(connection, "C:\\t"), ["भौतिकी"]);
        // These would match everything if they were treated as wildcards.
        assert!(titles(connection, "%m%").is_empty());
        assert!(titles(connection, "m_lk").is_empty());
        assert!(titles(connection, "' OR 1=1 --").is_empty());
        Ok(())
    });
}

#[test]
fn rejects_empty_and_oversized_notes() {
    with_notes("note-invalid", |connection| {
        let long_title: &str = &"अ".repeat(MAX_TITLE_CHARS + 1);
        let long_body: &str = &"a".repeat(MAX_BODY_BYTES + 1);
        for (title, body) in [(" ", "\n"), (long_title, ""), ("", long_body)] {
            let result = create_note(connection, title, body, 1);
            assert_eq!(result, Err(DatabaseError::InvalidInput));
        }
        let search = list_notes(connection, long_title, 0);
        assert_eq!(search, Err(DatabaseError::InvalidInput));

        create_note(connection, "", "Text without a title", 1)?;
        create_note(connection, "", &long_body[1..], 1)?;
        Ok(())
    });
}

#[test]
fn lists_short_excerpts_in_pages() {
    with_notes("note-pages", |connection| {
        for number in 0..i64::from(PAGE_SIZE) + 2 {
            create_note(connection, "", &"ना".repeat(100), number)?;
        }
        let first = list_notes(connection, "", 0)?;
        assert_eq!(first.len(), PAGE_SIZE as usize);
        assert_eq!(first[0].excerpt.chars().count(), EXCERPT_CHARS as usize);
        assert_eq!(list_notes(connection, "", PAGE_SIZE)?.len(), 2);
        Ok(())
    });
}
