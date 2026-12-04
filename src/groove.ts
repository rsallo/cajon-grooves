/** A groove as the grid page sends it, and its validation. */

/** Bar length id -> number of steps. The database does not restrict this list, so adding a bar here needs no migration. */
export const METERS = { "44": 16, "48": 8, "128": 12, bul: 24 } as const;
export type Meter = keyof typeof METERS;
export const KITS = ["cajon", "drum-machine"] as const;
export type Kit = (typeof KITS)[number];
export const ROWS = ["slap", "ghost", "bass"] as const;
export type Pattern = Record<(typeof ROWS)[number], string>;

export const MAX_NAME = 80;
export const MAX_DESCRIPTION = 500;

export type GrooveInput = {
  name: string;
  description: string;
  meter: Meter;
  bpm: number;
  swing: number;
  kit: Kit;
  pattern: Pattern;
};

const isInt = (v: unknown, lo: number, hi: number): v is number => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;

/** Returns the cleaned groove, or an error message for the person. */
export function parseGroove(body: unknown): GrooveInput | string {
  if (!body || typeof body !== "object") return "Send the groove as JSON.";
  const b = body as Record<string, unknown>;
  const name = typeof b.name === "string" ? b.name.trim().replace(/\s+/g, " ") : "";
  if (!name) return "Give the groove a name.";
  if (name.length > MAX_NAME) return `Keep the name under ${MAX_NAME} characters.`;
  const description = typeof b.description === "string" ? b.description.trim() : "";
  if (description.length > MAX_DESCRIPTION) return `Keep the description under ${MAX_DESCRIPTION} characters.`;
  if (typeof b.meter !== "string" || !(b.meter in METERS)) return "Unknown bar length.";
  const meter = b.meter as Meter;
  if (!isInt(b.bpm, 50, 260)) return "Tempo must be a whole number from 50 to 260.";
  if (!isInt(b.swing, 0, 100)) return "Swing must be a whole number from 0 to 100.";
  if (typeof b.kit !== "string" || !KITS.includes(b.kit as Kit)) return "Unknown sound set.";
  const p = b.pattern as Record<string, unknown> | undefined;
  if (!p || typeof p !== "object") return "The groove has no pattern.";
  const steps = METERS[meter];
  const pattern = {} as Pattern;
  for (const row of ROWS) {
    const s = p[row];
    if (typeof s !== "string" || s.length !== steps || !/^[.xX]*$/.test(s)) {
      return `The ${row} row must be ${steps} steps of ".", "x" or "X".`;
    }
    pattern[row] = s;
  }
  if (ROWS.every((r) => !/[xX]/.test(pattern[r]))) return "The groove is empty. Add some hits first.";
  return { name, description, meter, bpm: b.bpm as number, swing: b.swing as number, kit: b.kit as Kit, pattern };
}

/** Everything except the name and description: two grooves with the same fingerprint sound the same. */
export async function fingerprint(g: GrooveInput): Promise<string> {
  const canonical = [g.meter, g.bpm, g.swing, g.kit, ...ROWS.map((r) => g.pattern[r])].join("|");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
