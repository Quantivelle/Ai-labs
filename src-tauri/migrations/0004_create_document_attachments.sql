CREATE TABLE document_attachments (
    chat_id INTEGER PRIMARY KEY REFERENCES chats(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    text TEXT NOT NULL,
    shared_text TEXT,
    created_at INTEGER NOT NULL
);
