-- Times are milliseconds since 1970-01-01 UTC.

CREATE TABLE notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    CHECK (title <> '' OR body <> '')
) STRICT;

CREATE INDEX notes_by_update ON notes (updated_at DESC, id DESC);
