import { activeProfile, requireAdmin, send, sessionFor, supabase } from '../lib/auth.js';

export default async function handler(req, res) {
  if (req.method === 'GET' && !req.query?.username) {
    const session = await sessionFor(req, res);
    if (!session) return send(res, 401, { error: 'Please log in.' });
    const profile = await activeProfile(session.user.id);
    if (!profile) return send(res, 403, { error: 'Account disabled.' });
    if (profile.role === 'admin') return send(res, 200, { unrestricted: true, rules: [] });
    const { data, error } = await supabase.from('qwerty_member_permissions')
      .select('rule_type, rule_value, effect').eq('user_id', session.user.id);
    if (error) return send(res, 500, { error: 'Could not load content permissions.' });
    return send(res, 200, { unrestricted: false, rules: data || [] });
  }

  const admin = await requireAdmin(req, res);
  if (!admin) return;
  const username = String(req.query?.username || req.body?.username || '').trim().toLowerCase();
  if (!username) return send(res, 400, { error: 'Provide a member Access ID.' });
  const { data: member, error: memberError } = await supabase.from('qwerty_members')
    .select('user_id, username, role').eq('username', username).maybeSingle();
  if (memberError || !member || member.role === 'admin')
    return send(res, 404, { error: 'Viewer account not found.' });

  if (req.method === 'GET') {
    const { data, error } = await supabase.from('qwerty_member_permissions')
      .select('id, rule_type, rule_value, effect').eq('user_id', member.user_id).order('id');
    if (error) return send(res, 500, { error: 'Could not load member permissions.' });
    return send(res, 200, { username, rules: data || [] });
  }

  if (req.method === 'PUT') {
    const rules = req.body?.rules;
    if (!Array.isArray(rules) || rules.length > 200)
      return send(res, 400, { error: 'Provide up to 200 permission rules.' });
    const allowedTypes = new Set(['title', 'media_type', 'genre']);
    const clean = [];
    for (const rule of rules) {
      if (!rule || !allowedTypes.has(rule.rule_type) ||
          typeof rule.rule_value !== 'string' || !rule.rule_value.trim() ||
          !['allow', 'deny'].includes(rule.effect))
        return send(res, 400, { error: 'Invalid permission rule.' });
      const value = rule.rule_value.trim();
      if (value.length > 120) return send(res, 400, { error: 'Permission value is too long.' });
      clean.push({ user_id: member.user_id, rule_type: rule.rule_type, rule_value: value, effect: rule.effect });
    }
    const { error: deleteError } = await supabase.from('qwerty_member_permissions')
      .delete().eq('user_id', member.user_id);
    if (deleteError) return send(res, 500, { error: 'Could not replace existing permissions.' });
    if (clean.length) {
      const { error: insertError } = await supabase.from('qwerty_member_permissions').insert(clean);
      if (insertError) return send(res, 500, { error: 'Could not save permissions.' });
    }
    return send(res, 200, { ok: true, count: clean.length });
  }
  return send(res, 405, { error: 'Method not allowed.' });
}
