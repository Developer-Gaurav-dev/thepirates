import { createAuthClient, supabase, send, setSessionCookies, requireSameOrigin } from '../../server/auth.js';
import { consumeLoginAttempt } from '../../server/login-limit.js';

function logAuth(event, details = {}) {
  // Never log passwords, cookies, access tokens, refresh tokens, or API keys.
  console.info('[QWERTY_AUTH]', JSON.stringify({
    event,
    timestamp: new Date().toISOString(),
    ...details
  }));
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed.' }, { Allow: 'POST' });
  if (!requireSameOrigin(req, res)) return;
  try {
    if (typeof req.body?.id !== 'string' || typeof req.body?.password !== 'string')
      return send(res, 400, { error: 'Enter a valid ID and password.' });
    const username = String(req.body?.id || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    if (!/^[a-zA-Z0-9._-]{3,32}$/.test(username) || password.length < 1 || password.length > 256)
      return send(res, 400, { error: 'Enter a valid ID and password.' });

    const limit = await consumeLoginAttempt(supabase, req, username);
    if (!limit.allowed) return send(res, 429, { error: 'Too many sign-in attempts. Try again in a few minutes.' }, {
      'Retry-After': String(Math.max(1, Math.min(900, Number(limit.retry_after) || 900)))
    });

    const { data: member, error: lookupError } = await supabase.from('qwerty_members')
      .select('user_id, username, role, active').eq('username', username).maybeSingle();

    if (lookupError) {
      logAuth('MEMBER_LOOKUP_ERROR', {
        errorCode: lookupError.code || null,
      });
      return send(res, 503, { error: 'Sign-in is temporarily unavailable. Try again shortly.' });
    }
    if (!member) {
      logAuth('LOGIN_REJECTED');
      return send(res, 401, { error: 'Invalid ID or password.' });
    }
    if (!member.active || !['admin', 'viewer'].includes(member.role)) {
      logAuth('LOGIN_REJECTED');
      return send(res, 401, { error: 'Invalid ID or password.' });
    }

    const email = `${username}@login.qwerty.invalid`;
    // Sign in with an isolated client; never mutate the service-role DB client's auth state.
    const authClient = createAuthClient();
    const { data, error } = await authClient.auth.signInWithPassword({ email, password });

    if (error) {
      logAuth('SUPABASE_AUTH_ERROR', {
        status: error.status || null,
        errorCode: error.code || null,
        errorName: error.name || null,
      });
      if (!error.status || error.status >= 500) return send(res, 503, { error: 'Sign-in is temporarily unavailable. Try again shortly.' });
      return send(res, 401, { error: 'Invalid ID or password.' });
    }
    if (!data.session || !data.user) {
      logAuth('SUPABASE_SESSION_MISSING', { hasUser: Boolean(data.user) });
      return send(res, 401, { error: 'Invalid ID or password.' });
    }
    if (data.user.id !== member.user_id) {
      logAuth('AUTH_USER_MISMATCH');
      return send(res, 401, { error: 'Invalid ID or password.' });
    }

    setSessionCookies(res, data.session);
    logAuth('LOGIN_SUCCESS');
    return send(res, 200, { user: { id: member.username, userId: member.user_id, role: member.role } });
  } catch (error) {
    logAuth('LOGIN_SERVICE_UNAVAILABLE', {
      errorName: error?.causeName || error?.name || null,
      errorCode: error?.causeCode || error?.code || null,
      errorStatus: error?.causeStatus || error?.status || null
    });
    return send(res, 503, { error: 'Sign-in is temporarily unavailable. Try again shortly.' });
  }
}
