import { Hono, type MiddlewareHandler } from "hono";
import { deleteCookie, getCookie, getSignedCookie, setCookie, setSignedCookie } from "hono/cookie";
import { googleAuth } from "@hono/oauth-providers/google";
import type { AppEnv, Env } from "./env";
import { getUser, upsertUser } from "./db";
import { LoginPage } from "./views";

const SESSION_COOKIE = "cg_session";
const NEXT_COOKIE = "cg_next";
const SESSION_DAYS = 90;

/** Only same-site relative paths, so `next` can't redirect off-site. */
export function safeNext(next: string | null | undefined): string {
  return next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : "/";
}

function isAllowed(env: Env, email: string): boolean {
  const list = (env.ALLOWED_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return list.length === 0 || list.includes(email.toLowerCase());
}

async function startSession(c: Parameters<MiddlewareHandler<AppEnv>>[0], userId: number) {
  const expires = Date.now() + SESSION_DAYS * 86_400_000;
  await setSignedCookie(c, SESSION_COOKIE, `${userId}:${expires}`, c.env.SESSION_SECRET, {
    path: "/",
    httpOnly: true,
    secure: new URL(c.req.url).protocol === "https:",
    sameSite: "Lax",
    maxAge: SESSION_DAYS * 86_400,
  });
}

/** Loads the signed-in user (or null) into `c.var.user`. */
export const loadUser: MiddlewareHandler<AppEnv> = async (c, next) => {
  c.set("user", null);
  const value = await getSignedCookie(c, c.env.SESSION_SECRET, SESSION_COOKIE);
  if (value) {
    const [id, expires] = value.split(":").map(Number);
    if (id && expires > Date.now()) c.set("user", await getUser(c.env.DB, id));
  }
  await next();
};

/** Sends signed-out visitors to /login, remembering where they were going (e.g. a shared link). */
export const requireUser: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (c.get("user")) return next();
  if (c.req.method !== "GET") return c.text("Sign in first", 401);
  const url = new URL(c.req.url);
  return c.redirect(`/login?next=${encodeURIComponent(url.pathname + url.search)}`);
};

/** Only these fixed messages can appear on the sign-in page, so a crafted link can't show its own text. */
const LOGIN_ERRORS: Record<string, string> = {
  cancelled: "Google sign-in was cancelled.",
  unverified: "Google did not return a verified email.",
  not_allowed: "This account is not allowed.",
};

export const auth = new Hono<AppEnv>();

auth.get("/login", (c) =>
  c.html(<LoginPage next={safeNext(c.req.query("next"))} error={LOGIN_ERRORS[c.req.query("error") ?? ""]} devLogin={c.env.DEV_LOGIN === "1"} />),
);

auth.get(
  "/auth/google",
  async (c, next) => {
    // First leg (no ?code): remember where to go after Google sends the user back.
    if (!c.req.query("code") && !c.req.query("error")) {
      setCookie(c, NEXT_COOKIE, safeNext(c.req.query("next")), { path: "/", httpOnly: true, sameSite: "Lax", maxAge: 600 });
    }
    if (c.req.query("error")) return c.redirect("/login?error=cancelled");
    const url = new URL(c.req.url);
    return googleAuth({
      client_id: c.env.GOOGLE_CLIENT_ID,
      client_secret: c.env.GOOGLE_CLIENT_SECRET,
      scope: ["openid", "email", "profile"],
      redirect_uri: `${url.origin}/auth/google`,
      prompt: "select_account",
    })(c, next);
  },
  async (c) => {
    const google = c.get("user-google");
    if (!google?.email || google.verified_email === false) {
      return c.redirect("/login?error=unverified");
    }
    if (!isAllowed(c.env, google.email)) return c.redirect("/login?error=not_allowed");
    const user = await upsertUser(c.env.DB, google.email, google.name ?? null);
    await startSession(c, user.id);
    const next = safeNext(getCookie(c, NEXT_COOKIE));
    deleteCookie(c, NEXT_COOKIE, { path: "/" });
    return c.redirect(next);
  },
);

/** Local development and tests only: sign in as any email without Google. */
auth.get("/auth/dev", async (c) => {
  if (c.env.DEV_LOGIN !== "1") return c.notFound();
  const email = c.req.query("email");
  if (!email) return c.text("email required", 400);
  const user = await upsertUser(c.env.DB, email, null);
  await startSession(c, user.id);
  return c.redirect(safeNext(c.req.query("next")));
});

auth.post("/logout", (c) => {
  deleteCookie(c, SESSION_COOKIE, { path: "/" });
  return c.redirect("/");
});
