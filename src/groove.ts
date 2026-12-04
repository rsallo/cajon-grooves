/** A groove as the grid page sends it, and its validation. */

export const KITS = ["cajon", "drum-machine"] as const;
export type Kit = (typeof KITS)[number];
export const ROWS = ["slap", "ghost", "bass"] as const;
export type Pattern = Record<(typeof ROWS)[number], string>;

export const MAX_NAME = 80;
/** Tempo range. Out-of-range values are pulled to the nearest limit, both when saving and when reading back. */
export const BPM_MIN = 40;
export const BPM_MAX = 300;
export const BPM_FALLBACK = 100;
/** Also used on stored values, which the database no longer checks: anything that isn't a number becomes BPM_FALLBACK. */
export const clampBpm = (bpm: unknown) => {
  const n = Number(bpm);
  return Number.isFinite(n) ? Math.min(BPM_MAX, Math.max(BPM_MIN, Math.round(n))) : BPM_FALLBACK;
};
export const MAX_DESCRIPTION = 500;

export type GrooveInput = {
  name: string;
  description: string;
  meter: string;
  bpm: number;
  swing: number;
  kit: Kit;
  pattern: Pattern;
};

const isInt = (v: unknown, lo: number, hi: number): v is number => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;

/** Returns the cleaned groove, or an error message for the person. `steps` maps each bar id to its steps per bar. */
export function parseGroove(body: unknown, steps: Map<string, number>): GrooveInput | string {
  if (!body || typeof body !== "object") return "Send the groove as JSON.";
  const b = body as Record<string, unknown>;
  const name = typeof b.name === "string" ? b.name.trim().replace(/\s+/g, " ") : "";
  if (!name) return "Give the groove a name.";
  if (name.length > MAX_NAME) return `Keep the name under ${MAX_NAME} characters.`;
  const description = typeof b.description === "string" ? b.description.trim() : "";
  if (description.length > MAX_DESCRIPTION) return `Keep the description under ${MAX_DESCRIPTION} characters.`;
  const meter = typeof b.meter === "string" ? b.meter : "";
  const n = steps.get(meter);
  if (!n) return "Unknown bar length.";
  if (typeof b.bpm !== "number" || !Number.isFinite(b.bpm)) return "Tempo must be a number.";
  if (!isInt(b.swing, 0, 100)) return "Swing must be a whole number from 0 to 100.";
  if (typeof b.kit !== "string" || !KITS.includes(b.kit as Kit)) return "Unknown sound set.";
  const p = b.pattern as Record<string, unknown> | undefined;
  if (!p || typeof p !== "object") return "The groove has no pattern.";
  const pattern = {} as Pattern;
  for (const row of ROWS) {
    const s = p[row];
    if (typeof s !== "string" || s.length !== n || !/^[.xX]*$/.test(s)) {
      return `The ${row} row must be ${n} steps of ".", "x" or "X".`;
    }
    pattern[row] = s;
  }
  if (ROWS.every((r) => !/[xX]/.test(pattern[r]))) return "The groove is empty. Add some hits first.";
  return { name, description, meter, bpm: clampBpm(b.bpm), swing: b.swing as number, kit: b.kit as Kit, pattern };
}

/** Everything except the name and description: two grooves with the same fingerprint sound the same. */
export async function fingerprint(g: GrooveInput): Promise<string> {
  const canonical = [g.meter, g.bpm, g.swing, g.kit, ...ROWS.map((r) => g.pattern[r])].join("|");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
