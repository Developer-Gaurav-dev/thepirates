# QWERTY project status

## Current baseline

- React + Vite single-page application.
- Netflix-inspired dark catalogue interface.
- Movie, TV, anime, search and watchlist views.
- Direct routes: `/movie/:id`, `/tv/:id`, `/tv/:id/:season/:episode`.
- Cinemeta catalogue fetch with browser localStorage cache.
- Nxsha iframe embed URL construction for movie and TV episode pages.

## Takeover increment 1 — Phase 1 foundations

Completed in this snapshot:

- Extracted media ID validation and media identity into `src/lib/identity.js`.
- Extracted route parsing/building into `src/lib/routes.js`.
- Invalid percent-encoding, invalid IDs, malformed TV episode paths and unknown routes now resolve to a not-found state rather than crashing or silently showing Home.
- Movie and TV identity lookup is media-type-qualified, preventing a movie ID from resolving to a TV result with the same numeric ID.
- Watchlist storage migrated from raw v3 IDs to media-type-qualified v4 keys.
- Existing v3 values are retained as `legacy:` keys if they cannot be unambiguously migrated.
- Saved title metadata snapshots are retained separately so saved items can remain visible if they disappear from the current catalogue.
- localStorage reads/writes are guarded against malformed JSON, disabled storage and quota/security failures.
- Dependency versions are pinned; React/Vite versions aligned to current stable published versions at the date of this update.
- Added focused unit tests for IDs, route validation, collisions and watchlist migration.

## Verification

- `npm test`: 11 tests passed.
- React JSX parse/transpile: passed using the installed TypeScript compiler as a syntax parser.
- Full Vite build: not run because `vite` is not installed in this environment (`sh: vite: not found`). Dependencies are not present in the project workspace.

## Known limitations remain

- The catalogue is still the current Cinemeta/seed-based implementation, not a complete Nxsha catalogue mirror. It now has a 999,999-entry per-media application capacity target and on-demand 20-record pagination; this is not a claim that the source contains 999,999 titles. The client-only localStorage cache is not suitable for retaining nearly one million records; production-scale catalogue storage needs IndexedDB and preferably a server-side database/API.
- No official Nxsha catalogue API/feed has been confirmed.
- Metadata enrichment is not yet fetched for arbitrary detail routes.
- The app remains client-only; there is no server, database, authentication or admin dashboard yet.
- Playback behavior depends on Nxsha and its upstream providers. The embed integration does not grant rights to the underlying media.
- No accurate elapsed-time Continue Watching/resume integration is implemented; this requires a documented player event/seek contract.

## Takeover increment 2 — Catalogue scalability

- Added a 999,999-entry application capacity target (explicitly not a fabricated live count).
- Added on-demand pagination for movie and series catalogues using the existing public Cinemeta catalogue source.
- Added separate Load More controls on Movies, TV, Anime and Search views.
- Added media-identity deduplication and a local progress checkpoint for the next page offsets.
- Added user-visible messaging when a source page is empty or a request fails.
- Added unit tests for catalogue target, pagination offsets, capacity checks and deduplication.

## Next increments

1. Finish Phase 1 browser-level tests and verify the project on a machine with npm registry access.
2. Phase 2: implement documented, paginated metadata search/details and genre/language filters.
3. Phase 3: improve responsive Netflix-style browsing and accessibility.
4. Phase 4: add documented, persisted player preferences only where the embed supports them.
5. Phase 5: improve watchlist and add honest recently-opened/history behavior until progress events are documented.
6. Phase 6: add server-side authentication and durable storage before admin writes.
7. Phase 7: Nxsha catalogue synchronization remains blocked until an official authorized feed/API and terms are provided.


## Takeover increment 3 — Invite-only authentication foundation

Implemented in this source snapshot:

- Added a login-only gate; no public sign-up UI or sign-up API.
- Added server-side Vercel API routes backed by Supabase Auth.
- Added an owner-only member manager to create friend IDs/passwords, reset passwords, and disable/restore accounts.
- Added HttpOnly/Secure/SameSite session cookies with refresh-token handling.
- Added server-side active-member and admin-role checks for management APIs.
- Added a private member-table schema with RLS and service-role-only access.
- Added setup and deployment instructions.

Deployment setup is still required: create a Supabase project, run `supabase/schema.sql`, bootstrap the owner account, configure the two Vercel environment variables, install dependencies and deploy. Authentication cannot work until those external credentials and database setup exist.

Important limitation: this login gate controls access to QWERTY's own pages. It does not make a third-party Nxsha iframe or its media URLs private after a user has access to them.


## Takeover increment 4 — TMDb catalogue search and detail lookup

Implemented on the current `main` branch:

- Added `api/tmdb.js`, a server-side TMDb API proxy. It uses `TMDB_BEARER_TOKEN` only on the server and allows a narrow set of search, discover, and detail paths.
- The proxy requires a valid active PRISM session and does not expose the bearer token to browser code.
- Added TMDb movie and TV search requests to the Search results view.
- Added on-demand metadata lookup for direct numeric TMDb movie and TV detail routes.
- Kept the existing Cinemeta browse shelves, Supabase authentication, access-rule checks, watchlist, and Nxsha player integration.
- Updated README setup instructions for the Vercel environment variable.

Important scope: this makes TMDb's catalogue searchable on demand; it does not download every TMDb record into PRISM, and it does not imply every TMDb title is available through Nxsha. The search UI currently requests the first TMDb result page for each media type. Full multi-page search/discover browsing and filters remain future work.

Verification still required after deployment:
- Confirm `TMDB_BEARER_TOKEN` is present for the Vercel Production environment (and Preview if needed).
- Confirm Vercel created a successful deployment for the latest `main` commit.
- Test logged-in movie search, TV search, direct numeric TMDb detail routes, and viewer permission restrictions.
- Run `npm run check` in a local checkout with dependencies installed. No test/build pass is claimed from the GitHub file edits alone.
