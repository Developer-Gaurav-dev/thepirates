export function canViewTitle(title, permissions) {
  if (permissions?.unrestricted) return true;
  const matches = rule => {
    if (rule.rule_type === 'media_type') return rule.rule_value === title.mediaType;
    if (rule.rule_type === 'title') return rule.rule_value === `${title.mediaType}:${title.tmdbId || title.imdbId || title.id}`;
    if (rule.rule_type === 'genre') return (title.genres || []).some(genre => String(genre).toLowerCase() === String(rule.rule_value).toLowerCase());
    return false;
  };
  const rules = permissions?.rules || [];
  return rules.some(rule => rule.effect === 'allow' && matches(rule))
    && !rules.some(rule => rule.effect === 'deny' && matches(rule));
}
