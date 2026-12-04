import type { User } from "./env";
import { clampBpm, fingerprint, type GrooveInput, type Pattern } from "./groove";

/** A bar length, described generically so any client can draw it (see migrations/0002_meters.sql). */
export type Meter = {
  id: string;
  name: string;
  short_name: string;
  groups: number[];
  step_div: number;
  accents: number[];
  labels: string[];
};

type MeterRow = Omit<Meter, "groups" | "accents" | "labels"> & { groups: string; accents: string; labels: string };

export async function listMeters(db: D1Database): Promise<Meter[]> {
  const { results } = await db
    .prepare("SELECT id, name, short_name, groups, step_div, accents, labels FROM meters ORDER BY sort_order, id")
    .all<MeterRow>();
  return results.flatMap((r) => {
    const m = parseMeter(r);
    if (!m) console.warn(`Skipping invalid meters row "${r.id}"`);
    return m ? [m] : [];
  });
}

const json = (s: string): unknown => {
  try {
    return JSON.parse(s);
  } catch {
    return undefined;
  }
};
const isCount = (n: unknown) => Number.isInteger(n) && (n as number) > 0;

/** A hand-written row with bad JSON or inconsistent fields is skipped instead of breaking every request. */
function parseMeter(r: MeterRow): Meter | null {
  const groups = json(r.groups),
    accents = json(r.accents),
    labels = json(r.labels);
  if (!Array.isArray(groups) || !groups.length || !groups.every(isCount) || !isCount(r.step_div)) return null;
  const steps = groups.reduce((a: number, b: number) => a + b, 0);
  if (!Array.isArray(labels) || labels.length !== steps || !labels.every((l) => typeof l === "string")) return null;
  if (!Array.isArray(accents) || !accents.every((a) => Number.isInteger(a) && a >= 0 && a < steps)) return null;
  return { ...r, groups, accents, labels };
}

/** Bar id -> steps per bar, for validating grooves. */
export async function meterSteps(db: D1Database): Promise<Map<string, number>> {
  return new Map((await listMeters(db)).map((m) => [m.id, m.groups.reduce((a, b) => a + b, 0)]));
}

/** Every groove query is scoped to the signed-in user's id. */

export async function upsertUser(db: D1Database, email: string, name: string | null): Promise<User> {
  return (await db
    .prepare(
      `INSERT INTO users (email, name) VALUES (?, ?)
       ON CONFLICT (email) DO UPDATE SET name = COALESCE(excluded.name, users.name)
       RETURNING id, email, name`,
    )
    .bind(email.toLowerCase(), name)
    .first<User>())!;
}

export function getUser(db: D1Database, id: number): Promise<User | null> {
  return db.prepare("SELECT id, email, name FROM users WHERE id = ?").bind(id).first<User>();
}

type Row = {
  id: number;
  name: string;
  description: string;
  meter: string;
  bpm: number;
  swing: number;
  kit: string;
  pattern: string;
  created_at: string;
  updated_at: string;
};

export type Groove = Omit<Row, "pattern"> & { pattern: Pattern };

const COLS = "id, name, description, meter, bpm, swing, kit, pattern, created_at, updated_at";
/** The database has no tempo limit, so a stored value outside the range is pulled back into it here too. */
const toGroove = (r: Row): Groove => ({ ...r, bpm: clampBpm(r.bpm), pattern: JSON.parse(r.pattern) as Pattern });

export async function listGrooves(db: D1Database, userId: number): Promise<Groove[]> {
  const { results } = await db
    .prepare(`SELECT ${COLS} FROM grooves WHERE user_id = ? ORDER BY name COLLATE NOCASE`)
    .bind(userId)
    .all<Row>();
  return results.map(toGroove);
}

export async function getGroove(db: D1Database, userId: number, id: number): Promise<Groove | null> {
  const r = await db.prepare(`SELECT ${COLS} FROM grooves WHERE user_id = ? AND id = ?`).bind(userId, id).first<Row>();
  return r ? toGroove(r) : null;
}

/** Why a save can't go ahead: the same groove under another name, or another groove with this name. */
export type Conflict = { error: "duplicate" | "name_taken"; existing: { id: number; name: string } };

export async function findConflict(
  db: D1Database,
  userId: number,
  g: GrooveInput,
  exceptId: number | null,
): Promise<Conflict | null> {
  const fp = await fingerprint(g);
  const same = await db
    .prepare("SELECT id, name FROM grooves WHERE user_id = ? AND fingerprint = ? AND id IS NOT ?")
    .bind(userId, fp, exceptId)
    .first<{ id: number; name: string }>();
  if (same) return { error: "duplicate", existing: same };
  const named = await findByName(db, userId, g.name, exceptId);
  if (named) return { error: "name_taken", existing: named };
  return null;
}

export function findByName(db: D1Database, userId: number, name: string, exceptId: number | null) {
  return db
    .prepare("SELECT id, name FROM grooves WHERE user_id = ? AND name = ? COLLATE NOCASE AND id IS NOT ?")
    .bind(userId, name, exceptId)
    .first<{ id: number; name: string }>();
}

const isUniqueError = (e: unknown) => e instanceof Error && /UNIQUE constraint failed/i.test(e.message);

/** Inserts the groove, or returns the conflict that stops it (also when two saves race). */
export async function createGroove(db: D1Database, userId: number, g: GrooveInput): Promise<Groove | Conflict> {
  const conflict = await findConflict(db, userId, g, null);
  if (conflict) return conflict;
  try {
    const r = await db
      .prepare(
        `INSERT INTO grooves (user_id, name, description, meter, bpm, swing, kit, pattern, fingerprint)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING ${COLS}`,
      )
      .bind(userId, g.name, g.description, g.meter, g.bpm, g.swing, g.kit, JSON.stringify(g.pattern), await fingerprint(g))
      .first<Row>();
    return toGroove(r!);
  } catch (e) {
    if (isUniqueError(e)) return (await findConflict(db, userId, g, null)) ?? Promise.reject(e);
    throw e;
  }
}

/** Replaces a groove's content. Returns null if it isn't this user's. */
export async function updateGroove(
  db: D1Database,
  userId: number,
  id: number,
  g: GrooveInput,
): Promise<Groove | Conflict | null> {
  if (!(await getGroove(db, userId, id))) return null;
  const conflict = await findConflict(db, userId, g, id);
  if (conflict) return conflict;
  try {
    const r = await db
      .prepare(
        `UPDATE grooves SET name = ?, description = ?, meter = ?, bpm = ?, swing = ?, kit = ?, pattern = ?, fingerprint = ?,
         updated_at = strftime('%Y-%m-%d %H:%M:%f', 'now') WHERE user_id = ? AND id = ? RETURNING ${COLS}`,
      )
      .bind(g.name, g.description, g.meter, g.bpm, g.swing, g.kit, JSON.stringify(g.pattern), await fingerprint(g), userId, id)
      .first<Row>();
    return r ? toGroove(r) : null;
  } catch (e) {
    if (isUniqueError(e)) return (await findConflict(db, userId, g, id)) ?? Promise.reject(e);
    throw e;
  }
}

/** Renames only (used for "rename X to the new name"). */
export async function renameGroove(
  db: D1Database,
  userId: number,
  id: number,
  name: string,
): Promise<Groove | Conflict | null> {
  if (!(await getGroove(db, userId, id))) return null;
  const named = await findByName(db, userId, name, id);
  if (named) return { error: "name_taken", existing: named };
  try {
    const r = await db
      .prepare(
        `UPDATE grooves SET name = ?, updated_at = strftime('%Y-%m-%d %H:%M:%f', 'now')
         WHERE user_id = ? AND id = ? RETURNING ${COLS}`,
      )
      .bind(name, userId, id)
      .first<Row>();
    return r ? toGroove(r) : null;
  } catch (e) {
    if (isUniqueError(e)) {
      const n = await findByName(db, userId, name, id);
      if (n) return { error: "name_taken", existing: n };
    }
    throw e;
  }
}

export async function deleteGroove(db: D1Database, userId: number, id: number): Promise<boolean> {
  const res = await db.prepare("DELETE FROM grooves WHERE user_id = ? AND id = ?").bind(userId, id).run();
  return res.meta.changes > 0;
}
