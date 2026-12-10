# OpenBingeBoard

Find what is available to stream, rent, or buy, with IMDb, Rotten Tomatoes, and Metacritic scores in the same view.

Supported countries are Sweden (`SE`), Norway (`NO`), Denmark (`DK`), Finland (`FI`), and Iceland (`IS`). Availability is stored per region. The selected country is a cookie-backed setting, saved in the profile for signed-in users.

Live at [openbingeboard.com](https://openbingeboard.com).

## Stack

- React Router v8 (framework mode) on Cloudflare Workers
- Effect v4 for data access
- Cloudflare D1 (SQLite) with FTS5 search
- shadcn/ui, Lyra style
- Better Auth for accounts, with guest mode
- mise for tools, hk for Git hooks, Doppler for secrets

## Setup

```sh
mise install
doppler login
doppler setup --project openbingeboard --config dev
hk install --mise
pnpm install
echo "BETTER_AUTH_URL=http://localhost:5173" > .dev.vars
echo "BETTER_AUTH_SECRET=$(openssl rand -base64 32)" >> .dev.vars
echo "EMAIL_DEV=1" >> .dev.vars
echo "EMAIL_FROM=OpenBingeBoard <noreply@openbingeboard.com>" >> .dev.vars
pnpm db:migrate:local
pnpm db:seed
pnpm dev
```

`doppler.yaml` pins the project and the `dev` config. It contains no secrets. The local database lives in `.wrangler/state`, and `pnpm db:reset` rebuilds it.

## Secrets

Values come from Doppler and reach the process through `doppler run`. Nothing secret is committed, and no secret is written into the repository.

| Variable                | Configs      | Used by            |
| ----------------------- | ------------ | ------------------ |
| `TMDB_API_KEY`          | `dev`, `prd` | ingest             |
| `OMDB_API_KEY`          | `dev`, `prd` | ingest             |
| `CLOUDFLARE_API_TOKEN`  | `prd`        | deploy, remote D1  |
| `CLOUDFLARE_ACCOUNT_ID` | `prd`        | account lookup     |
| `BETTER_AUTH_SECRET`    | `dev`, `prd` | auth sessions      |
| `RESEND_API_KEY`        | `prd`        | verification email |
| `EMAIL_FROM`            | `dev`, `prd` | email sender       |

Set the ingest keys once per config:

```sh
doppler secrets set TMDB_API_KEY=... OMDB_API_KEY=... --config dev
doppler secrets set TMDB_API_KEY=... OMDB_API_KEY=... --config prd
```

This repo uses a repo-scoped Doppler CLI token for the `hugoplanet` workplace. The global CLI token stays on `vvh`, so other projects keep working. The project is `openbingeboard` in `hugoplanet`.

GitHub Actions reads repository secrets directly. The scheduled workflows need `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, and `TMDB_API_KEY`, plus `OMDB_API_KEY` for ingest. They fail fast when a required key is missing.

The Worker needs `BETTER_AUTH_SECRET` at runtime. Keep it in Doppler and push it with `wrangler secret put BETTER_AUTH_SECRET`. Local development reads it from `.dev.vars`. `BETTER_AUTH_URL` is a public var in `wrangler.jsonc`.

Email verification and password reset send through Resend when `RESEND_API_KEY` is set. Without it, `EMAIL_DEV=1` logs the links in development, and production leaves email verification off so sign-up still works. The sending domain and scoped key are managed by `hugoplanet-infrastructure/resend`; see that README for the two-phase Terraform apply.

To share access, invite the person to the `openbingeboard` project in the `hugoplanet` workplace. They run `doppler login` and `doppler setup` in the repo, and the same `doppler.yaml` selects the project. Revoking access is one dashboard action.

`pnpm secrets` lists variable names without values. `hk` runs `detect_private_key` and `check_added_large_files` before every commit.

## Accounts

Browse and filter without an account. Guests keep country, services, saved views, watched, and want-to-watch in localStorage and a country cookie.

Signing in stores the same profile as a JSON document in `user_profile` and merges guest data on first sign-in. The country setting syncs too. Better Auth owns `user`, `session`, `account`, and `verification`. The forms live at `/login`, with password reset at `/reset-password`.

The profile page includes account details, display-name editing, password changes, email verification status, resend verification, and sign out. Only email and password sign-in is enabled. Sign-up requires verification only when an email sender is configured.

```sh
wrangler secret put BETTER_AUTH_SECRET
```

## Commands

| Command                       | What it does                                               |
| ----------------------------- | ---------------------------------------------------------- |
| `pnpm dev`                    | Vite dev server with the Worker runtime                    |
| `pnpm build`                  | Production build                                           |
| `pnpm typecheck`              | Regenerate Worker types and route types, then type-check   |
| `pnpm db:migrate:local`       | Apply D1 migrations locally                                |
| `pnpm db:seed`                | Load the demo catalog into the local database              |
| `pnpm embed:apply:prd`        | Embed changed titles and apply vectors to remote D1        |
| `pnpm models:sync`            | Upload the pinned model and ONNX runtime to R2             |
| `pnpm models:check`           | Verify the R2 copies match the local files                 |
| `pnpm eval:semantic`          | Run the semantic ranking spot checks                       |
| `pnpm db:reset`               | Rebuild the local database from scratch                    |
| `pnpm ingest`                 | Generate `db/generated/ingest.sql` through Doppler         |
| `pnpm ingest:dry`             | Fetch from TMDB and OMDb but write nothing                 |
| `pnpm ingest:apply:prd`       | Generate and apply the SQL to remote D1                    |
| `pnpm refresh:titles`         | Refresh local titles from TMDB and apply local chunks      |
| `pnpm refresh:apply:prd`      | Refresh remote titles and apply chunks (needs `CONFIRM=1`) |
| `pnpm import:title`           | Import explicit IMDb or TMDB ids into local D1             |
| `pnpm import:apply:prd`       | Import explicit ids into remote D1 (needs `CONFIRM=1`)     |
| `pnpm process:requests`       | Resolve and import requested titles (CI)                   |
| `pnpm process:requests:local` | Resolve requests against local D1                          |
| `pnpm links:backfill`         | Backfill provider offer links from JustWatch               |
| `pnpm links:apply:prd`        | Apply the offer link backfill remotely (needs `CONFIRM=1`) |
| `pnpm db:migrate:remote`      | Apply migrations to remote D1                              |
| `hk check --all`              | Run the same checks as the pre-commit hook                 |

`pnpm ingest:apply` and `pnpm ingest:apply:prd` refuse to write to the remote database unless `CI=true` or `CONFIRM=1` is set.

## Search

Catalog search (`/?q=`) matches keywords through the `title_fts` index on the server. A query that names a person resolves through `person_fts` first and returns that person's credits instead of a text match, so "spike lee" finds his films. When a query reads like a description — "similar to Breaking Bad, but with a female lead, +7 IMDb" — the browser embeds it with `Xenova/bge-small-en-v1.5` and re-ranks the results by meaning, applying parsed filters (rating, decade, kind) and the active catalog filters on the server. The description text never leaves the device; only the vector, filters, and a reference title name are sent.

The model downloads in the background on first use and is cached by the browser. The model revision is pinned in `app/lib/ai/embedding.ts`. Both the model files and the ONNX runtime come from the `openbingeboard-models` R2 bucket at `models.openbingeboard.com`, so the site does not depend on Hugging Face or a public CDN at runtime.

`title_embedding` stores base64 float32 vectors and a hash of the embedding input, so `pnpm embed:apply:prd` only re-embeds titles that changed. Changing the revision or dtype changes `EMBEDDING_MODEL_KEY`, which invalidates every stored vector and forces a full re-embed. Run `pnpm models:sync` before deploying a new revision. `pnpm eval:semantic` runs ranking spot checks against the live API.

## Data model

`title` holds a film or series. `rating` has one row per source, so adding a source is an insert. `offer` is keyed by `(title_id, provider_id, region, monetization)`, which makes a missing region impossible. `release_date` and `release_type` hold the regional digital release from TMDB (`type=4`), which lets a title exist before it has any offers. `title_fts` is an FTS5 table for search. `title_cast` holds the top billed cast plus directors and creators, and `person_fts` indexes those names so search can start from a person. `title_extra` stores one compact JSON document per title with TMDB fields that are not normalized yet: collections, companies, countries, languages, keywords, external ids, videos, capped images, alternative titles, every regional release date and watch-provider group, and series facts. Ingest writes it; no UI reads it yet. `ingest_run` records each nightly refresh.

## Getting API keys

TMDB:

1. Create an account at [themoviedb.org/signup](https://www.themoviedb.org/signup) and verify the email.
2. Open [Settings → API](https://www.themoviedb.org/settings/api) and request a developer key.
3. Use the site URL `https://openbingeboard.com` and describe it as a non-commercial streaming availability catalog.
4. Copy either the v3 API key or the v4 read access token. Both work as `TMDB_API_KEY`.

OMDb:

1. Open [omdbapi.com/apikey.aspx](https://www.omdbapi.com/apikey.aspx).
2. Choose the free tier and submit your email.
3. Open the activation email and click the link.
4. Copy the key.

```sh
doppler secrets set TMDB_API_KEY=... OMDB_API_KEY=... --config dev
doppler secrets set TMDB_API_KEY=... OMDB_API_KEY=... --config prd
```

The free OMDb tier allows 1,000 requests per day. IMDb scores come from the bulk IMDb dataset and cost no requests. Only Rotten Tomatoes and Metacritic calls use OMDb, so keep `--omdb-limit` under the daily quota.

## Ingest

`scripts/ingest.ts` pages the configured providers for one country, ranks the union by popularity, and expands each title with `append_to_response=external_ids,watch/providers,translations,release_dates,credits,keywords,videos,images,alternative_titles`. It requests English metadata by default; pass `--language=sv-SE` only for a deliberately localized run. Pass `--region=DK` to choose the country. Offer rows are keyed by region, so the five Nordic catalogs share one title table. IMDb scores come from the daily `datasets.imdbws.com` ratings file, so they cost no API requests. OMDb supplies Rotten Tomatoes and Metacritic for the first `--omdb-limit` titles. JustWatch search fills each offer with the provider's own URL, which opens the service app on mobile when the provider supports universal links. The same run refreshes each title's `title_cast` rows and its `person_fts` names, and writes one curated `title_extra` document. Output is split into idempotent SQL chunks.

After availability, a coming-soon pass asks TMDB discover for movies whose regional digital release (`with_release_type=4`) falls in the next `--upcoming-days` (default 90) and stores the top `--upcoming-limit` (default 40) by popularity. It writes no offers and never deletes existing ones, so the catalog can show `/?comingSoon=1` before anything is streamable. Disable the pass with `--no-upcoming`.

`scripts/backfill-credits.ts` fills credits for titles that have none. It reads the title list from D1, fetches TMDB credits with `append_to_response=credits`, and writes idempotent chunks under `db/generated/credits.part-*.sql`. Generate them with `--dry-run`, then apply with `CONFIRM=1 pnpm credits:apply:prd`. Pass `--limit` or `--offset` for a batch, and `--all` to refresh titles that already have credits.

Refresh and import keep provider deep links: refresh carries forward links already stored, and import asks JustWatch for new ones. Rows written before that behavior can still hold TMDB's regional watch page. `scripts/backfill-offer-links.ts` repairs them. It reads the remaining fallback rows, groups them by title and region, asks JustWatch for each provider's own URL, and updates only rows whose link is still the TMDB fallback. Every run reads the fallback rows again, so a rerun continues where the last one stopped and never overwrites a provider link. Preview with `pnpm links:backfill -- --dry-run --limit=100`, then repair the catalog with `CONFIRM=1 pnpm links:apply:prd`. Use `--local` or `--persist-to=DIR` for a copied local database, `--region=FI` to narrow the repair, and `--delay=200` to slow the requests. Groups with no JustWatch match use a provider search or home link where one is known and are counted. Five consecutive JustWatch failures switch the rest of the run to those provider fallbacks, so the repair completes instead of failing.

### Refresh existing titles

`--existing` walks the titles already in D1 instead of discovering new ones. It reads `id`, `tmdb_id`, and `kind` read-only, fetches one TMDB detail per title with the same appended blocks as ingest, and rewrites title fields, genres, ratings, offers for every region in `--regions`, credits, `person_fts`, `title_fts`, and `title_extra`. It cannot add titles.

```sh
pnpm refresh:titles -- --limit=20
pnpm refresh:titles -- --dry-run --limit=5 --omdb-limit=1
```

- `pnpm refresh:titles` targets the local D1. Pass `--persist-to=DIR` to run against a copied local state.
- `--regions=SE,DK,FI,NO,IS` defaults to all five. Each title gets one TMDB call; offers are cleared and rewritten per region, so a region with no offers ends with zero rows. The title-level `release_date` and `release_type` use the first region in the list.
- `--limit` and `--offset` process a stable `ORDER BY id` window. Chunks apply as they are written and `db/generated/refresh.state.json` records the next offset. Use `--resume` to continue after a failure. Remove the state file or pass `--offset=0` to start over.
- `--max-age-days=N` skips titles written in the last N days. The default 0 refreshes everything.
- `--omdb-limit=900` caps Rotten Tomatoes and Metacritic calls for the whole run. Titles that already have an RT score are skipped unless `--all-ratings`. A dry-run makes no OMDb calls unless `--omdb-limit` is explicit. IMDb scores still come from the bulk dataset.
- JustWatch is off by default. Pass `--justwatch` to refill provider deep links; without it, refresh preserves the provider links already stored instead of replacing them with TMDB's regional watch page. TMDB availability still refreshes either way.
- Remote apply refuses to run without `CONFIRM=1`. `pnpm refresh:apply:prd` adds that guard and uses the `prd` Doppler config.

The full production refresh is migration first, then one pass:

```sh
pnpm db:migrate:remote
CONFIRM=1 pnpm refresh:apply:prd
```

Pass `--limit=200` for the first batches and `--resume` for the rest. The OMDb cap is per run, so a second run fills the Rotten Tomatoes rows the first run deferred.

### Import missing titles

Discovery only scans the first `--pages` pages per provider, so a title that sits in the long tail of a provider's catalogue never enters the popularity window. `--import` fetches explicit titles by IMDb or TMDB id and writes them through the same title, offer, credit, rating, and search pipeline as ingest.

```sh
pnpm import:title -- --imdb-id=tt1255953,tt2582782
pnpm import:title -- --tmdb-id=46738 --tmdb-id=338766
pnpm import:title -- --imdb-id=tt1255953 --dry-run --no-omdb --no-imdb
CONFIRM=1 pnpm import:apply:prd -- --imdb-id=tt1255953,tt2582782
```

- `--import` needs at least one `--imdb-id` or `--tmdb-id`. Each option accepts repeated values or a comma-separated list. Ids without `--import` are rejected, and `--import` cannot be combined with `--existing`.
- IMDb ids resolve through TMDB `/find`. TMDB ids try a movie first and fall back to a series; `--tmdb-id=series:1396` pins the kind. A missing id stops the run before any SQL is written.
- Each title fetches one TMDB detail with the same appended blocks as ingest. Offers are written for every region in `--regions` (default `SE,DK,FI,NO,IS`); the first region supplies the title row and digital release date. A region without offers ends with zero rows.
- `--dry-run` writes `db/generated/import.*.part-*.sql` without applying. Without it, `pnpm import:title` applies to local D1. Use `--persist-to=DIR` for a copied local state.
- Re-running the same ids is idempotent. `--resume` skips titles recorded in `db/generated/import.state.json`.
- OMDb fills Rotten Tomatoes and Metacritic when a key is present. Quota or invalid-key errors are logged and skipped, so the import still completes. Pass `--no-omdb` to skip it and `--no-imdb` to skip the bulk IMDb ratings file.
- JustWatch fills provider deep links by default for every imported region. Pass `--no-justwatch` to skip those lookups and write TMDB's regional watch page.

```sh
pnpm ingest:dry -- --region=DK --pages=1 --limit=20
pnpm ingest -- --region=SE --pages=10 --limit=1000 --omdb-limit=200

# Refresh every Nordic catalog in sequence (default REGIONS).
REGIONS=SE,DK,FI,NO,IS pnpm ingest:apply:prd -- --pages=2 --limit=60
```

The default list covers Netflix, Prime Video, Disney+, Viaplay, SkyShowtime, HBO Max, TV4 Play, SVT Play, SF Anytime, Rakuten TV, Apple TV, Blockbuster, Pluto TV, MUBI, Crunchyroll, and Tele2 Play. Use `--providers=auto` to select by TMDB display priority, or pass explicit ids.

`.github/workflows/ingest.yml` runs daily at 04:00 UTC and applies the result for every region in `REGIONS` (default `SE,DK,FI,NO,IS`). Both the availability and coming-soon passes run in the same job.

## Title requests

A search that misses now has a next step. The empty catalog state links to `/request` with `q` filled in, and that page accepts a title, an IMDb link or `tt` id, or a TMDB movie or TV link. The action stores one row per normalized key (`imdb:`, `tmdb:movie:`, `tmdb:series:`, or `q:`), so repeat submissions share a row. It checks the catalog first and the queue cap before inserting. The table is `title_request`; `status` is `pending`, `imported`, `needs_review`, `skipped`, or `failed`.

`scripts/process-title-requests.ts` reads pending rows and failed rows under three attempts. It resolves through TMDB, skips anything with no offer in SE, DK, FI, NO, or IS, and sends the rest through `scripts/ingest.ts --import` in one batch. It writes the row outcomes back to D1 in one idempotent file.

```sh
pnpm db:migrate:local
pnpm process:requests:local -- --dry-run --limit=20
pnpm process:requests:local
```

`.github/workflows/title-requests.yml` runs at 05:00 UTC, after the 04:00 ingest. It requires migration `0011_title_request.sql`, processes up to 20 requests, then embeds any new titles and applies the vectors to remote D1.

## Deploy

The D1 database `be5efb5b-b4fd-4409-a38f-4def80adc89a` and the custom domains `openbingeboard.com` and `www.openbingeboard.com` are owned by Terraform in `hugoplanet-infrastructure/modules/bingeboard`. The Worker script and its secret stay in Wrangler. `wrangler.jsonc` declares the account, the D1 binding, and `workers_dev = false`; it deliberately does not declare the custom domains, because a Wrangler deploy replaces the Worker's domain set and would fight Terraform.

The Worker redirects `www` to the apex and plain HTTP to HTTPS with a 308. Terraform also sets Cloudflare's `always_use_https` zone setting so HTTP is redirected at the edge before it reaches the Worker.

```sh
pnpm db:migrate:remote
pnpm deploy
```

The `prd` Doppler config holds the Terraform-created app token as `CLOUDFLARE_API_TOKEN`. That token allows Workers Scripts Edit and D1 Edit for this account, plus Zone Read, DNS Edit, Workers Routes Edit, and Zone Settings Write for the app zone. Do not add the custom domain back to `wrangler.jsonc`, and do not recreate the D1 database by hand. Change the domain or database in Terraform instead.

## Licensing

TMDB's free API is non-commercial only and requires TMDB attribution. The watch provider data is powered by JustWatch and requires JustWatch attribution. OMDb content is CC BY-NC 4.0. This project is non-commercial. Ads, paid access, or any revenue requires a commercial agreement with TMDB and a ratings source that permits commercial use.

Rotten Tomatoes has no public API. Scores arrive through OMDb. TMDB has no prices and no season-level availability.
