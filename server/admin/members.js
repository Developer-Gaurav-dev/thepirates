import { requireAdmin, requireSameOrigin, send, supabase, validUsername } from '../../server/auth.js';
import { auditAdmin } from '../../server/platform.js';

export default async function handler(req, res) {
  if (!['GET', 'POST', 'PATCH'].includes(req.method)) return send(res, 405, { error: 'Method not allowed.' }, { Allow: 'GET, POST, PATCH' });
  if (req.method !== 'GET' && !requireSameOrigin(req, res)) return;
  const admin = await requireAdmin(req, res);
  if (!admin) return;
  try {
    if (req.method === 'GET') {
      const { data, error } = await supabase.from('qwerty_members')
        .select('username, role, active, created_at, last_seen').order('created_at', { ascending: false });
      if (error) return send(res, 500, { error: 'Could not load accounts.' });
      return send(res, 200, { members: data });
    }
    if (req.method === 'POST') {
      if (typeof req.body?.id !== 'string' || typeof req.body?.password !== 'string')
        return send(res, 400, { error: 'Provide an ID and password.' });
      const username = String(req.body?.id || '').trim().toLowerCase();
      const password = String(req.body?.password || '');
      if (!validUsername(username) || password.length < 12 || password.length > 128)
        return send(res, 400, { error: 'Use an ID of 3–32 letters/numbers and a password of 12–128 characters.' });
      const email = `${username.toLowerCase()}@login.qwerty.invalid`;
      const { data: created, error: createError } = await supabase.auth.admin.createUser({
        email, password, email_confirm: true, user_metadata: { qwerty_username: username }
      });
      if (createError || !created.user) return send(res, 409, { error: 'Could not create account. The ID may already exist.' });
      const { error: insertError } = await supabase.from('qwerty_members').insert({
        user_id: created.user.id, username, role: 'viewer', active: true
      });
      if (insertError) {
        const { error: cleanupError } = await supabase.auth.admin.deleteUser(created.user.id);
        return send(res, 500, { error: cleanupError
          ? 'Account setup failed. An incomplete Auth user may remain; check it before retrying.'
          : 'Account setup failed; no account was kept.' });
      }
      const auditWritten = await auditAdmin(supabase, admin, 'crew.account.created', username, { role: 'viewer' });
      return send(res, 201, { member: { username, role: 'viewer', active: true }, auditWarning: auditWritten ? null : 'Account created, but the audit log is temporarily unavailable.' });
    }
    if (req.method === 'PATCH') {
      if (typeof req.body?.id !== 'string') return send(res, 400, { error: 'Invalid account ID.' });
      const username = String(req.body?.id || '').trim().toLowerCase();
      const active = req.body?.active;
      const password = req.body?.password;
      if (!validUsername(username)) return send(res, 400, { error: 'Invalid account ID.' });
      const { data: member, error } = await supabase.from('qwerty_members')
        .select('user_id, username, role').eq('username', username).maybeSingle();
      if (error || !member || member.role === 'admin') return send(res, 404, { error: 'Account not found.' });
      if (typeof active === 'boolean') {
        const { error: updateError } = await supabase.from('qwerty_members').update({ active }).eq('user_id', member.user_id);
        if (updateError) return send(res, 500, { error: 'Could not update account.' });
      } else if (typeof password === 'string' && password.length >= 12 && password.length <= 128) {
        const { error: passwordError } = await supabase.auth.admin.updateUserById(member.user_id, { password });
        if (passwordError) return send(res, 500, { error: 'Could not reset password.' });
      } else return send(res, 400, { error: 'Provide active or a new password of 12–128 characters.' });
      const auditWritten = await auditAdmin(supabase, admin, typeof active === 'boolean' ? 'crew.access.updated' : 'crew.password.reset', username, typeof active === 'boolean' ? { active } : {});
      return send(res, 200, { ok: true, auditWarning: auditWritten ? null : 'Account updated, but the audit log is temporarily unavailable.' });
    }
    return send(res, 405, { error: 'Method not allowed.' });
  } catch {
    return send(res, 503, { error: 'Account service is temporarily unavailable. Try again shortly.' });
  }
}
