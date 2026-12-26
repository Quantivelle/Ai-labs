-- Times are milliseconds since 1970-01-01 UTC.

CREATE TABLE model_cache (
    id INTEGER PRIMARY KEY,
    models_json TEXT NOT NULL,
    fetched_at INTEGER NOT NULL,
    CHECK (id = 1)
) STRICT;
