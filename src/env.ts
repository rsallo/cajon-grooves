export type Env = {
  DB: D1Database;
  ASSETS: Fetcher;
  GOOGLE_CLIENT_ID: string;
  GOOGLE_CLIENT_SECRET: string;
  SESSION_SECRET: string;
  /** Comma-separated emails allowed to sign in. Empty means any Google account. */
  ALLOWED_EMAILS?: string;
  /** "1" enables /auth/dev for local development and tests. Never set in production. */
  DEV_LOGIN?: string;
};

export type User = { id: number; email: string; name: string | null };

export type AppEnv = { Bindings: Env; Variables: { user: User | null } };
