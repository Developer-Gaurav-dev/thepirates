export const ACTIVITY_TYPES = new Set(['page_view', 'player_open', 'provider_play', 'server_change', 'playback_error', 'manual_completion', 'progress']);
export function cleanActivity(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || !ACTIVITY_TYPES.has(value.type)) throw new Error('Unsupported activity event.');
  const titleKey = value.titleKey ?? null, mediaType = value.mediaType ?? null, server = value.server ?? null;
  if (titleKey !== null && (typeof titleKey !== 'string' || !/^(movie|tv):(tmdb:[1-9]\d{0,11}|imdb:tt\d{6,12})$/.test(titleKey))) throw new Error('Invalid activity title.');
  if (mediaType !== null && !['movie', 'tv'].includes(mediaType)) throw new Error('Invalid activity media type.');
  if (titleKey && mediaType && !titleKey.startsWith(mediaType + ':')) throw new Error('Activity title and media type do not match.');
  if (server !== null && (typeof server !== 'string' || server.length > 80 || /[\x00-\x1f\x7f]/.test(server))) throw new Error('Invalid playback server.');
  return { type: value.type, titleKey, mediaType, server: server?.trim() || null };
}
export function summarizeActivity(rows) {
  const summary = { pageViews: 0, playerOpens: 0, providerPlayEvents: 0, serverChanges: 0, reportedErrors: 0, manualCompletions: 0, progressUpdates: 0 };
  const days = new Map(), sources = new Map(), titles = new Map();
  const fields = { page_view: 'pageViews', player_open: 'playerOpens', provider_play: 'providerPlayEvents', server_change: 'serverChanges', playback_error: 'reportedErrors', manual_completion: 'manualCompletions', progress: 'progressUpdates' };
  for (const row of rows) {
    const field = fields[row.event_type];
    if (!field) continue;
    summary[field]++;
    const day = String(row.created_at).slice(0, 10);
    if (!days.has(day)) days.set(day, { date: day, playerOpens: 0, reportedErrors: 0, manualCompletions: 0 });
    if (Object.hasOwn(days.get(day), field)) days.get(day)[field]++;
    if (['playerOpens', 'reportedErrors'].includes(field)) {
      const source = row.server || 'Auto / unspecified';
      if (!sources.has(source)) sources.set(source, { server: source, playerOpens: 0, reportedErrors: 0 });
      sources.get(source)[field]++;
    }
    if (row.event_type === 'player_open' && row.title_key) titles.set(row.title_key, (titles.get(row.title_key) || 0) + 1);
  }
  return { summary, timeline: [...days.values()].sort((a, b) => a.date.localeCompare(b.date)), sources: [...sources.values()].sort((a, b) => b.playerOpens - a.playerOpens), topTitles: [...titles].map(([key, opens]) => ({ key, opens })).sort((a, b) => b.opens - a.opens).slice(0, 10) };
}
