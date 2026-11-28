import { randomUUID } from 'node:crypto';
import { requireActive, requireSameOrigin, send, supabase, requireProfileAccess } from '../server/auth.js';
import { makeTitleSnapshot, titleIdentity } from '../src/lib/identity.js';

const validKey = key => typeof key === 'string' && /^(movie|tv):(tmdb:[1-9]\\d{0,11}|imdb:tt\\d{6,12})$/.test(key);

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed.' }, { Allow: 'POST' });
  if (!requireSameOrigin(req, res)) return;
  const session = await requireActive(req, res);
  if (!session) return;
  try {
    const body = req.body || {};
    if (!body || typeof body !== 'object' || Array.isArray(body) ||
        typeof body.profileId !== 'string' || !validKey(body.key) ||
        !body.title || typeof body.title !== 'object') {
      return send(res, 400, { error: 'Invalid viewing heartbeat.' });
    }
    const seconds = Math.floor(Number(body.activeSeconds));
    if (!Number.isInteger(seconds) || seconds < 1 || seconds > 45)
      return send(res, 400, { error: 'Heartbeat duration must be between 1 and 45 seconds.' });
    const { data: profile, error: profileError } = await supabase.from('qwerty_profiles')
      .select('id').eq('id', body.profileId).eq('user_id', session.user.id).maybeSingle();
    if (profileError) throw profileError;
    if (!profile) return send(res, 404, { error: 'Profile not found.' });
    if (!await requireProfileAccess(req, res, session.user.id, body.profileId)) return;
    const title = makeTitleSnapshot(body.title);
    if (titleIdentity(body.title) !== body.key) return send(res, 400, { error: 'Title identity does not match.' });
    const { error } = await supabase.from('qwerty_watch_activity_events').insert({
      id: typeof body.eventId === 'string' && /^[0-9a-f-]{36}$/i.test(body.eventId) ? body.eventId : randomUUID(),
      user_id: session.user.id,
      profile_id: body.profileId,
      title_key: body.key,
      title,
      active_seconds: seconds
    });
    if (error && error.code !== '23505') throw error;
    return send(res, 200, { ok: true });
  } catch (error) {
    console.error('Viewing heartbeat failed', error?.message || error);
    return send(res, 503, { error: 'Viewing activity could not be recorded.' });
  }
}
