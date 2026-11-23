# Additive activation of the pirate platform

Activation file: `migrations/20261123134600_pirate_platform_activation.sql`. It was created with the official Supabase CLI 3.3.0 local-only migration command. CLI tooling was used from an external temporary/cache location; application dependencies were not changed.

This path targets the existing fourteen-table deployment, with singleton `qwerty_platform_config(id boolean, settings jsonb)`, announcement `body`, and legacy analytics `username/path`. A new installation should still use the eight README setup scripts. Do not replay the old profile-backfill or duplicate-name cleanup against the shared deployment merely to enable the preview.

## Review and preflight

1. Capture `platform-activation-preflight.sql` output to a local schema snapshot before activation. It returns columns, constraints, indexes, RLS/grants, function contracts, and aggregate counts; it does not return account, profile, password, viewing, or saved-title values.
2. Confirm the expected existing private tables and columns match the migration's opening guard. Missing RLS or unexpected client grants abort activation rather than silently changing an insecure baseline. Confirm existing member-rule function arguments/result and profile/watchlist ownership constraints remain as expected.
3. Inspect the aggregate duplicate-name count. The migration creates the per-account name index only when there are zero duplicate groups. If duplicates exist, it skips that index with a notice and changes no names. Duplicate cleanup is a separate decision.
4. Existing accounts above five profiles are retained. The future-write capacity trigger enforces the already advertised five-profile limit without deleting existing profiles.
5. Review a current recoverable database backup before any shared deployment change. Run the exact migration on a disposable copy/schema fixture first. This work prepares the migration; it does not apply shared database changes automatically.

## Exact changes

- Add the profile `preferences` JSON column and future-write checks, leaving original profile fields unchanged.
- Create private `qwerty_watch_progress`, its owned-profile foreign key, indexes, timestamp-based save function, and security-invoker latest-title view.
- Install private atomic history-clear and global-rule replacement functions. The existing member-rule function is not replaced.
- Install the future-write profile capacity trigger and the conditional name index.
- Reuse existing admin tables; add broadcast severity/update time and nullable analytics profile/title/media/server fields. Existing announcement bodies, analytics identities/paths, and singleton settings are not rewritten.
- Widen the activity event-type check to retain `page_view` and accept the app's current event types. Install authenticated profile-rate-limited activity recording and settings-merging maintenance functions.
- Enable private RLS/service-role grants on the introduced/reused objects. No anonymous/client table or mutation-function access is introduced.

The migration contains no top-level account/profile/history/save/settings `INSERT`, `UPDATE`, or `DELETE`, and no row seed or backfill. Such mutations appear only inside function definitions and execute later on authenticated API requests. Existing preferences/settings are not overwritten by migration replay. New defaults apply only to newly introduced fields.

## Activation and read-back

Apply this file in one migration transaction. Migration tooling supplies that transaction; when using a SQL editor, explicitly wrap the file in `BEGIN` and `COMMIT`. The local lock timeout is five seconds and statement timeout is sixty seconds, so an unavailable lock or incompatible baseline fails without a partial activation. DDL can briefly lock the affected tables; schedule the operation accordingly.

Capture the preflight/catalog output again and compare the relevant object changes. Confirm all new mutation functions are `SECURITY INVOKER`, have an empty `search_path`, and allow execution only by the server role; confirm the view also has private grants. Test real app flows only against an appropriate isolated preview database. A preview connected to the shared project shares its account and viewing data.

## Rollback

The first rollback is the app code: retain the previous verified feature commit and previous production deployment. The added columns/tables/functions are compatible with the old explicit-column APIs, so leave them in place during a code rollback. Keep newly saved preferences/progress rather than dropping their storage.

Do not issue automatic `DROP TABLE`, `DROP COLUMN`, duplicate cleanup, or settings resets as rollback. Any later schema removal needs review of the captured catalog snapshot and a verified data backup, including new records written since activation. A failed migration transaction rolls back its own DDL. The existing member-rule function, original account/profile/save fields, original announcement bodies, and configuration rows are preserved.

Isolated repeat command for this workspace: `node D:/thepiratesera/schema-check/verify-activation.mjs`. It constructs the previous verified core schema plus the observed legacy admin contracts, applies only this migration, replays it, checks old rows/contracts, and executes the committed rollback-only verification. It also proves duplicate-index skip, early baseline rejection, full rollback after a late routine-contract failure, and rejection of an unexpectedly public baseline. No live account or database mutations are used by that runner.
