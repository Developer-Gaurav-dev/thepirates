import { requireActive, requireProfileAccess, requireSameOrigin, send, supabase } from '../server/auth.js';
import { cleanProfilePreferences, DEFAULT_PROFILE_PREFERENCES } from '../src/lib/profile-preferences.js';

export default async function handler(req, res) {
  if (!['GET', 'PUT'].includes(req.method)) return send(res, 405, { error: 'Method not allowed.' }, { Allow: 'GET, PUT' });
  if (req.method === 'PUT' && !requireSameOrigin(req, res)) return;
  const session = await requireActive(req, res);
  if (!session) return;
  let body = req.body;
  if (req.method === 'PUT') {
    try { if (typeof body === 'string') body = JSON.parse(body); }
    catch { return send(res, 400, { error: 'Invalid preferences request.' }); }
    if (!body || typeof body !== 'object' || Array.isArray(body)) return send(res, 400, { error: 'Invalid preferences request.' });
  }
  const profileId = req.method === 'GET' ? req.query?.profileId : body.profileId;
  if (typeof profileId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(profileId))
    return send(res, 400, { error: 'Choose a valid profile.' });
  if (!await requireProfileAccess(req, res, session.user.id, profileId)) return;
  try {
    if (req.method === 'GET') {
      const { data, error } = await supabase.from('qwerty_profiles').select('preferences').eq('user_id', session.user.id).eq('id', profileId).maybeSingle();
      if (error) throw error;
      if (!data) return send(res, 404, { error: 'Profile not found.' });
      return send(res, 200, { preferences: cleanProfilePreferences(data.preferences || DEFAULT_PROFILE_PREFERENCES) });
    }
    let preferences;
    try { preferences = cleanProfilePreferences(body.preferences); }
    catch (error) { return send(res, 400, { error: error.message }); }
    const { data, error } = await supabase.from('qwerty_profiles').update({ preferences, updated_at: new Date().toISOString() })
      .eq('user_id', session.user.id).eq('id', profileId).select('id').maybeSingle();
    if (error) throw error;
    if (!data) return send(res, 404, { error: 'Profile not found.' });
    const { error: cacheError } = await supabase.from('qwerty_recommendation_cache').delete().eq('user_id', session.user.id).eq('profile_id', profileId);
    if (cacheError) return send(res, 503, { error: 'Your preferences were saved, but recommendations could not refresh. Retry the save.' });
    return send(res, 200, { preferences });
  } catch {
    return send(res, 503, { error: 'Profile preferences are temporarily unavailable. Try again shortly.' });
  }
}
