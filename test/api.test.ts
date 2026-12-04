import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

const BASE = "https://grooves.test";
const worker = (exports as unknown as { default: Fetcher }).default;

/** Signs in through the dev route and returns a fetch that carries the session cookie. */
async function signIn(email: string) {
  const res = await worker.fetch(`${BASE}/auth/dev?email=${encodeURIComponent(email)}`, { redirect: "manual" });
  const cookie = res.headers.get("set-cookie")!.split(";")[0];
  return (path: string, init: RequestInit = {}) =>
    worker.fetch(`${BASE}${path}`, {
      redirect: "manual",
      ...init,
      headers: { cookie, "content-type": "application/json", ...(init.headers as Record<string, string>) },
    });
}

const json = (method: string, body: unknown): RequestInit => ({ method, body: JSON.stringify(body) });

const backbeat = {
  name: "Backbeat",
  description: "From https://youtube.com/watch?v=abc at 2:10",
  meter: "44",
  bpm: 92,
  swing: 0,
  kit: "cajon",
  pattern: { slap: "....X.......X...", ghost: "..x....x.x....x.", bass: "X.....x...x....." },
};

describe("sign-in", () => {
  it("shows a Google sign-in button", async () => {
    const res = await worker.fetch(`${BASE}/login`);
    expect(await res.text()).toContain("Sign in with Google");
  });

  it("reports who is signed in", async () => {
    expect(await (await worker.fetch(`${BASE}/api/me`)).json()).toEqual({ user: null });
    const go = await signIn("ana@example.com");
    expect(await (await go("/api/me")).json()).toEqual({ user: { email: "ana@example.com", name: null } });
  });

  it("refuses the groove API when signed out", async () => {
    expect((await worker.fetch(`${BASE}/api/grooves`)).status).toBe(401);
    expect((await worker.fetch(`${BASE}/api/grooves`, json("POST", backbeat))).status).toBe(401);
  });
});

describe("meters", () => {
  it("lists the bar lengths without signing in", async () => {
    const res = await worker.fetch(`${BASE}/api/meters`);
    const { meters } = (await res.json()) as { meters: { id: string; groups: number[]; labels: string[] }[] };
    expect(meters.map((m) => m.id)).toEqual(["44", "48", "128", "bul"]);
    for (const m of meters) expect(m.labels.length).toBe(m.groups.reduce((a, b) => a + b, 0));
  });

  it("accepts a bar added as a row, with no code change", async () => {
    await env.DB.prepare(
      `INSERT INTO meters (id, name, short_name, groups, step_div, accents, labels, sort_order)
       VALUES ('78', '7/8', '7/8', '[3,2,2]', 2, '[]', '["1","·","·","2","·","3","·"]', 9)`,
    ).run();
    const go = await signIn("seven@example.com");
    const res = await go(
      "/api/grooves",
      json("POST", { ...backbeat, meter: "78", pattern: { slap: "...X.X.", ghost: ".x.....", bass: "X......" } }),
    );
    expect(res.status).toBe(201);
  });
});

describe("meters, bad rows", () => {
  it("skips a broken meters row instead of failing every request", async () => {
    await env.DB.prepare(
      `INSERT INTO meters (id, name, short_name, groups, step_div, accents, labels, sort_order)
       VALUES ('bad', 'Bad', 'Bad', '[3,2,2', 2, '[]', '[]', 10)`,
    ).run();
    const res = await worker.fetch(`${BASE}/api/meters`);
    expect(res.status).toBe(200);
    const ids = ((await res.json()) as { meters: { id: string }[] }).meters.map((m) => m.id);
    expect(ids).not.toContain("bad");
    const go = await signIn("badrow@example.com");
    expect((await go("/api/grooves", json("POST", backbeat))).status).toBe(201);
  });
});

describe("grooves", () => {
  it("saves, lists, opens, updates and deletes a groove", async () => {
    const go = await signIn("crud@example.com");
    let res = await go("/api/grooves", json("POST", backbeat));
    expect(res.status).toBe(201);
    const { groove } = (await res.json()) as { groove: { id: number; description: string } };
    expect(groove.description).toBe(backbeat.description);

    const list = (await (await go("/api/grooves")).json()) as { grooves: { name: string }[] };
    expect(list.grooves.map((g) => g.name)).toEqual(["Backbeat"]);

    res = await go(`/api/grooves/${groove.id}`);
    expect(((await res.json()) as { groove: { pattern: unknown } }).groove.pattern).toEqual(backbeat.pattern);

    res = await go(`/api/grooves/${groove.id}`, json("PUT", { ...backbeat, bpm: 100, description: "" }));
    expect(res.status).toBe(200);
    expect(((await res.json()) as { groove: { bpm: number } }).groove.bpm).toBe(100);

    // Saving the same content again under its own id is fine.
    expect((await go(`/api/grooves/${groove.id}`, json("PUT", { ...backbeat, bpm: 100 }))).status).toBe(200);

    expect((await go(`/api/grooves/${groove.id}`, { method: "DELETE" })).status).toBe(204);
    expect((await go(`/api/grooves/${groove.id}`)).status).toBe(404);
  });

  it("won't save the same groove twice, whatever its name or description", async () => {
    const go = await signIn("dup@example.com");
    const first = ((await (await go("/api/grooves", json("POST", backbeat))).json()) as { groove: { id: number } }).groove;

    const res = await go("/api/grooves", json("POST", { ...backbeat, name: "My rumba", description: "other" }));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "duplicate", existing: { id: first.id, name: "Backbeat" } });

    // "Rename X to the new name"
    const renamed = await go(`/api/grooves/${first.id}/rename`, json("POST", { name: "My rumba" }));
    expect(((await renamed.json()) as { groove: { name: string } }).groove.name).toBe("My rumba");

    // A different tempo is a different groove.
    expect((await go("/api/grooves", json("POST", { ...backbeat, name: "Slow", bpm: 70 }))).status).toBe(201);
  });

  it("won't use the same name twice, ignoring case", async () => {
    const go = await signIn("names@example.com");
    await go("/api/grooves", json("POST", backbeat));
    const res = await go("/api/grooves", json("POST", { ...backbeat, name: "backbeat", bpm: 120 }));
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: string }).error).toBe("name_taken");

    const other = ((await (await go("/api/grooves", json("POST", { ...backbeat, name: "Other", bpm: 120 }))).json()) as {
      groove: { id: number };
    }).groove;
    const rename = await go(`/api/grooves/${other.id}/rename`, json("POST", { name: "BACKBEAT" }));
    expect(rename.status).toBe(409);
  });

  it("keeps each person's grooves private", async () => {
    const ana = await signIn("private-a@example.com");
    const ben = await signIn("private-b@example.com");
    const id = ((await (await ana("/api/grooves", json("POST", backbeat))).json()) as { groove: { id: number } }).groove.id;

    // Ben can save the same groove under the same name: rules are per person.
    expect((await ben("/api/grooves", json("POST", backbeat))).status).toBe(201);

    expect((await ben(`/api/grooves/${id}`)).status).toBe(404);
    expect((await ben(`/api/grooves/${id}`, json("PUT", { ...backbeat, bpm: 60 }))).status).toBe(404);
    expect((await ben(`/api/grooves/${id}/rename`, json("POST", { name: "Mine" }))).status).toBe(404);
    expect((await ben(`/api/grooves/${id}`, { method: "DELETE" })).status).toBe(404);
    expect((await ana(`/api/grooves/${id}`)).status).toBe(200);
  });

  it("saves a 4/4 eighths groove", async () => {
    const go = await signIn("eighths@example.com");
    const res = await go(
      "/api/grooves",
      json("POST", { ...backbeat, meter: "48", pattern: { slap: "..X...X.", ghost: ".x.x.x.x", bass: "X...X..." } }),
    );
    expect(res.status).toBe(201);
    expect((await go("/api/grooves", json("POST", { ...backbeat, name: "Wrong", meter: "48" }))).status).toBe(400);
  });

  it("pulls an out-of-range tempo to the nearest limit, on save and on read", async () => {
    const go = await signIn("tempo@example.com");
    const save = async (bpm: number, name: string) =>
      ((await (await go("/api/grooves", json("POST", { ...backbeat, name, bpm }))).json()) as { groove: { id: number; bpm: number } }).groove;
    expect((await save(400, "Fast")).bpm).toBe(300);
    expect((await save(10, "Slow")).bpm).toBe(40);
    expect((await save(92.4, "Round")).bpm).toBe(92);
    // a value already stored outside the range (no database check) comes back clamped
    const g = await save(120, "Stored");
    await env.DB.prepare("UPDATE grooves SET bpm = 999 WHERE id = ?").bind(g.id).run();
    const back = (await (await go(`/api/grooves/${g.id}`)).json()) as { groove: { bpm: number } };
    expect(back.groove.bpm).toBe(300);
    await env.DB.prepare("UPDATE grooves SET bpm = 'fast' WHERE id = ?").bind(g.id).run();
    const odd = (await (await go(`/api/grooves/${g.id}`)).json()) as { groove: { bpm: number } };
    expect(odd.groove.bpm).toBe(100);
  });

  it("rejects bad grooves with a readable message", async () => {
    const go = await signIn("bad@example.com");
    const cases: [unknown, string][] = [
      [{ ...backbeat, name: " " }, "name"],
      [{ ...backbeat, bpm: "fast" }, "Tempo"],
      [{ ...backbeat, kit: "tabla" }, "sound set"],
      [{ ...backbeat, pattern: { ...backbeat.pattern, slap: "X" } }, "slap"],
      [{ ...backbeat, pattern: { slap: ".".repeat(16), ghost: ".".repeat(16), bass: ".".repeat(16) } }, "empty"],
      [{ ...backbeat, description: "a".repeat(501) }, "description"],
    ];
    for (const [body, word] of cases) {
      const res = await go("/api/grooves", json("POST", body));
      expect(res.status).toBe(400);
      expect(((await res.json()) as { message: string }).message).toContain(word);
    }
    expect((await go("/api/grooves", { method: "POST", body: "not json" })).status).toBe(400);
  });
});

describe("sign-in errors", () => {
  it("only shows known error messages", async () => {
    expect(await (await worker.fetch(`${BASE}/login?error=cancelled`)).text()).toContain("Google sign-in was cancelled.");
    expect(await (await worker.fetch(`${BASE}/login?error=Your+account+is+locked`)).text()).not.toContain("Your account is locked");
  });
});
