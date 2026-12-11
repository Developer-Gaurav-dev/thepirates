import { createAuthClient, supabase, send, setSessionCookies, requireSameOrigin } from '../../server/auth.js';
import { consumeLoginAttempt } from '../../server/login-limit.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed.' }, { Allow: 'POST' });
  if (!requireSameOrigin(req, res)) return;
  const username = String(req.body?.id || '').trim().toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!/^[a-z0-9._-]{3,32}$/.test(username) || password.length < 12 || password.length > 128) {
    return send(res, 400, { error: 'Use a 3–32 character username and a password of 12–128 characters.' });
  }

  let createdUserId = null;
  try {
    const limit = await consumeLoginAttempt(supabase, req, `signup:${username}`);
    if (!limit.allowed) {
      return send(res, 429, { error: 'Too many account creation attempts. Try again later.' }, {
        'Retry-After': String(Math.max(1, Math.min(900, Number(limit.retry_after) || 900)))
      });
    }

    const email = `${username}@login.qwerty.invalid`;
    const { data: created, error: createError } = await supabase.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { qwerty_username: username }
    });
    if (createError || !created?.user) {
      return send(res, 409, { error: 'Could not create this account. The username may already be taken.' });
    }
    createdUserId = created.user.id;

    const { error: insertError } = await supabase.from('qwerty_members').insert({
      user_id: createdUserId,
      username,
      role: 'viewer',
      active: true
    });
    if (insertError) {
      await supabase.auth.admin.deleteUser(createdUserId);
      createdUserId = null;
      return send(res, 409, { error: 'Could not finish account setup. Please try a different username.' });
    }

    const authClient = createAuthClient();
    const { data, error: signInError } = await authClient.auth.signInWithPassword({ email, password });
    if (signInError || !data?.session || !data?.user || data.user.id !== createdUserId) {
      await supabase.from('qwerty_members').delete().eq('user_id', createdUserId);
      await supabase.auth.admin.deleteUser(createdUserId);
      createdUserId = null;
      return send(res, 503, { error: 'Your account was created but automatic sign-in failed. Please log in.' });
    }

    setSessionCookies(res, data.session);
    return send(res, 201, { user: { id: username, userId: createdUserId, role: 'viewer' } });
  } catch (error) {
    if (createdUserId) {
      try {
        await supabase.from('qwerty_members').delete().eq('user_id', createdUserId);
        await supabase.auth.admin.deleteUser(createdUserId);
      } catch { /* Best-effort cleanup after an incomplete signup. */ }
    }
    console.error('[QWERTY_AUTH] Signup failed:', error?.code || error?.name || 'unknown');
    return send(res, 503, { error: 'Account creation is temporarily unavailable. Try again shortly.' });
  }
}
