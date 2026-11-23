# GRAND LINE

A private movie, TV and anime discovery app built with React and Vite. Vercel hosts the UI and authenticated APIs; Supabase stores accounts, access rules and watchlists. TMDb supplies search/details and Cinemeta supplements browse shelves.

## What it does

- Invite-only sign-in and owner account management; no public signup.
- Independent, paginated movie and TV search with partial-failure retries.
- Type, genre, original-language, year and sorting controls for loaded search results.
- Account watchlists shared across devices, with explicit import of existing browser saves.
- Profile-specific hybrid recommendations for movies and TV, based on current viewing/completion signals, chosen genres/languages, explicit feedback, ratings and popularity. Recommendations refresh from the current profile data on each request so a late response cannot recreate cleared viewing-derived taste in persistent storage. Catalogue shelves remain available during refresh.
- Direct movie/TV/episode routes, saved IMDb title navigation, episode guides and recently opened titles.
- Mobile navigation, keyboard focus, reduced-motion support and artwork fallbacks.
- Progressive catalogue loading with at most four concurrent initial requests.
- Responsive pirate workspace with Comic Neue headings, DM Sans controls, and Daylight, Midnight and High contrast themes.
- Featured movies slide together with their artwork in either direction, including first/last wrap and queued navigation. Autoplay pauses on hover/focus; system and app reduced-motion settings switch slides instantly.

The frontend uses one shared token system in `src/style.css`, with login/member styles in `src/auth.css`. `AuthGate.jsx` owns account state and passes authenticated controls into the app shell. Midnight is the default, including login/loading screens; `ocean` displays Daylight and `violet` displays Midnight. Preferences migrate to v2 once, switching the old automatic light theme to Midnight while preserving other settings and high contrast. Later explicit theme choices persist. Fonts load through Google Fonts with local fallbacks.

## Local development

Use a Node.js version supported by `package.json` and npm; match `.github/workflows/check.yml` when reproducing CI.

```sh
npm ci
npm run dev
npm run check
npx playwright install chromium
npm run test:browser
```

Vite alone serves the frontend. Use Vercel development/preview for real API and authentication flows. The browser suite starts its own built-app preview on port 4178 and uses deterministic mocked APIs; it needs no production credentials.

The browser suite also exercises responsive navigation, account management, theme persistence, movie/TV details, episode selection and retry states. Screenshots under `output/playwright/fixture-*.png` use explicitly labeled synthetic artwork; they are layout/flow checks, not live-account evidence.

## Database setup

For a fresh installation, run these SQL scripts in order:

1. `supabase/schema.sql`: private member table and owner-bootstrap instructions.
2. `supabase/online-status.sql`: member presence timestamp.
3. `supabase/api-hardening.sql`: shared login throttle and atomic permission replacement.
4. `supabase/watchlist.sql`: per-account saved titles.
5. `supabase/netflix-profiles.sql`: account-owned profiles, passwords, taste/player preferences, watching progress, revision-safe saves, and the latest-title Continue Watching view.
6. `supabase/profile-name-uniqueness.sql`: case-insensitive unique names within each account.
7. `supabase/recommendations.sql`: profile-scoped feedback/cache and atomic clearing of history, progress, and cached recommendations.
8. `supabase/grand-line-content-control.sql`: content rules, collections, audit logs, scheduled broadcasts/maintenance, and bounded authenticated activity recording.

Use an isolated database when checking this sequence. `supabase/verify-schema.sql` creates synthetic Auth/account/profile rows, checks ownership, private grants, profile limits, and atomic failure rollback, then rolls back its writes; run it only against an isolated disposable database. `supabase/verify-api-hardening.sql` checks synthetic throttle buckets and grants with rollback. With PostgreSQL's `psql` installed, use `psql "$DISPOSABLE_DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/verify-schema.sql` after setup.

For the existing fourteen-table deployment, use the reviewed additive migration `supabase/migrations/20261123134600_pirate_platform_activation.sql` after capturing `supabase/platform-activation-preflight.sql` output and reviewing a verified backup. It adds the platform objects/functions without replaying profile backfills or duplicate-name cleanup, and leaves original account/profile/save/history/settings rows unchanged. It creates the profile-name index only if there are no existing duplicate groups; otherwise it skips the index without renaming records. See `supabase/PLATFORM_ACTIVATION.md` for exact objects, transaction guards, verification, and rollback guidance. The eight-script path above remains the fresh-installation path. Do not replay the cleanup script against shared data merely to enable a branch preview.

The platform scripts reuse the existing singleton `qwerty_platform_config(id, settings)` and announcement `body` contracts. Maintenance edits merge their own settings and retain unrelated keys such as registration and homepage notices. Historical page-view analytics retain their username/path and null new profile fields; new recorded events require an owned unlocked profile. Existing announcement bodies are preserved, while content/schedule constraints apply to new writes. No history is guessed or backfilled into playback-progress rows.

`api-hardening.sql` installs the earlier member-rule function; when replaying it, run `grand-line-content-control.sql` afterward to restore the current title/TMDb/language/country contract. Login deliberately returns a retryable 503 if the shared throttle is missing. Tables and mutation functions are private to the server's service role; frontend requests go through authenticated APIs.

Create the owner in Supabase Auth with a confirmed email of `yourid@login.qwerty.invalid`, then follow the explicit bootstrap SQL in `schema.sql`. The member role is authoritative; editable user metadata is never used for authorization.

## Vercel setup

Set these server-only environment variables for each required environment (Production and Preview):

- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `TMDB_BEARER_TOKEN`

Never prefix these with `VITE_` or commit their values. Public API handlers live under `api/`; shared server code lives under `server/`. The first rewrite sends the existing `/api/admin/:resource` URLs to an allowlisted dispatcher in `api/admin.js`, retaining every handler's authorization while fitting Vercel's twelve-function Hobby limit. The following SPA rewrite supports direct title URLs.

Work is reviewed on `codex/grand-line-reliability`, originally based directly on main commit `e4ca4f9a941b58e9d4948d54066db84bf9db29ae`. Main is not changed or promoted by this work. Pushes and pull requests run unit/API tests, a production build, and browser checks. A preview uses its configured Supabase project; a preview connected to production shares its accounts and saved data. Use an isolated Supabase project to exercise new schema-dependent behavior. New progress/history/admin mutations fail safely until their functions are installed; do not apply migrations to production merely to make a branch preview work.

## Accounts and saved titles

Owner-created/reset passwords must contain 12–128 characters. Existing passwords are not changed. Login attempts, including successful ones, count toward a fixed 15-minute window: 30 per IP and 8 per account. Bucket identifiers are HMAC hashes; usernames/IPs are not stored in the throttle table. Session cookies are HttpOnly, Secure and SameSite=Strict. Expired access cookies can be restored through a valid refresh cookie.

Each account has one protected Main Profile and up to four secondary profiles. Only the unlocked Main Profile can add profiles, set or change secondary-profile passwords, or delete secondary profiles. Profile passwords are stored as scrypt hashes on the server; signed access proofs contain an opaque server-keyed password fingerprint, not the stored password hash. A password change invalidates the previous proof, and older proofs require unlocking again after this upgrade. Deleting a secondary profile atomically deletes its profile-specific history, watchlist, and recommendation data after the profile migration is installed.

Watchlist writes always use the authenticated UUID. A browser account hint rejects stale requests after account changes; it is never accepted as identity. Each title is saved/deleted independently so one device does not replace another device's whole list. Sync refreshes on focus and every 30 seconds while visible. Failed writes retain the desired state with a Retry control.

The old browser watchlist is offered for explicit import once on that device. Original keys remain untouched. Legacy entries without enough metadata are retained and become resolvable when their title appears. Recently opened titles are profile-scoped local history; they do not claim elapsed playback/resume support.

## Limits

Search filters and sorting apply to loaded titles, not the entire remote catalogue. TMDb pages are capped at the upstream limit of 500. The 999,999-entry catalogue target is a ceiling, not a claimed title count; browser storage is still finite.

The login gate and owner APIs enforce account access server-side. Per-title content rules filter the client interface and are not a secrecy boundary for public metadata or third-party player URLs. Nxsha is an external iframe provider; playback availability, player behavior and rights are controlled upstream. Only use content you are authorized to access or distribute. TMDb usage must comply with its API terms.

See `PROJECT_STATUS.md` for validation and rollout details.
