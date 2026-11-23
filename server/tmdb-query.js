const PATHS = [
  /^(search|discover)\/(movie|tv)$/,
  /^(movie|tv)\/[1-9]\d{0,11}(\/(credits|videos))?$/,
  /^movie\/[1-9]\d{0,11}\/release_dates$/,
  /^tv\/[1-9]\d{0,11}\/content_ratings$/,
  /^tv\/[1-9]\d{0,11}\/season\/\d{1,3}$/
];
const SORTS = /^(popularity|vote_average|vote_count|primary_release_date|first_air_date|original_title|original_name|revenue)\.(asc|desc)$/;
const DATE_KEYS = ['primary_release_date.gte', 'primary_release_date.lte', 'first_air_date.gte', 'first_air_date.lte'];
const YEAR_KEYS = ['year', 'primary_release_year', 'first_air_date_year'];
const KEYS = new Set(['query', 'page', 'language', 'region', 'sort_by', 'with_genres', 'with_original_language',
  'with_origin_country', 'include_adult', 'append_to_response', 'vote_average.gte', 'vote_count.gte', ...DATE_KEYS, ...YEAR_KEYS]);

export function tmdbQuery(query = {}) {
  if (typeof query.path !== 'string') throw new Error('Unsupported catalogue endpoint.');
  const path = query.path.replace(/^\/+|\/+$/g, '');
  if (!PATHS.some(pattern => pattern.test(path))) throw new Error('Unsupported catalogue endpoint.');
  const params = new URLSearchParams({ language: 'en-US' });
  for (const [key, raw] of Object.entries(query)) {
    if (!KEYS.has(key)) continue;
    if (typeof raw !== 'string' || raw.length > 250) throw new Error('Invalid catalogue filters.');
    const value = raw.trim();
    let valid = true;
    if (key === 'page') valid = /^\d{1,3}$/.test(value) && Number(value) >= 1 && Number(value) <= 500;
    if (key === 'query') valid = value.length >= 1 && value.length <= 200;
    if (key === 'language') valid = /^[a-z]{2}(-[A-Z]{2})?$/.test(value);
    if (key === 'region') valid = /^[A-Z]{2}$/.test(value);
    if (key === 'with_original_language') valid = /^[a-z]{2}$/.test(value);
    if (key === 'with_origin_country') valid = /^[A-Z]{2}([,|][A-Z]{2})*$/.test(value);
    if (key === 'with_genres') valid = /^\d{1,5}([,|]\d{1,5})*$/.test(value);
    if (key === 'sort_by') valid = SORTS.test(value);
    if (YEAR_KEYS.includes(key)) valid = /^\d{4}$/.test(value) && Number(value) >= 1800;
    if (DATE_KEYS.includes(key)) {
      const parsed = new Date(`${value}T00:00:00Z`);
      valid = /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
    }
    if (key === 'vote_average.gte') valid = /^\d+(\.\d+)?$/.test(value) && Number(value) <= 10;
    if (key === 'vote_count.gte') valid = /^\d{1,7}$/.test(value);
    if (key === 'append_to_response') valid = /^(external_ids|credits|videos|release_dates|content_ratings)(,(external_ids|credits|videos|release_dates|content_ratings))*$/.test(value);
    if (!valid) throw new Error('Invalid catalogue filters.');
    if (key !== 'include_adult') params.set(key, value);
  }
  if (path.startsWith('search/') && !params.has('query')) throw new Error('Enter a title to search.');
  if (/^(search|discover)\//.test(path)) params.set('include_adult', 'false');
  return { path, params };
}
