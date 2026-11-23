# GRAND LINE

A private movie, TV and anime discovery app built with React and Vite. Vercel hosts the UI and authenticated APIs; Supabase stores accounts, access rules and watchlists. TMDb supplies search/details and Cinemeta supplements browse shelves.

## What it does

- Invite-only sign-in and owner account management; no public signup.
- Independent, paginated movie and TV search with partial-failure retries.
- Type, genre, original-language, year and sorting controls for loaded search results.
- Account watchlists shared across devices, with explicit import of existing browser saves.
- Profile-specific hybrid recommendations for movies and TV, based on viewing history, genre/language taste, explicit feedback, ratings and popularity. Recommendation results are cached for four hours and invalidated by new viewing activity or feedback.
- Direct movie/TV/episode routes, saved IMDb title navigation, episode guides and recently opened titles.
- Mobile navigation, keyboard focus, reduced-motion support and artwork fallbacks.
- Progressive catalogue loading with at most four concurrent initial requests.
- Responsive SaaS-style workspace with Comic Neue headings, DM Sans controls, and Daylight, Midnight and High contrast themes.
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
5. `supabase/netflix-profiles.sql`: Netflix-style profiles, separate watch histories, profile passwords, and Main Profile controls.
6. `supabase/profile-name-uniqueness.sql`: case-insensitive unique names within each account.
7. `supabase/recommendations.sql`: profile-scoped recommendation feedback and cached recommendations.
8. `supabase/grand-line-content-control.sql`: member/global content rules, collections, audit logs, and atomic rule replacement.

Use an isolated database when checking this sequence. `supabase/verify-schema.sql` creates synthetic Auth/account/profile rows, checks ownership, private grants, profile limits, and atomic failure rollback, then rolls back its writes; run it only against an isolated disposable database. `supabase/verify-api-hardening.sql` checks synthetic throttle buckets and grants with rollback. With PostgreSQL's `psql` installed, use `psql "$DISPOSABLE_DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/verify-schema.sql` after setup.

For an existing installation, review a verified backup before applying the updated profile/content scripts. Apply `netflix-profiles.sql`, `profile-name-uniqueness.sql`, and `grand-line-content-control.sql` before promoting this branch. Apply `recommendations.sql` if those tables are absent. The profile migration preserves account/member rows and existing saves, adds the locked five-profile limit, and makes profile deletion cascade atomically to its saved titles. Legacy saves with no resolvable profile remain unchanged with a null profile ID. An existing save that references another account's profile makes the migration roll back; review such rows rather than deleting them automatically. The name migration can rename existing case-insensitive duplicates with collision-safe numbered suffixes, so review those changes before rollout.

`api-hardening.sql` installs the earlier member-rule function; when replaying it, run `grand-line-content-control.sql` afterward to restore the current title/TMDb/language/country contract. Login deliberately returns a retryable 503 if the shared throttle is missing. Tables and mutation functions are private to the server's service role; frontend requests go through authenticated APIs.

Create the owner in Supabase Auth with a confirmed email of `yourid@login.qwerty.invalid`, then follow the explicit bootstrap SQL in `schema.sql`. The member role is authoritative; editable user metadata is never used for authorization.

## Vercel setup

Set these server-only environment variables for each required environment (Production and Preview):

- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `TMDB_BEARER_TOKEN`

Never prefix these with `VITE_` or commit their values. Public API handlers live under `api/`; shared server code lives under `server/`. The existing SPA rewrite supports direct title URLs.

Reliability work is reviewed on `codex/grand-line-reliability`, based directly on main commit `e4ca4f9a941b58e9d4948d54066db84bf9db29ae`. Main is not changed or promoted by this work. Pushes and pull requests run unit/API tests, a production build, and browser checks. A preview uses its configured Supabase project; a preview connected to production shares its accounts and saved data. Use an isolated Supabase project to exercise new schema-dependent behavior. Global-rule saves fail closed until the updated RPC is installed; do not apply migrations to production merely to make a branch preview work.

## Accounts and saved titles

Owner-created/reset passwords must contain 12–128 characters. Existing passwords are not changed. Login attempts, including successful ones, count toward a fixed 15-minute window: 30 per IP and 8 per account. Bucket identifiers are HMAC hashes; usernames/IPs are not stored in the throttle table. Session cookies are HttpOnly, Secure and SameSite=Strict. Expired access cookies can be restored through a valid refresh cookie.

Each account has one protected Main Profile and up to four secondary profiles. Only the unlocked Main Profile can add profiles, set or change secondary-profile passwords, or delete secondary profiles. Profile passwords are stored as scrypt hashes on the server; signed access proofs contain an opaque server-keyed password fingerprint, not the stored password hash. A password change invalidates the previous proof, and older proofs require unlocking again after this upgrade. Deleting a secondary profile atomically deletes its profile-specific history, watchlist, and recommendation data after the profile migration is installed.

Watchlist writes always use the authenticated UUID. A browser account hint rejects stale requests after account changes; it is never accepted as identity. Each title is saved/deleted independently so one device does not replace another device's whole list. Sync refreshes on focus and every 30 seconds while visible. Failed writes retain the desired state with a Retry control.

The old browser watchlist is offered for explicit import once on that device. Original keys remain untouched. Legacy entries without enough metadata are retained and become resolvable when their title appears. Recently opened titles are profile-scoped local history; they do not claim elapsed playback/resume support.

## Limits

Search filters and sorting apply to loaded titles, not the entire remote catalogue. TMDb pages are capped at the upstream limit of 500. The 999,999-entry catalogue target is a ceiling, not a claimed title count; browser storage is still finite.

The login gate and owner APIs enforce account access server-side. Per-title content rules filter the client interface and are not a secrecy boundary for public metadata or third-party player URLs. Nxsha is an external iframe provider; playback availability, player behavior and rights are controlled upstream. Only use content you are authorized to access or distribute. TMDb usage must comply with its API terms.

See `PROJECT_STATUS.md` for validation and rollout details.
