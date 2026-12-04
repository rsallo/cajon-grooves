#!/usr/bin/env bash
# Deploy Cajon Grooves to your Cloudflare account. Safe to run again: it skips anything
# that already exists, applies new migrations and redeploys.
#
#   npm run setup
set -euo pipefail
cd "$(dirname "$0")/.."

DB_NAME=cajon-grooves
WRANGLER="npx --no-install wrangler"

step() { printf '\n\033[1m==> %s\033[0m\n' "$*"; }

step "Checking Cloudflare login"
if ! $WRANGLER whoami 2>/dev/null | grep -q "associated with the email"; then
  $WRANGLER login
fi

step "D1 database '$DB_NAME'"
db_id() {
  $WRANGLER d1 list --json 2>/dev/null |
    node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const db=JSON.parse(s).find(d=>d.name===process.argv[1]);process.stdout.write(db?db.uuid:"")})' "$DB_NAME"
}
ID=$(db_id)
if [ -z "$ID" ]; then
  $WRANGLER d1 create "$DB_NAME"
  ID=$(db_id)
fi
[ -n "$ID" ] || { echo "Could not find the D1 database id." >&2; exit 1; }
node -e '
  const fs = require("fs"), f = "wrangler.jsonc";
  const src = fs.readFileSync(f, "utf8");
  // Newer wrangler versions add their own second binding when creating the database; keep only ours (DB).
  const out = src
    .replace(/("database_id":\s*")[^"]*(")/, `$1${process.argv[1]}$2`)
    .replace(/,\s*\{\s*"binding":\s*"(?!DB")[^"]*",\s*"database_name":\s*"cajon-grooves"[^}]*\}/g, "");
  if (out !== src) { fs.writeFileSync(f, out); console.log("Wrote database_id to wrangler.jsonc"); }
  else console.log("wrangler.jsonc already has this database_id");
' "$ID"

step "Applying database migrations"
$WRANGLER d1 migrations apply "$DB_NAME" --remote

step "Deploying the Worker"
DEPLOY_LOG=$(mktemp)
$WRANGLER deploy 2>&1 | tee "$DEPLOY_LOG"
URL=$(grep -Eo 'https://[a-zA-Z0-9.-]+\.workers\.dev' "$DEPLOY_LOG" | head -1 || true)
rm -f "$DEPLOY_LOG"

step "Secrets"
SECRETS=$($WRANGLER secret list 2>/dev/null || echo "[]")
has_secret() { grep -q "\"$1\"" <<<"$SECRETS"; }

if has_secret SESSION_SECRET; then
  echo "SESSION_SECRET is set"
else
  node -e 'process.stdout.write(require("crypto").randomBytes(32).toString("hex"))' |
    $WRANGLER secret put SESSION_SECRET
fi

if has_secret GOOGLE_CLIENT_ID && has_secret GOOGLE_CLIENT_SECRET; then
  echo "Google OAuth secrets are set"
else
  cat <<EOF

Now create the Google sign-in client (see README, "Google sign-in"):
  https://console.cloud.google.com/auth/clients
  Type: Web application
  Authorized redirect URI: ${URL:-https://<your-worker-url>}/auth/google

Paste the Client ID and Client secret when asked below.
EOF
  has_secret GOOGLE_CLIENT_ID || $WRANGLER secret put GOOGLE_CLIENT_ID
  has_secret GOOGLE_CLIENT_SECRET || $WRANGLER secret put GOOGLE_CLIENT_SECRET
fi

step "Done"
echo "Cajon Grooves is live at ${URL:-the URL printed by the deploy step above}"
