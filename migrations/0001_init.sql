CREATE TABLE users (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE grooves (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  name TEXT NOT NULL,
  -- Optional short note, e.g. where the groove came from (a YouTube link). Not part of the fingerprint.
  description TEXT NOT NULL DEFAULT '',
  -- Bar length: '44' (4/4, 16 steps), '128' (12/8, 12 steps), 'bul' (12-count compas, 24 steps)
  meter TEXT NOT NULL CHECK (meter IN ('44', '128', 'bul')),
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

CREATE UNIQUE INDEX grooves_user_fingerprint ON grooves (user_id, fingerprint);
CREATE UNIQUE INDEX grooves_user_name ON grooves (user_id, name COLLATE NOCASE);
