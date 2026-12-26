use super::super::Database;
use super::*;
use crate::documents::MAX_FILE_BYTES;
use crate::test_support::TempFolder;

fn open(folder: &TempFolder) -> Database {
    Database::new(folder.0.join("database/test.db"))
}

fn add(connection: &mut Connection, chat_id: i64, content: &str, now: i64) -> Message {
    add_message(connection, chat_id, Role::User, content.to_owned(), now).unwrap()
}

fn count_messages(connection: &Connection) -> i64 {
    let sql = "SELECT count(*) FROM messages";
    connection.query_row(sql, [], |row| row.get(0)).unwrap()
}

#[test]
fn a_chat_is_still_there_after_a_restart() {
    let folder = TempFolder::new("restart");
    let question = "गति क्या है? '); DROP TABLE chats; --";

    let first_run = open(&folder);
    let saved = first_run
        .run(|connection| {
            let chat = create_chat(connection, "  Physics  ", 1)?;
            let reply = "Speed = distance / time".to_owned();
            add_message(connection, chat.id, Role::User, question.to_owned(), 2)?;
            add_message(connection, chat.id, Role::Assistant, reply, 3)?;
            Ok(chat)
        })
        .unwrap();
    drop(first_run);

    let second_run = open(&folder);
    second_run
        .run(|connection| {
            let chats = list_chats(connection, 0)?;
            assert_eq!(chats.len(), 1);
            assert_eq!(chats[0].id, saved.id);
            assert_eq!(chats[0].title, "Physics");
            assert_eq!((chats[0].created_at, chats[0].updated_at), (1, 3));

            let messages = list_messages(connection, saved.id, None)?;
            assert_eq!(messages.len(), 2);
            assert_eq!(messages[0].content, question);
            assert_eq!(messages[0].role, Role::User);
            assert_eq!(messages[1].role, Role::Assistant);
            Ok(())
        })
        .unwrap();
}

#[test]
fn deleting_a_chat_deletes_only_its_messages() {
    let folder = TempFolder::new("cascade");
    let secret = "secret-text-that-must-be-erased";

    open(&folder)
        .run(|connection| {
            let doomed = create_chat(connection, "Doomed", 1)?;
            let kept = create_chat(connection, "Kept", 1)?;
            add(connection, doomed.id, secret, 2);
            add(connection, doomed.id, "two", 2);
            add(connection, kept.id, "three", 2);

            delete_chat(connection, doomed.id)?;

            assert_eq!(count_messages(connection), 1);
            assert_eq!(list_messages(connection, kept.id, None)?.len(), 1);
            assert_eq!(list_chats(connection, 0)?.len(), 1);
            let again = delete_chat(connection, doomed.id);
            assert_eq!(again, Err(DatabaseError::NotFound));

            // A new chat must not take over the id of a deleted one.
            assert!(create_chat(connection, "New", 3)?.id > kept.id);
            Ok(())
        })
        .unwrap();

    let bytes = std::fs::read(folder.0.join("database/test.db")).unwrap();
    let found = bytes
        .windows(secret.len())
        .any(|part| part == secret.as_bytes());
    assert!(!found, "deleted text is still in the file");
}

#[test]
fn rejects_invalid_input_and_missing_chats() {
    let folder = TempFolder::new("invalid");
    open(&folder)
        .run(|connection| {
            let invalid = Err(DatabaseError::InvalidInput);
            assert_eq!(create_chat(connection, "  ", 1), invalid);
            let long_title = "अ".repeat(MAX_TITLE_CHARS + 1);
            assert_eq!(create_chat(connection, &long_title, 1), invalid);
            let chat = create_chat(connection, &long_title[3..], 1)?;

            let mut try_add = |chat_id, content: String| {
                add_message(connection, chat_id, Role::User, content, 1).unwrap_err()
            };
            let too_long = "a".repeat(MAX_CONTENT_BYTES + 1);
            assert_eq!(try_add(chat.id, too_long), DatabaseError::InvalidInput);
            assert_eq!(try_add(chat.id, " ".into()), DatabaseError::InvalidInput);
            assert_eq!(try_add(999, "hi".into()), DatabaseError::NotFound);
            assert_eq!(count_messages(connection), 0);
            Ok(())
        })
        .unwrap();
}

#[test]
fn lists_recent_chats_first_and_pages_long_histories() {
    let folder = TempFolder::new("pages");
    open(&folder)
        .run(|connection| {
            let old = create_chat(connection, "Old", 1)?;
            let new = create_chat(connection, "New", 2)?;
            for number in 0..PAGE_SIZE + 5 {
                add(connection, old.id, &number.to_string(), 10);
            }
            // An earlier time must not move the chat back.
            add(connection, old.id, "clock moved back", 0);

            let ids: Vec<_> = list_chats(connection, 0)?.iter().map(|c| c.id).collect();
            assert_eq!(ids, [old.id, new.id]);
            assert_eq!(list_chats(connection, 1)?.len(), 1);

            let latest = list_messages(connection, old.id, None)?;
            assert_eq!(latest.len(), PAGE_SIZE as usize);
            assert_eq!(latest[0].content, "6");
            let earlier = list_messages(connection, old.id, Some(latest[0].id))?;
            assert_eq!(earlier.len(), 6);
            assert_eq!(earlier[0].content, "0");
            Ok(())
        })
        .unwrap();
}

#[test]
fn renaming_a_chat_only_changes_its_title_and_time() {
    let folder = TempFolder::new("rename");
    open(&folder)
        .run(|connection| {
            let first = create_chat(connection, "First", 1)?;
            let second = create_chat(connection, "Second", 2)?;
            add(connection, first.id, "hello", 3);

            let renamed = rename_chat(connection, first.id, "  Physics  ", 10)?;
            assert_eq!(renamed.id, first.id);
            assert_eq!(renamed.title, "Physics");
            assert_eq!(renamed.created_at, 1);
            assert_eq!(renamed.updated_at, 10);

            // Renaming marks the chat freshly used, above the other.
            let chats = list_chats(connection, 0)?;
            assert_eq!(chats[0].title, "Physics");
            assert_eq!(chats[1].id, second.id);
            Ok(())
        })
        .unwrap();
}

#[test]
fn bad_titles_and_missing_chats_cannot_be_renamed() {
    let folder = TempFolder::new("rename-bad");
    open(&folder)
        .run(|connection| {
            let chat = create_chat(connection, "Keep me", 1)?;
            assert_eq!(
                rename_chat(connection, chat.id, "   ", 2),
                Err(DatabaseError::InvalidInput)
            );
            let long = "x".repeat(MAX_TITLE_CHARS + 1);
            assert_eq!(
                rename_chat(connection, chat.id, &long, 2),
                Err(DatabaseError::InvalidInput)
            );
            assert_eq!(
                rename_chat(connection, 9999, "Fine name", 2),
                Err(DatabaseError::NotFound)
            );
            assert_eq!(list_chats(connection, 0)?[0].title, "Keep me");
            Ok(())
        })
        .unwrap();
}

#[test]
fn a_document_chat_keeps_its_document_through_consent_and_removal() {
    let folder = TempFolder::new("document-chat");
    let database = open(&folder);

    let chat = database
        .run(|connection| {
            let chat =
                create_chat_with_document(connection, " book.pdf ", "Chapter one text", 1)?;
            assert_eq!(chat.title, "book.pdf");

            let attachment = get_attachment(connection, chat.id)?.unwrap();
            assert_eq!(attachment.name, "book.pdf");
            assert_eq!(attachment.text, "Chapter one text");
            assert_eq!(attachment.shared_text, None);

            share_attachment(connection, chat.id, "Chapter one")?;
            let attachment = get_attachment(connection, chat.id)?.unwrap();
            assert_eq!(attachment.shared_text.as_deref(), Some("Chapter one"));
            Ok(chat)
        })
        .unwrap();
    drop(database);

    // The consent is still there after a restart, until removed.
    open(&folder)
        .run(|connection| {
            let attachment = get_attachment(connection, chat.id)?.unwrap();
            assert_eq!(attachment.shared_text.as_deref(), Some("Chapter one"));
            remove_attachment(connection, chat.id)?;
            assert_eq!(get_attachment(connection, chat.id)?, None);
            Ok(())
        })
        .unwrap();
}

#[test]
fn deleting_a_chat_deletes_its_document() {
    let folder = TempFolder::new("document-cascade");
    open(&folder)
        .run(|connection| {
            let chat = create_chat_with_document(connection, "a.pdf", "Some text", 1)?;
            delete_chat(connection, chat.id)?;
            assert_eq!(get_attachment(connection, chat.id)?, None);
            Ok(())
        })
        .unwrap();
}

#[test]
fn bad_documents_and_shares_are_rejected() {
    let folder = TempFolder::new("document-bad");
    open(&folder)
        .run(|connection| {
            for text in ["", "   "] {
                assert_eq!(
                    create_chat_with_document(connection, "a.pdf", text, 1),
                    Err(DatabaseError::InvalidInput)
                );
            }
            let huge = "x".repeat(MAX_FILE_BYTES as usize + 1);
            assert_eq!(
                create_chat_with_document(connection, "a.pdf", &huge, 1),
                Err(DatabaseError::InvalidInput)
            );
            assert_eq!(
                create_chat_with_document(connection, "  ", "text", 1),
                Err(DatabaseError::InvalidInput)
            );

            let chat = create_chat_with_document(connection, "a.pdf", "Chapter one", 1)?;
            // Consent covers a prefix of the document, nothing else.
            for shared in ["", "   ", "Chapter two", "xChapter one"] {
                assert_eq!(
                    share_attachment(connection, chat.id, shared),
                    Err(DatabaseError::InvalidInput)
                );
            }
            assert_eq!(
                share_attachment(connection, 9999, "Chapter"),
                Err(DatabaseError::NotFound)
            );
            Ok(())
        })
        .unwrap();
}
