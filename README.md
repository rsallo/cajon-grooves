# Cajon Grooves

Create, play and save cajon grooves.

The app (`public/index.html`) plays grooves first and edits them second. It is built for phones and works on desktop:

- **Tracks** shows the groove on a wooden step grid with bass, ghost and slap rows. The playing step lights up, so you can see when each hit is due. Below it: one play/stop button, a 40–300 bpm slider, the metronome click and swing.
- **Edit** makes the grid tappable: once for a hit, twice for an accent, a third time to clear. The bar length (4/4 sixteenths, 4/4 eighths, 12/8, 12-count compás) and swing sit above the grid. **Save ▾** updates your saved groove or saves it as a new one; presets and new grooves ask for a name. **Cancel** throws away unsaved edits. Ctrl+Z undoes on a keyboard.
- **Grooves** lists New groove, the presets (Backbeat, Rumba flamenca, Pop rumba; simplified starting points) and your saved grooves. On desktop it is a sidebar.
- A "Sound" switch picks between "Cajon" (recorded cajon one-shots, see [public/sounds/CREDITS.md](public/sounds/CREDITS.md)) and "Drum machine" (synthesized).
- Sign in with Google to save grooves with a name and an optional description (for example the YouTube link it came from); rename, describe or delete them with the pencil next to the name in Edit. Settings hold the Bluetooth sound delay and sign-out.
- The same groove can't be saved twice (same pattern, bar length, tempo, swing and sound set, whatever the name). Saving a copy offers to rename the existing groove or keep it. Names are unique per person, ignoring case.
- Tempo is limited to 40–300 bpm by the server only (`BPM_MIN`/`BPM_MAX` in `src/groove.ts`): out-of-range values are pulled to the nearest limit on save and on read.

## Stack

The same infrastructure as [rsallo/kb](https://github.com/rsallo/kb), as a separate app with its own database and sign-in:

- **Hono on Cloudflare Workers.** The grid is a static asset; the Worker serves `/login`, `/auth/*` and a JSON API under `/api/*`.
- **D1** (`cajon-grooves`) holds `users`, `grooves` and `meters` (bar lengths). A groove is under 1 KB, so there is no R2 bucket. Every query is scoped to the signed-in user.
- **Google sign-in** (`@hono/oauth-providers`) and a signed session cookie, copied from kb. Optional `ALLOWED_EMAILS` allow-list.

| Method | Path | Does |
| --- | --- | --- |
| GET | `/api/meters` | Bar lengths (public). The page draws its Bar menu, headings and click from these |
| GET | `/api/me` | Who is signed in (`{ user: null }` when signed out) |
| GET | `/api/grooves` | Your grooves, by name |
| POST | `/api/grooves` | Save a new groove. `409 duplicate` or `409 name_taken` with the existing groove |
| GET / PUT / DELETE | `/api/grooves/:id` | Open, update, delete one of yours |
| POST | `/api/grooves/:id/rename` | Rename only (`{ name }`) |

### Adding a bar length

Bar lengths are rows in the `meters` table, so adding one needs no code change and no app release: the page (and any future app) loads the list from `/api/meters`. Add it with a migration so every environment gets it, for example `migrations/0003_seven_eight.sql`:

```sql
INSERT INTO meters (id, name, short_name, groups, step_div, accents, labels, sort_order)
VALUES ('78', '7/8, eighths', '7/8', '[3,2,2]', 2, '[]', '["1","·","·","2","·","3","·"]', 5);
```

- `groups`: steps per beat group (each group start is a bold heading and a metronome click). Their sum is the steps per bar.
- `step_div`: steps per tempo beat, so the bpm counts those beats. Swing is available when it and every group are even.
- `accents`: step indexes shown as accented counts (bulería: `[0,6,12,16,20]`).
- `labels`: one heading per step.

Then `npm run db:migrate`. The page also has a built-in copy of the original four bars, used offline.

## Running it

You need Node.js 20 or newer, a Cloudflare account and a Google account.

```bash
npm install
cp .dev.vars.example .dev.vars      # enables the dev sign-in, no Google needed
npm run db:migrate:local
npm run dev                         # http://localhost:8787
```

Checks: `npm test` (Vitest in the Workers runtime) and `npm run typecheck`.

### First deploy

```bash
npm run setup
```

[scripts/deploy.sh](scripts/deploy.sh) logs you in to Cloudflare, creates the D1 database `cajon-grooves` and writes its id into `wrangler.jsonc` (commit that change), applies migrations, deploys the Worker, stores a fresh `SESSION_SECRET`, and asks for the Google client id and secret.

For Google sign-in, create a separate OAuth client from kb's (same Google Cloud project is fine): [Google Cloud Console → Clients](https://console.cloud.google.com/auth/clients), type **Web application**, authorized redirect URI `https://cajon-grooves.<your-subdomain>.workers.dev/auth/google`. Paste its Client ID and secret when the script asks.

### Updates

Merging to `main` deploys automatically: [.github/workflows/deploy.yml](.github/workflows/deploy.yml) runs the checks, applies new D1 migrations and deploys the Worker. It needs two repository secrets, `CLOUDFLARE_API_TOKEN` (a token with Workers Scripts: Edit and D1: Edit) and `CLOUDFLARE_ACCOUNT_ID`. You can also run it by hand from the Actions tab.

To deploy from your own machine instead: `npm run db:migrate` if there are new migrations, then `npm run deploy`.
