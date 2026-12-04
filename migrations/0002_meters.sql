-- Bar lengths ("meters") become data, so a new bar is a new row: no code change, and apps that
-- load the list from /api/meters (web or a future native app) pick it up without a new release.
-- A bar is described generically so any client can draw it:
--   groups:   how steps group into beats, e.g. [4,4,4,4], or [3,3,2,2,2] for an uneven bar.
--             Sum = steps per bar. Each group start is a beat (bold heading, metronome click).
--   step_div: steps per tempo beat (bpm counts these beats). Swing applies when it is even.
--   accents:  step indexes (not count labels) shown as accented counts, e.g. bulería [0,6,12,16,20] = counts 12, 3, 6, 8, 10.
--   labels:   one heading per step.
CREATE TABLE meters (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  short_name TEXT NOT NULL,
  groups TEXT NOT NULL,
  step_div INTEGER NOT NULL CHECK (step_div > 0),
  accents TEXT NOT NULL DEFAULT '[]',
  labels TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0
);

INSERT INTO meters (id, name, short_name, groups, step_div, accents, labels, sort_order) VALUES
  ('44', '4/4, sixteenths', '4/4', '[4,4,4,4]', 4, '[]', '["1","e","&","a","2","e","&","a","3","e","&","a","4","e","&","a"]', 1),
  ('48', '4/4, eighths', '4/4 eighths', '[2,2,2,2]', 2, '[]', '["1","&","2","&","3","&","4","&"]', 2),
  ('128', '12/8, four beats', '12/8', '[3,3,3,3]', 3, '[]', '["1","·","·","2","·","·","3","·","·","4","·","·"]', 3),
  ('bul', '12-count compás, eighths', '12-count compás', '[2,2,2,2,2,2,2,2,2,2,2,2]', 2, '[0,6,12,16,20]', '["12","&","1","&","2","&","3","&","4","&","5","&","6","&","7","&","8","&","9","&","10","&","11","&"]', 4);

-- grooves.meter now points at meters.id instead of a fixed CHECK list. SQLite can't change
-- constraints in place, so rebuild the table, keeping every row and index.
CREATE TABLE grooves_new (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  name TEXT NOT NULL,
  -- Optional short note, e.g. where the groove came from (a YouTube link). Not part of the fingerprint.
  description TEXT NOT NULL DEFAULT '',
  meter TEXT NOT NULL REFERENCES meters(id),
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
