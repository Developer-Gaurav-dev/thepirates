import { createAuthClient, supabase, send, setSessionCookies } from '../lib/auth.js';

function logAuth(event, details = {}) {
  // Never log passwords, cookies, access tokens, refresh tokens, or API keys.
  console.info('[QWERTY_AUTH]', JSON.stringify({
    event,
    timestamp: new Date().toISOString(),
    ...details
  }));
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed.' });
  const username = String(req.body?.id || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  if (!/^[a-zA-Z0-9._-]{3,32}$/.test(username) || password.length < 1 || password.length > 256)
    return send(res, 400, { error: 'Enter a valid ID and password.' });

  const { data: member, error: lookupError } = await supabase.from('qwerty_members')
    .select('user_id, username, role, active').eq('username', username).maybeSingle();

  if (lookupError) {
    logAuth('MEMBER_LOOKUP_ERROR', {
      username,
      errorCode: lookupError.code || null,
      errorMessage: lookupError.message || null
    });
    return send(res, 401, { error: 'Invalid ID or password.' });
  }
  if (!member) {
    logAuth('MEMBER_NOT_FOUND', { username });
    return send(res, 401, { error: 'Invalid ID or password.' });
  }
  if (!member.active) {
    logAuth('ACCOUNT_INACTIVE', { username });
    return send(res, 401, { error: 'Invalid ID or password.' });
  }

  const email = `${username}@login.qwerty.invalid`;
  // Sign in with an isolated client; never mutate the service-role DB client's auth state.
  const authClient = createAuthClient();
  const { data, error } = await authClient.auth.signInWithPassword({ email, password });

  if (error) {
    logAuth('SUPABASE_AUTH_ERROR', {
      username,
      status: error.status || null,
      errorCode: error.code || null,
      errorName: error.name || null,
      errorMessage: error.message || null
    });
    return send(res, 401, { error: 'Invalid ID or password.' });
  }
  if (!data.session || !data.user) {
    logAuth('SUPABASE_SESSION_MISSING', { username, hasUser: Boolean(data.user) });
    return send(res, 401, { error: 'Invalid ID or password.' });
  }
  if (data.user.id !== member.user_id) {
    logAuth('AUTH_USER_MISMATCH', { username });
    return send(res, 401, { error: 'Invalid ID or password.' });
  }

  setSessionCookies(res, data.session);
  logAuth('LOGIN_SUCCESS', { username, role: member.role });
  return send(res, 200, { user: { id: member.username, role: member.role } });
}
