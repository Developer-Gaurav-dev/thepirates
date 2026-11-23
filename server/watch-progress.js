import { watchlistTitle } from './watchlist.js';
import { validRecordId } from './platform.js';
import { MAX_EPISODE } from '../src/lib/episodes.js';

export const validWatchingKey = key => typeof key === 'string' && /^(movie|tv):(tmdb:[1-9]\d{0,11}|imdb:tt\d{6,12})$/.test(key);

export function watchingRecord(body) {
  if (!body || typeof body !== 'object' || !validWatchingKey(body.key) || !validRecordId(body.profileId)) throw new Error('A valid title and profile are required.');
  const title = watchlistTitle(body.key, body.title);
  if (!title) throw new Error('A title snapshot is required.');
  const tv = body.key.startsWith('tv:');
  const season = tv ? body.season : 0, episode = tv ? body.episode : 0;
  if (!Number.isInteger(season) || !Number.isInteger(episode) || (tv && (season < 1 || season > 99 || episode < 1 || episode > MAX_EPISODE))) throw new Error('Choose a valid season and episode.');
  if (!Number.isInteger(body.progressSeconds) || body.progressSeconds < 0 || body.progressSeconds > 86400
    || (body.durationSeconds !== null && (!Number.isInteger(body.durationSeconds) || body.durationSeconds < 1 || body.durationSeconds > 86400 || body.progressSeconds > body.durationSeconds))) throw new Error('Enter a valid playback position.');
  if (typeof body.completed !== 'boolean' || typeof body.dismissed !== 'boolean' || !['manual', 'provider'].includes(body.source)) throw new Error('Invalid watching state.');
  const expected = body.expectedUpdatedAt;
  if (expected !== null && (typeof expected !== 'string' || expected.length > 64 || !/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}/.test(expected) || !Number.isFinite(Date.parse(expected)))) throw new Error('Reload the saved position before retrying.');
  return { title, season, episode, expected };
}

export async function handleWatching(req, res, body, { userId, supabase, send, requireProfileAccess }) {
  if (!['GET', 'POST'].includes(req.method)) return send(res, 405, { error: 'Method not allowed.' }, { Allow: 'GET, POST' });
  const profileId = req.method === 'GET' ? req.query?.profileId : body.profileId;
  if (!validRecordId(profileId)) return send(res, 400, { error: 'A valid profile is required.' });
  if (!await requireProfileAccess(req, res, userId, profileId)) return;
  if (req.method === 'GET') {
    const key = req.query?.key;
    if (key !== undefined && !validWatchingKey(key)) return send(res, 400, { error: 'Invalid watching title.' });
    const selectedSeason = req.query?.season;
    if (selectedSeason !== undefined && (!key || typeof selectedSeason !== 'string' || !/^\d{1,2}$/.test(selectedSeason)
      || (key.startsWith('tv:') ? Number(selectedSeason) < 1 || Number(selectedSeason) > 99 : Number(selectedSeason) !== 0))) return send(res, 400, { error: 'Choose a valid watching season.' });
    let query = supabase.from(key ? 'qwerty_watch_progress' : 'qwerty_continue_watching').select('*')
      .eq('user_id', userId).eq('profile_id', profileId).order('updated_at', { ascending: false }).limit(key ? 1000 : 30);
    if (key) query = query.eq('title_key', key);
    else query = query.eq('dismissed', false).or('media_type.eq.tv,completed.eq.false');
    if (selectedSeason !== undefined) query = query.eq('season', Number(selectedSeason));
    const { data, error } = await query;
    if (error) return send(res, 503, { error: 'Your watch log is temporarily unavailable. Try again.' });
    return send(res, 200, { entries: data || [] });
  }
  let record;
  try { record = watchingRecord(body); } catch (error) { return send(res, 400, { error: error.message }); }
  const { data, error } = await supabase.rpc('qwerty_save_watch_progress', {
    owner_id: userId, target_profile: profileId, target_key: body.key, target_season: record.season, target_episode: record.episode,
    snapshot: record.title, seconds: body.progressSeconds, duration: body.durationSeconds, is_completed: body.completed,
    is_dismissed: body.dismissed, event_source: body.source, expected_updated_at: record.expected
  });
  if (error) return send(res, 503, { error: 'Could not save this position. Try again.' });
  if (!data) return send(res, 409, { error: 'This title changed on another device. Reload the watch log, then retry.' });
  await supabase.from('qwerty_recommendation_cache').delete().eq('user_id', userId).eq('profile_id', profileId);
  return send(res, 200, { entry: data });
}
