-- Allow the 4/4 eighths bar ('48', 8 steps). SQLite can't change a CHECK constraint in place, so rebuild the table.
-- The bar-length check moves out of the database: the API validates it (src/groove.ts METERS),
-- so adding another bar length later is a code change only, with no migration.
CREATE TABLE grooves_new (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  name TEXT NOT NULL,
  -- Optional short note, e.g. where the groove came from (a YouTube link). Not part of the fingerprint.
  description TEXT NOT NULL DEFAULT '',
  -- Bar length id, validated by the API (src/groove.ts METERS): '44', '48', '128', 'bul', ...
  meter TEXT NOT NULL,
  bpm INTEGER NOT NULL CHECK (bpm BETWEEN 50 AND 260),
  swing INTEGER NOT NULL CHECK (swing BETWEEN 0 AND 100),
  kit TEXT NOT NULL CHECK (kit IN ('cajon', 'drum-machine')),
  -- JSON {"slap": "....X...", "ghost": "..x.", "bass": "X..."}: X accent, x hit, . rest
  pattern TEXT NOT NULL,
  -- SHA-256 of everything except the name and description, so the same groove can't be saved twice
  fingerprint TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO grooves_new (id, user_id, name, description, meter, bpm, swing, kit, pattern, fingerprint, created_at, updated_at)
  SELECT id, user_id, name, description, meter, bpm, swing, kit, pattern, fingerprint, created_at, updated_at FROM grooves;

DROP TABLE grooves;
ALTER TABLE grooves_new RENAME TO grooves;

CREATE UNIQUE INDEX grooves_user_fingerprint ON grooves (user_id, fingerprint);
CREATE UNIQUE INDEX grooves_user_name ON grooves (user_id, name COLLATE NOCASE);
