import { createAuthClient, supabase, send, setSessionCookies, requireSameOrigin } from '../../server/auth.js';
import { consumeLoginAttempt } from '../../server/login-limit.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed.' }, { Allow: 'POST' });
  if (!requireSameOrigin(req, res)) return;
  try {
    if (typeof req.body?.id !== 'string' || typeof req.body?.password !== 'string') return send(res, 400, { error: 'Enter a valid ID and password.' });
    const username = req.body.id.trim().toLowerCase();
    const password = req.body.password;
    if (!/^[a-zA-Z0-9._-]{3,32}$/.test(username) || password.length < 1 || password.length > 256) return send(res, 400, { error: 'Enter a valid ID and password.' });
    const limit = await consumeLoginAttempt(supabase, req, username);
    if (!limit.allowed) return send(res, 429, { error: 'Too many sign-in attempts. Try again in a few minutes.' }, { 'Retry-After': String(Math.max(1, Math.min(900, Number(limit.retry_after) || 900))) });
    const { data: member, error: lookupError } = await supabase.from('qwerty_members').select('user_id, username, role, active').eq('username', username).maybeSingle();
    if (lookupError) return send(res, 503, { error: 'Sign-in is temporarily unavailable. Try again shortly.' });
    if (!member || !member.active || !['admin', 'viewer'].includes(member.role)) return send(res, 401, { error: 'Invalid ID or password.' });
    const authClient = createAuthClient();
    const { data, error } = await authClient.auth.signInWithPassword({ email: username + '@login.qwerty.invalid', password });
    if (error) {
      if (!error.status || error.status >= 500) return send(res, 503, { error: 'Sign-in is temporarily unavailable. Try again shortly.' });
      return send(res, 401, { error: 'Invalid ID or password.' });
    }
    if (!data.session || !data.user || data.user.id !== member.user_id) return send(res, 401, { error: 'Invalid ID or password.' });
    setSessionCookies(res, data.session);
    return send(res, 200, { user: { id: member.username, userId: member.user_id, role: member.role } });
  } catch {
    return send(res, 503, { error: 'Sign-in is temporarily unavailable. Try again shortly.' });
  }
}
