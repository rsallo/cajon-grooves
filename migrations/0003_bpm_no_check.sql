-- Tempo limits move out of the database: the server pulls any tempo into its range (40-300 bpm)
-- when saving and when reading, so changing the range needs no migration. SQLite can't drop a
-- CHECK in place, so rebuild the table without it, keeping every row and index.
CREATE TABLE grooves_new (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  name TEXT NOT NULL,
  -- Optional short note, e.g. where the groove came from (a YouTube link). Not part of the fingerprint.
  description TEXT NOT NULL DEFAULT '',
  meter TEXT NOT NULL REFERENCES meters(id),
  bpm INTEGER NOT NULL,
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
