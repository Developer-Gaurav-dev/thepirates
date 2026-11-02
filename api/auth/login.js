import { supabase, send, setSessionCookies } from '../lib/auth.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed.' });
  const username = String(req.body?.id || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  if (!/^[a-zA-Z0-9._-]{3,32}$/.test(username) || password.length < 1 || password.length > 256)
    return send(res, 400, { error: 'Enter a valid ID and password.' });

  const { data: member, error: lookupError } = await supabase.from('qwerty_members')
    .select('user_id, username, role, active').eq('username', username).maybeSingle();
  if (lookupError || !member || !member.active) return send(res, 401, { error: 'Invalid ID or password.' });

  const email = `${username.toLowerCase()}@login.qwerty.invalid`;
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.session || data.user.id !== member.user_id)
    return send(res, 401, { error: 'Invalid ID or password.' });

  setSessionCookies(res, data.session);
  return send(res, 200, { user: { id: member.username, role: member.role } });
}
