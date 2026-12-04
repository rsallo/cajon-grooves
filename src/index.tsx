import { Hono, type MiddlewareHandler } from "hono";
import type { AppEnv, User } from "./env";
import { auth, loadUser } from "./auth";
import { createGroove, deleteGroove, getGroove, listGrooves, listMeters, meterSteps, renameGroove, updateGroove, type Conflict, type Groove } from "./db";
import { MAX_NAME, parseGroove } from "./groove";

const app = new Hono<AppEnv>();

app.use("*", loadUser);
app.route("/", auth);

const me = (c: { get(key: "user"): User | null }) => c.get("user")!;

/** The API answers signed-out calls with 401 JSON; the page then offers "Sign in to save". */
const requireApiUser: MiddlewareHandler<AppEnv> = async (c, next) =>
  c.get("user") ? next() : c.json({ error: "signed_out" }, 401);

const isConflict = (r: Groove | Conflict): r is Conflict => "error" in r;
const idParam = (s: string) => (/^\d+$/.test(s) ? Number(s) : 0);

async function readJson(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    return null;
  }
}

app.get("/api/me", (c) => {
  const u = c.get("user");
  return c.json({ user: u ? { email: u.email, name: u.name } : null });
});

/** Bar lengths are data: public, so the grid can draw bars before (or without) signing in. */
app.get("/api/meters", async (c) => {
  c.header("Cache-Control", "public, max-age=300");
  return c.json({ meters: await listMeters(c.env.DB) });
});

app.use("/api/grooves", requireApiUser);
app.use("/api/grooves/*", requireApiUser);

app.get("/api/grooves", async (c) => c.json({ grooves: await listGrooves(c.env.DB, me(c).id) }));

app.get("/api/grooves/:id", async (c) => {
  const g = await getGroove(c.env.DB, me(c).id, idParam(c.req.param("id")));
  return g ? c.json({ groove: g }) : c.json({ error: "not_found" }, 404);
});

app.post("/api/grooves", async (c) => {
  const input = parseGroove(await readJson(c.req.raw), await meterSteps(c.env.DB));
  if (typeof input === "string") return c.json({ error: "invalid", message: input }, 400);
  const r = await createGroove(c.env.DB, me(c).id, input);
  return isConflict(r) ? c.json(r, 409) : c.json({ groove: r }, 201);
});

app.put("/api/grooves/:id", async (c) => {
  const input = parseGroove(await readJson(c.req.raw), await meterSteps(c.env.DB));
  if (typeof input === "string") return c.json({ error: "invalid", message: input }, 400);
  const r = await updateGroove(c.env.DB, me(c).id, idParam(c.req.param("id")), input);
  if (!r) return c.json({ error: "not_found" }, 404);
  return isConflict(r) ? c.json(r, 409) : c.json({ groove: r });
});

app.post("/api/grooves/:id/rename", async (c) => {
  const body = (await readJson(c.req.raw)) as { name?: unknown } | null;
  const name = typeof body?.name === "string" ? body.name.trim().replace(/\s+/g, " ") : "";
  if (!name || name.length > MAX_NAME) {
    return c.json({ error: "invalid", message: `Use a name of 1 to ${MAX_NAME} characters.` }, 400);
  }
  const r = await renameGroove(c.env.DB, me(c).id, idParam(c.req.param("id")), name);
  if (!r) return c.json({ error: "not_found" }, 404);
  return isConflict(r) ? c.json(r, 409) : c.json({ groove: r });
});

app.delete("/api/grooves/:id", async (c) =>
  (await deleteGroove(c.env.DB, me(c).id, idParam(c.req.param("id")))) ? c.body(null, 204) : c.json({ error: "not_found" }, 404),
);

app.notFound((c) => (c.req.path.startsWith("/api/") ? c.json({ error: "not_found" }, 404) : c.redirect("/")));

export default app;
