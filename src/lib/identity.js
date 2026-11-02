/** Stable media identity helpers. Numeric TMDb IDs and IMDb IDs remain distinct. */
export function parseMediaId(value) {
  const id = String(value ?? '').trim();
  if (/^[1-9]\d{0,11}$/.test(id)) return { kind: 'tmdb', value: id };
  if (/^tt\d{6,12}$/i.test(id)) return { kind: 'imdb', value: id.toLowerCase() };
  return null;
}

export function titleIdentity(title) {
  if (!title || (title.mediaType !== 'movie' && title.mediaType !== 'tv')) return null;
  const candidates = [title.tmdbId, title.imdbId, title.id];
  const parsed = candidates.map(parseMediaId).find(Boolean);
  return parsed ? `${title.mediaType}:${parsed.kind}:${parsed.value}` : null;
}

export function titleAliases(title) {
  if (!title) return [];
  return [...new Set([title.tmdbId, title.imdbId, title.id]
    .filter(value => value !== undefined && value !== null && String(value).trim())
    .map(value => String(value).trim().toLowerCase()))];
}

export function titleMatchesRoute(title, route) {
  if (!title || !route || route.kind !== 'detail' || title.mediaType !== route.mediaType) return false;
  return titleAliases(title).includes(String(route.id).toLowerCase());
}

export function isTitleSaved(title, savedKeys = []) {
  const identity = titleIdentity(title);
  if (identity && savedKeys.includes(identity)) return true;
  return titleAliases(title).some(alias => savedKeys.includes(`legacy:${alias}`));
}

export function makeTitleSnapshot(title) {
  if (!title) return null;
  return {
    id: title.id ?? null,
    tmdbId: title.tmdbId ?? null,
    imdbId: title.imdbId ?? null,
    name: String(title.name || 'Saved title'),
    year: title.year ?? '—',
    type: title.type || (title.mediaType === 'tv' ? 'TV Show' : 'Movie'),
    mediaType: title.mediaType === 'tv' ? 'tv' : 'movie',
    genres: Array.isArray(title.genres) ? title.genres : [],
    rating: title.rating ?? '—',
    runtime: title.runtime ?? '',
    poster: title.poster || '',
    backdrop: title.backdrop || title.poster || '',
    overview: title.overview || '',
    tagline: title.tagline || '',
    language: title.language || '',
    country: title.country || '',
  };
}

/**
 * Migrate v3 raw IDs into media-type-qualified identities without discarding
 * ambiguous IDs. Unresolved values remain as `legacy:` entries until a title
 * can be matched safely.
 */
export function migrateWatchlist(rawEntries, knownTitles = []) {
  const keys = new Set();
  const snapshots = new Map();
  const entries = Array.isArray(rawEntries) ? rawEntries : [];

  for (const entry of entries) {
    if (entry && typeof entry === 'object' && typeof entry.key === 'string') {
      keys.add(entry.key);
      if (entry.title && typeof entry.title === 'object') snapshots.set(entry.key, makeTitleSnapshot(entry.title));
      continue;
    }

    const raw = String(entry ?? '').trim();
    if (!raw) continue;
    if (/^(movie|tv):(tmdb|imdb):/i.test(raw) || raw.startsWith('legacy:')) {
      keys.add(raw.toLowerCase());
      continue;
    }

    const matches = knownTitles.filter(title => titleAliases(title).includes(raw.toLowerCase()));
    if (matches.length === 1) {
      const key = titleIdentity(matches[0]);
      if (key) {
        keys.add(key);
        snapshots.set(key, makeTitleSnapshot(matches[0]));
        continue;
      }
    }
    keys.add(`legacy:${raw.toLowerCase()}`);
  }

  return { keys: [...keys], snapshots: [...snapshots].map(([key, title]) => ({ key, title })) };
}
