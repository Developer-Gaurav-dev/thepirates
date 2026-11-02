# Changelog

## 1.1.0 — Takeover Phase 1 foundation

- Split media identity, route parsing and browser storage helpers into `src/lib/`.
- Validate TMDb/IMDb IDs and malformed deep links.
- Prevent movie IDs from resolving to TV titles and vice versa.
- Add not-found handling for invalid application routes.
- Migrate old watchlist IDs to media-qualified keys and preserve saved-title snapshots.
- Guard localStorage reads/writes.
- Pin React, Vite, React plugin and icon dependencies.
- Add Node test-runner coverage for routing, identity and watchlist migration.

## 1.2.0 — Large catalogue pagination
- Added a 999,999-entry catalogue capacity target.
- Added on-demand Cinemeta pagination for movies and series.
- Added Load More controls and cached pagination offsets.
- Added deduplication and tests for capacity/pagination.
- Clarified that target capacity is not actual source inventory.

## 1.2.1 — Catalogue target and paging
- Set the application catalogue capacity target to 999,999 records per media type.
- Added on-demand 20-record pagination and Load More controls for Movies, TV, Anime and Search.
- Persisted pagination offsets/end-of-source markers and merged pages without losing cached entries.
- Added source-honest loaded-count labels and pagination tests.
