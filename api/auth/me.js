import { requireActive, send, supabase } from '../../server/auth.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed.' }, { Allow: 'GET' });
  const session = await requireActive(req, res);
  if (!session) return;
  const { profile } = session;
  // The authenticated client polls this endpoint every 30 seconds as its presence heartbeat.
  try {
    await supabase.from('qwerty_members')
      .update({ last_seen: new Date().toISOString() }).eq('user_id', session.user.id);
  } catch { /* Presence must not invalidate an otherwise verified session. */ }
  return send(res, 200, { user: { id: profile.username, userId: profile.user_id, role: profile.role } });
}
