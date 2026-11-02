import { activeProfile, send, sessionFor } from '../lib/auth.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed.' });
  const session = await sessionFor(req, res);
  if (!session) return send(res, 401, { user: null });
  const profile = await activeProfile(session.user.id);
  if (!profile) return send(res, 403, { user: null, error: 'Account disabled.' });
  // The authenticated client polls this endpoint every 30 seconds as its presence heartbeat.
  await (await import('../lib/auth.js')).supabase.from('qwerty_members')
    .update({ last_seen: new Date().toISOString() }).eq('user_id', session.user.id);
  return send(res, 200, { user: { id: profile.username, role: profile.role } });
}
