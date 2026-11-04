const MOVIE_RATING_ORDER = ['G','PG','PG-13','R','NC-17'];
const TV_RATING_ORDER = ['TV-Y','TV-Y7','TV-G','TV-PG','TV-14','TV-MA'];

export function canViewTitle(title, permissions) {
  if (!title || typeof title !== 'object') return false;
  if (permissions?.unrestricted) return true;
  if (permissions?.expiresAt && new Date(permissions.expiresAt).getTime() <= Date.now()) return false;

  const matches = rule => {
    const value = String(rule.rule_value || '').toLowerCase();
    if (rule.rule_type === 'media_type') return value === String(title.mediaType || '').toLowerCase();
    if (rule.rule_type === 'tmdbid') return value === String(title.tmdbId || (title.id && !String(title.id).startsWith('tt') ? title.id : ''));
    if (rule.rule_type === 'title') return value === `${title.mediaType}:${title.tmdbId || title.imdbId || title.id}`;
    if (rule.rule_type === 'genre') return (title.genres || []).some(genre => String(genre).toLowerCase() === value);
    if (rule.rule_type === 'language') return String(title.language || '').toLowerCase() === value;
    if (rule.rule_type === 'country') return String(title.country || '').toLowerCase().split(/[\s,]+/).includes(value);
    return false;
  };

  const globalRules = permissions?.globalRules || [];
  const activeGlobal = globalRules.filter(rule => rule.active !== false);
  const globalAllows = activeGlobal.filter(rule => rule.effect === 'allow');
  if (activeGlobal.some(rule => rule.effect === 'deny' && matches(rule))) return false;
  if (globalAllows.length && !globalAllows.some(matches)) return false;

  const rules = permissions?.rules || [];
  if (!rules.some(rule => rule.effect === 'allow' && matches(rule))) return false;
  if (rules.some(rule => rule.effect === 'deny' && matches(rule))) return false;

  const settings = permissions?.settings || {};
  const languages = Array.isArray(settings.languages) ? settings.languages : [];
  const countries = Array.isArray(settings.countries) ? settings.countries : [];
  if (languages.length && !languages.includes(String(title.language || '').toLowerCase())) return false;
  if (countries.length && !countries.some(country => String(title.country || '').toLowerCase().split(/[\s,]+/).includes(country))) return false;

  if (settings.maxRating) {
    const rating = String(title.certification || title.contentRating || '').toUpperCase();
    const order = title.mediaType === 'tv' ? TV_RATING_ORDER : MOVIE_RATING_ORDER;
    // Fail closed when an administrator enabled a rating cap but the source has no rating.
    const actualIndex = order.indexOf(rating);
    const maxIndex = order.indexOf(settings.maxRating);
    if (actualIndex < 0 || maxIndex < 0 || actualIndex > maxIndex) return false;
  }
  return true;
}
