import { requireActive, requireSameOrigin, send, supabase, requireProfileAccess } from '../server/auth.js';
import { makeTitleSnapshot, titleIdentity } from '../src/lib/identity.js';

const validKey = key => typeof key === 'string' && /^(movie|tv):(tmdb:[1-9]\d{0,11}|imdb:tt\d{6,12})$/.test(key);
const clampSeconds = value => Math.max(0, Math.min(86400, Math.floor(Number(value) || 0)));

async function resolveProfile(req, res, userId, profileId) {
  if (typeof profileId !== 'string' || !profileId) {
    send(res, 400, { error: 'A profile is required.' });
    return false;
  }
  const { data: profile, error } = await supabase.from('qwerty_profiles')
    .select('id').eq('id', profileId).eq('user_id', userId).maybeSingle();
  if (error) throw error;
  if (!profile) {
    send(res, 404, { error: 'Profile not found.' });
    return false;
  }
  return requireProfileAccess(req, res, userId, profileId);
}

export default async function handler(req, res) {
  if (!['GET', 'POST', 'DELETE'].includes(req.method))
    return send(res, 405, { error: 'Method not allowed.' }, { Allow: 'GET, POST, DELETE' });
  if (req.method !== 'GET' && !requireSameOrigin(req, res)) return;
  const session = await requireActive(req, res);
  if (!session) return;
  const userId = session.user.id;

  try {
    if (req.method === 'GET') {
      const profileId = String(req.query?.profileId || '');
      if (!await resolveProfile(req, res, userId, profileId)) return;
      const { data, error } = await supabase.from('qwerty_watch_progress')
        .select('title_key,title,season,episode,progress_seconds,duration_seconds,completed,dismissed,source,updated_at')
        .eq('user_id', userId).eq('profile_id', profileId)
        .order('updated_at', { ascending: false }).limit(200);
      if (error) throw error;
      // Keep the latest episode per title in Continue Watching. The database
      // retains every episode row, so episode-level history is not discarded.
      const latest = new Map();
      for (const row of data || []) {
        if (!latest.has(row.title_key)) latest.set(row.title_key, row);
      }
      // Backfill legacy history for titles that predate qwerty_watch_progress.
      const { data: legacy, error: legacyError } = await supabase.from('qwerty_watch_history')
        .select('title_key,title,season,episode,progress_seconds,duration_seconds,completed,last_watched_at')
        .eq('user_id', userId).eq('profile_id', profileId)
        .order('last_watched_at', { ascending: false }).limit(200);
      if (legacyError) throw legacyError;
      for (const row of legacy || []) {
        if (!latest.has(row.title_key)) latest.set(row.title_key, {
          ...row, updated_at: row.last_watched_at, dismissed: false, source: 'legacy'
        });
      }
      return send(res, 200, { entries: [...latest.values()] });
    }

    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    if (!body || typeof body !== 'object' || Array.isArray(body))
      return send(res, 400, { error: 'Invalid request.' });
    if (!await resolveProfile(req, res, userId, body.profileId)) return;

    if (req.method === 'DELETE') {
      const { error: progressError } = await supabase.from('qwerty_watch_progress')
        .delete().eq('user_id', userId).eq('profile_id', body.profileId);
      if (progressError) throw progressError;
      const { error: historyError } = await supabase.from('qwerty_watch_history')
        .delete().eq('user_id', userId).eq('profile_id', body.profileId);
      if (historyError) throw historyError;
      await supabase.from('qwerty_recommendation_cache').delete()
        .eq('user_id', userId).eq('profile_id', body.profileId);
      return send(res, 200, { ok: true });
    }

    if (!validKey(body.key) || !body.title || typeof body.title !== 'object')
      return send(res, 400, { error: 'Invalid viewing record.' });
    const title = makeTitleSnapshot(body.title);
    if (titleIdentity(body.title) !== body.key)
      return send(res, 400, { error: 'Title identity does not match.' });
    const mediaType = title.mediaType;
    const season = mediaType === 'tv' ? Math.max(1, Math.min(1000, Math.floor(Number(body.season) || 1))) : 0;
    const episode = mediaType === 'tv' ? Math.max(1, Math.min(10000, Math.floor(Number(body.episode) || 1))) : 0;

    const { data: existing, error: existingError } = await supabase.from('qwerty_watch_progress')
      .select('progress_seconds,duration_seconds,completed,dismissed')
      .eq('user_id', userId).eq('profile_id', body.profileId).eq('title_key', body.key)
      .eq('season', season).eq('episode', episode).maybeSingle();
    if (existingError) throw existingError;

    const hasProgress = Object.prototype.hasOwnProperty.call(body, 'progressSeconds');
    const hasDuration = Object.prototype.hasOwnProperty.call(body, 'durationSeconds');
    const progressSeconds = hasProgress ? clampSeconds(body.progressSeconds) : (existing?.completed ? 0 : (existing?.progress_seconds || 0));
    const durationSeconds = hasDuration
      ? (body.durationSeconds == null ? null : Math.max(1, Math.min(86400, Math.floor(Number(body.durationSeconds) || 1))))
      : (existing?.duration_seconds ?? null);
    const completed = typeof body.completed === 'boolean' ? body.completed : false;
    const dismissed = typeof body.dismissed === 'boolean' ? body.dismissed : false;
    const source = body.source === 'provider' ? 'provider' : body.source === 'manual' ? 'manual' : (existing?.source || 'manual');
    const now = new Date().toISOString();

    const progressRecord = {
      user_id: userId, profile_id: body.profileId, title_key: body.key, title,
      season, episode, progress_seconds: progressSeconds, duration_seconds: durationSeconds,
      completed, dismissed, source, updated_at: now
    };
    const { error: progressError } = await supabase.from('qwerty_watch_progress')
      .upsert(progressRecord, { onConflict: 'user_id,profile_id,title_key,season,episode' });
    if (progressError) throw progressError;

    // Keep the legacy history feed in sync for recommendation ranking and
    // older clients, while the progress table remains the playback source.
    const historyRecord = {
      user_id: userId, profile_id: body.profileId, title_key: body.key, title,
      media_type: mediaType, season: mediaType === 'tv' ? season : null,
      episode: mediaType === 'tv' ? episode : null, progress_seconds: progressSeconds,
      duration_seconds: durationSeconds, completed, last_watched_at: now
    };
    const { data: priorHistory, error: historyLookupError } = await supabase.from('qwerty_watch_history')
      .select('id').eq('user_id', userId).eq('profile_id', body.profileId).eq('title_key', body.key)
      .order('last_watched_at', { ascending: false }).limit(1).maybeSingle();
    if (historyLookupError) throw historyLookupError;
    const historyWrite = priorHistory?.id
      ? await supabase.from('qwerty_watch_history').update(historyRecord).eq('id', priorHistory.id)
      : await supabase.from('qwerty_watch_history').insert(historyRecord);
    if (historyWrite.error) throw historyWrite.error;

    await supabase.from('qwerty_recommendation_cache').delete()
      .eq('user_id', userId).eq('profile_id', body.profileId);
    return send(res, 200, { ok: true, entry: progressRecord });
  } catch (error) {
    console.error('Watch progress API error', error);
    return send(res, 503, { error: 'Cloud Continue Watching is temporarily unavailable.' });
  }
}
