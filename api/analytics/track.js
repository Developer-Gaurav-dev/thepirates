import { activeProfile, send, sessionFor, supabase } from '../lib/auth.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed.' });
  const session = await sessionFor(req, res);
  if (!session) return send(res, 401, { error: 'Please log in.' });
  const member = await activeProfile(session.user.id);
  if (!member) return send(res, 403, { error: 'Account is disabled or not provisioned.' });

  const eventType = String(req.body?.event_type || '');
  const rawPath = String(req.body?.path || '/').split('?')[0];
  if (eventType !== 'page_view' || !rawPath.startsWith('/') || rawPath.length > 180)
    return send(res, 400, { error: 'Invalid analytics event.' });

  const { error } = await supabase.from('qwerty_analytics_events').insert({
    user_id: session.user.id,
    username: member.username,
    event_type: eventType,
    path: rawPath
  });
  if (error) return send(res, 500, { error: 'Could not record analytics event.' });

  // Keep account presence fresh even if a browser temporarily misses the auth heartbeat.
  await supabase.from('qwerty_members')
    .update({ last_seen: new Date().toISOString() }).eq('user_id', session.user.id);
  return send(res, 202, { ok: true });
}
