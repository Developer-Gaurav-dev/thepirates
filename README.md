# GRAND LINE

A private movie, TV and anime discovery app built with React and Vite. Vercel hosts the UI and proxies authenticated API requests to a Node.js backend on Render; Supabase stores accounts, access rules and watchlists. TMDb supplies search/details and Cinemeta supplements browse shelves.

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

Use Node.js 22.12+ (Node 24 is used in CI) and npm.

```sh
npm ci
npm run dev
npm run check
npx playwright install chromium
npm run test:browser
```

Vite alone serves the frontend. Run `npm start` with the backend environment variables to start the local Node API; Vercel production/preview proxies API requests to Render. The browser suite starts its own built-app preview on port 4178 and uses deterministic mocked APIs; it needs no production credentials.

The browser suite also exercises responsive navigation, account management, theme persistence, movie/TV details, episode selection and retry states. Screenshots under `output/playwright/fixture-*.png` use explicitly labeled synthetic artwork; they are layout/flow checks, not live-account evidence.

## Database setup

For a fresh installation, run these SQL scripts in order:

1. `supabase/schema.sql`: private member table and owner-bootstrap instructions.
2. `supabase/online-status.sql`: member presence timestamp.
3. `supabase/api-hardening.sql`: shared login throttle and atomic permission replacement.
4. `supabase/watchlist.sql`: per-account saved titles.
5. `supabase/netflix-profiles.sql`: Netflix-style profiles, separate watch histories, profile passwords, and Main Profile controls.
6. `supabase/recommendations.sql`: profile-scoped recommendation feedback and cached recommendations.
- `supabase/spotlight.sql`: global Spotlight pins, exclusions, mood default and scheduled enablement.

Existing installations should run the new scripts in order before enabling profile features. The profile migration preserves account/member rows and existing watchlist data. Apply `recommendations.sql` after the profile migration before enabling the personalized homepage shelves. Login deliberately returns a retryable 503 if the shared throttle is missing. Run `supabase/verify-api-hardening.sql` to exercise synthetic throttle buckets and check grants; the verification rolls back its writes.

Create the owner in Supabase Auth with a confirmed email of `yourid@login.qwerty.invalid`, then follow the explicit bootstrap SQL in `schema.sql`. The member role is authoritative; editable user metadata is never used for authorization.

## Hosting setup

Vercel serves the Vite frontend. Render runs the Node.js API service from branch `2d` and exposes the same `/api/*` routes. Vercel proxies those requests to Render so browser requests remain same-origin and the HttpOnly, Secure, SameSite=Strict session cookies continue to work.

Set these server-only environment variables on the Render service:

- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `TMDB_BEARER_TOKEN`
- `FRONTEND_ORIGINS` (comma-separated exact Vercel origins, including the production domain)

Never prefix secrets with `VITE_` or commit their values. Public API handlers live under `api/`; shared server code lives under `server/`. The Render entry point is `server/render-entry.js`; the Vercel build is configured as a static frontend build with an API proxy and SPA fallback.

Work is reviewed on `codex/grand-line-upgrade`. Pushes and pull requests run unit/API tests, a production build, and browser checks. A preview uses its configured Supabase project; a preview connected to the production database shares accounts and saved data.

## Accounts and saved titles

Owner-created/reset passwords must contain 12–128 characters. Existing passwords are not changed. Login attempts, including successful ones, count toward a fixed 15-minute window: 30 per IP and 8 per account. Bucket identifiers are HMAC hashes; usernames/IPs are not stored in the throttle table. Session cookies are HttpOnly, Secure and SameSite=Strict. Expired access cookies can be restored through a valid refresh cookie.

Each account has one protected Main Profile and up to four secondary profiles. Only the unlocked Main Profile can add profiles, set or change secondary-profile passwords, or delete secondary profiles. Profile passwords are stored as scrypt hashes; unlocked profiles receive short-lived, signed access proofs. Deleting a secondary profile also deletes its profile-specific watch history and watchlist. Run `supabase/netflix-profiles.sql` in the Supabase SQL editor before using profiles.

Watchlist writes always use the authenticated UUID. A browser account hint rejects stale requests after account changes; it is never accepted as identity. Each title is saved/deleted independently so one device does not replace another device's whole list. Sync refreshes on focus and every 30 seconds while visible. Failed writes retain the desired state with a Retry control.

The old browser watchlist is offered for explicit import once on that device. Original keys remain untouched. Legacy entries without enough metadata are retained and become resolvable when their title appears. Recently opened titles are account-scoped local history; they do not claim elapsed playback/resume support.

## Limits

Search filters and sorting apply to loaded titles, not the entire remote catalogue. TMDb pages are capped at the upstream limit of 500. The 999,999-entry catalogue target is a ceiling, not a claimed title count; browser storage is still finite.

The login gate and owner APIs enforce account access server-side. Per-title content rules filter the client interface and are not a secrecy boundary for public metadata or third-party player URLs. Nxsha is an external iframe provider; playback availability, player behavior and rights are controlled upstream. Only use content you are authorized to access or distribute. TMDb usage must comply with its API terms.

See `PROJECT_STATUS.md` for validation and rollout details.
