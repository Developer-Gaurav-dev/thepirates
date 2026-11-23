# GRAND LINE pirate platform status

Branch: `codex/grand-line-reliability`. Baseline: main commit `e4ca4f9a941b58e9d4948d54066db84bf9db29ae`. Work started 23 November 2026. Main, the separate `2d` identity, production data, and production deployment configuration are preserved.

## Scope

This branch retains the verified reliability fixes and adds the approved watching, personalization, discovery, and Quarterdeck upgrade. It reuses the existing React/Vite/Supabase architecture. Embedded player capabilities are implemented only against a verified Nxsha contract; quality remains provider-owned.

## Database changes

- The existing content-control script now creates the missing collections and audit tables for fresh installations, using the observed UUID and identity-bigint contracts.
- Member permissions accept qualified legacy title values (`movie:550`, `tv:1399`, or qualified IMDb IDs), numeric `tmdbid` values, and validated language/country codes.
- Global content rules are replaced in one server-only RPC transaction with active-admin verification and a table lock. Validation/insert failure preserves the old global blocks.
- Profile creation locks the owning member row before enforcing five profiles. It raises SQLSTATE `23514` with the `qwerty_profiles_account_limit` identifier so the API can return a useful conflict. Existing over-limit accounts are retained.
- Watchlist ownership uses a composite account/profile foreign key with delete cascade, making profile deletion and saved-title removal atomic. Existing profile-scoped primary keys are preserved when the profile script is replayed.
- Existing case-insensitive duplicate-name cleanup and uniqueness enforcement are included in the documented setup order.
- RLS remains enabled, table access is revoked from PUBLIC/anonymous/authenticated clients, and mutation functions use SECURITY INVOKER with service-role-only execute grants.
- Profile taste/player preferences remain on the owned profile row, with bounded JSON and no quality-control field.
- Per-episode/movie progress is separate from opened-title history. Revision-checked saves reject stale cross-device writes; a private security-invoker view selects the latest state per title so a dismissed series cannot resurrect an older episode.
- History, progress, and recommendation-cache clearing use one authenticated transaction; failure leaves all three intact.
- The Quarterdeck uses the observed legacy singleton settings and announcement-body contracts. Maintenance changes merge settings atomically, scheduled broadcasts gain validated severity/dates, and old notices/page-view records are retained.
- Activity recording takes a serialized owned-profile lock and accepts at most 30 bounded events per minute per profile. Verified member names and safe paths are derived on the server; raw credentials/IPs/user-agent data are not stored by this collector.

## Schema verification

Actual SQL was executed in disposable in-memory PostgreSQL databases through cached `@electric-sql/pglite@0.5.15` under Node 24.18.0. This test-only package was installed outside the repository; no application dependency or lockfile was added.

The following passed:

- All eight README setup scripts on a fresh database, then replayed successfully; fifteen tables required by the expanded branch were created.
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
- Actual service-role calls save/watch/clear progress, record bounded activity, and change maintenance, with private view/function/table grants checked.
- Initial and revised progress saves, stale-create/stale-update conflicts, raw timestamp revision advancement, foreign-profile rejection, valid movie/TV episode keys, and latest-episode dismissal behavior pass.
- A forced progress-deletion failure rolls back the earlier history deletion; successful clear preserves another account's progress.
- Thirty profile activity events are accepted and a thirty-first is rejected; another account's profile cannot be used. Event usernames/paths are server-derived.
- Maintenance scheduling rejects reversed dates and non-admin actors while preserving unrelated settings. Broadcast severity/schedule constraints reject invalid new rows.
- Synthetic legacy singleton settings, long announcement bodies, page-view analytics, IDs, and timestamps survive additive migration and replay. Old announcement bodies are not destructively trimmed or deleted.

Local repeat command for this session: `node D:/thepiratesera/schema-check/verify.mjs`. The runner is external test tooling, not shipped application code. Other environments can apply the README sequence to a disposable PostgreSQL database and run `psql "$DISPOSABLE_DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/verify-schema.sql`.

This is PostgreSQL execution evidence for constraints, transaction rollback, and grants. Multi-connection contention under load was not stress-tested in PGlite; the account-row and global-table locking paths were executed in a single database connection.

## Rollout

No migration was applied to production by the schema preparation task. The existing-deployment activation is prepared at `supabase/migrations/20261123134600_pirate_platform_activation.sql`, created through the official CLI and tested against the original fourteen-table metadata shape. Capture `supabase/platform-activation-preflight.sql` output and review a verified backup before a shared activation. This migration does not replay old account/profile/save/history backfills or duplicate-name cleanup. It preserves the existing member-rule function, all original row values, legacy notices/settings/activity, and new progress/taste state on replay. Existing duplicate names cause the optional name index to be skipped rather than renamed. Use the original eight-script path for fresh installations.

`node D:/thepiratesera/schema-check/verify-activation.mjs` passes activation-only/replay, original-row/contract preservation, all private RPC/view/constraint checks, duplicate-index skip, early incompatible-baseline rollback, late routine-conflict rollback, and unexpected public-client baseline rejection. Supabase CLI 3.3.0 was run through external cached tooling without application dependency changes. See `supabase/PLATFORM_ACTIVATION.md` for the exact review and code-first rollback plan; newly stored data is never dropped automatically.

A preview using the production Supabase project shares production account and viewing data. New progress/history/admin mutations require their functions and fail safely if absent. Do not modify production schema simply to enable a branch preview. The analytics/announcement/platform definitions now reproduce observed existing contracts additively; no experimental branch was merged and no live records were copied.

## Verification and rollout boundary

The integrated unit/API suite has 138 tests, including token secrecy/revocation, account/profile ownership, invalid admin values, atomic mutation failures, profile tastes, bounded activity, admin dispatch, legacy broadcast reads, discovery, verified provider messages, resume acknowledgements, and queued progress/manual-choice races. The production build passes under Node 24.18.0. CI uses Node 26 to match the current Vercel runtime; exact-head remote checks must complete before promotion.

The complete browser suite exercises synthetic account/profile setup and unlock, profile-expiry recovery, server/taste preferences across profiles and reloads, atomic history-clear failure/retry, resume and write races, manual unsupported-source fallback, completed-series continuation and finale guides, discovery retry/filtering, opt-in trailer/focus behavior, Quarterdeck authorization/notices/maintenance, qualified title controls, and precise permission backup round-trips under Asia/Kolkata. Twenty-four platform screenshots cover desktop/mobile layouts in addition to the existing fixtures. Browser evidence uses mocked metadata/auth/player responses and labeled synthetic artwork; it is not proof of live playback. Episode metadata lookups are invalidated when users navigate, open admin management, or leave their profile so a late result cannot take over their next screen.

The read-only preflight snapshot at `output/platform-preflight-2026-11-23.json` confirms the expected fourteen private tables, server-only grants, existing member-rule contract, and composite watchlist/profile cascade. There are no duplicate-name groups or over-limit accounts in that snapshot. The platform progress/preferences/RPC additions are not installed in the shared database. No production data or schema was changed.

The admin handlers retain their original HTTP URLs through an allowlisted `api/admin.js` dispatcher and the first Vercel rewrite; there are exactly twelve deployed API functions. Public/admin broadcast reads support the original announcement columns, with safe display defaults and an allowlisted response that excludes creator/internal fields. The draft PR and automatic preview are the review surface. Activating new shared storage/functions is a separate rollout step requiring the prepared migration and backup review; new profile progress/taste storage and admin mutations remain unavailable until an appropriate database is activated. Actual two-account live writes, third-party streaming/downloads, physical-device orientation/fullscreen, and native clients remain separate checks. No Auth configuration was changed. Old profile proofs intentionally require unlocking again after the token upgrade. Player quality is controlled by Nxsha; accurate playback position depends on its verified events rather than time spent with an iframe open. Unsupported sources retain explicit manual tracking, and no buffering/watch-time measurements are fabricated.
