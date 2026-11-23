import { requireActive, requireProfileAccess, requireSameOrigin, send, supabase } from '../server/auth.js';
import { cleanActivity } from '../server/analytics.js';
import { validRecordId } from '../server/platform.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed.' }, { Allow: 'POST' });
  if (!requireSameOrigin(req, res)) return;
  const session = await requireActive(req, res); if (!session) return;
  let event;
  try {
    if (!validRecordId(req.body?.profileId)) throw new Error('Choose a valid profile.');
    event = cleanActivity(req.body);
  } catch (error) { return send(res, 400, { error: error.message }); }
  if (!await requireProfileAccess(req, res, session.user.id, req.body.profileId)) return;
  try {
    const { data, error } = await supabase.rpc('qwerty_record_activity', { owner_id: session.user.id, selected_profile: req.body.profileId, event_kind: event.type, selected_title: event.titleKey, selected_media: event.mediaType, selected_server: event.server });
    if (error || typeof data !== 'boolean') return send(res, 503, { error: 'Activity logging is temporarily unavailable.' });
    if (!data) return send(res, 429, { error: 'Too many activity events. Try again shortly.' }, { 'Retry-After': '60' });
    return send(res, 201, { ok: true });
  } catch { return send(res, 503, { error: 'Activity logging is temporarily unavailable.' }); }
}
