# GRAND LINE reliability status

Branch: `codex/grand-line-reliability`. Baseline: main commit `e4ca4f9a941b58e9d4948d54066db84bf9db29ae`. Work started 23 November 2026. Main, the separate `2d` identity, production data, and production deployment configuration are preserved.

## Scope

This branch addresses the confirmed profile-token disclosure, admin ID-contract defects, profile-management/history/server-preference bugs, database setup gaps, and failing account/browser fixtures. It reuses the existing React/Vite/Supabase architecture.

## Database changes

- The existing content-control script now creates the missing collections and audit tables for fresh installations, using the observed UUID and identity-bigint contracts.
- Member permissions accept qualified legacy title values (`movie:550`, `tv:1399`, or qualified IMDb IDs), numeric `tmdbid` values, and validated language/country codes.
- Global content rules are replaced in one server-only RPC transaction with active-admin verification and a table lock. Validation/insert failure preserves the old global blocks.
- Profile creation locks the owning member row before enforcing five profiles. It raises SQLSTATE `23514` with the `qwerty_profiles_account_limit` identifier so the API can return a useful conflict. Existing over-limit accounts are retained.
- Watchlist ownership uses a composite account/profile foreign key with delete cascade, making profile deletion and saved-title removal atomic. Existing profile-scoped primary keys are preserved when the profile script is replayed.
- Existing case-insensitive duplicate-name cleanup and uniqueness enforcement are included in the documented setup order.
- RLS remains enabled, table access is revoked from PUBLIC/anonymous/authenticated clients, and mutation functions use SECURITY INVOKER with service-role-only execute grants.

## Schema verification

Actual SQL was executed in disposable in-memory PostgreSQL databases through cached `@electric-sql/pglite@0.5.15` under Node 24.18.0. This test-only package was installed outside the repository; no application dependency or lockfile was added.

The following passed:

- All eight README setup scripts on a fresh database, then replayed successfully; eleven tables required by current main were created.
- RLS and private table/RPC grants, including actual service-role profile, collection, audit, and global-rule writes.
- Correct qualified title/TMDb contracts, invalid-rule rejection, and viewer rejection.
- Rollback after forced global-rule insertion failure preserves the previous rule rows.
- Case/space-insensitive names are unique per account while the same name remains allowed across accounts.
- A sixth profile is rejected without changing the first five.
- Existing over-limit accounts retain all six synthetic profiles after migration, while further creation is rejected.
- Cross-account history/watchlist references are rejected.
- A forced profile-delete failure preserves both the profile and its saved titles; successful deletion cascades to watchlist, history, feedback, and cache.
- Legacy saved titles are preserved and assigned to the existing Main Profile where resolvable.
- Duplicate-name cleanup preserves IDs and existing numbered names; a collision becomes `shared (3)` rather than overwriting `Shared (2)`.
- Replaying migrations preserves profiles, saves, and an existing profile-scoped watchlist primary key.
- Legacy null-profile saves remain intact across migration/replay. Inconsistent non-null account/profile references reject migration with full rollback and preserve the original rows.
- The committed `supabase/verify-schema.sql` and existing throttle verification complete with rollback of their synthetic writes.

Local repeat command for this session: `node D:/thepiratesera/schema-check/verify.mjs`. The runner is external test tooling, not shipped application code. Other environments can apply the README sequence to a disposable PostgreSQL database and run `psql "$DISPOSABLE_DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/verify-schema.sql`.

This is PostgreSQL execution evidence for constraints, transaction rollback, and grants. Multi-connection contention under load was not stress-tested in PGlite; the account-row and global-table locking paths were executed in a single database connection.

## Rollout

No migration was applied to production. Review the branch and test against an isolated Supabase database before promotion. Apply the updated `netflix-profiles.sql`, `profile-name-uniqueness.sql`, and `grand-line-content-control.sql` to the intended database only after an approved backup/rollout; add recommendation tables if absent. The name migration may rename pre-existing duplicates, and inconsistent ownership intentionally blocks migration for review.

A preview using the production Supabase project shares production account and viewing data. New global saves fail closed until the new RPC exists. Do not modify production schema simply to enable a branch preview. The checked-in schema covers the current main API; analytics/announcement/platform tables belonging to separate experimental work were not imported into this branch.

## Remaining verification

Fresh local commands `npm run check` and `npm run test:browser` both passed. The combined unit/API suite passes 77 tests, including token secrecy/revocation, account/profile ownership, Main Profile management, invalid admin values, atomic global-rule failure, and watchlist races. The production build passes under Node 24.18.0 (JavaScript 362.22 kB / 109.24 kB gzip). CI uses Node 26 to match the current Vercel runtime; remote checks must complete before promotion.

Browser checks exercise synthetic account/profile setup and protected unlock, profile-expiry recovery, server preferences across profile switches/reloads, history-delete failure/retry and read/write races, qualified title/TMDb controls, collections, and permission expiry/backup round-trips under Asia/Kolkata. The floating profile-switch button was moved into the existing topbar so it no longer intercepts Search Go. Browser evidence uses mocked metadata/auth/player responses and labeled synthetic artwork; it is not proof of live playback. The changed profile setup, server selection, and deletion-failure screens were visually inspected at desktop/mobile sizes.

Read-only production metadata confirms the composite watchlist/profile cascade already exists live; the updated script now reproduces it for restored/fresh environments. No production data or schema was changed.

Actual two-account login, live watchlist/history writes, third-party streaming/downloads, physical-device orientation/fullscreen, and native Rust/Android clients remain untested. Supabase leaked-password protection remains a separate existing configuration decision; no Auth setting was changed. Old profile proofs intentionally require unlocking again after the token upgrade. Accurate elapsed playback/resume and a broad visual redesign were not added.
