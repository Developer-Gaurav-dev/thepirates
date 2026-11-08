import { requireActive, requireAdmin, requireSameOrigin, send, supabase, validUsername } from '../../server/auth.js';

export default async function handler(req, res) {
  if (!['GET', 'PUT'].includes(req.method)) return send(res, 405, { error: 'Method not allowed.' }, { Allow: 'GET, PUT' });
  if (req.method === 'PUT' && !requireSameOrigin(req, res)) return;
  try {
    if (req.method === 'GET' && !req.query?.username) {
      const session = await requireActive(req, res);
      if (!session) return;
      const { profile } = session;
      if (profile.role === 'admin') return send(res, 200, { unrestricted: true, rules: [] });
      const { data, error } = await supabase.from('qwerty_member_permissions')
        .select('rule_type, rule_value, effect').eq('user_id', session.user.id);
      if (error) return send(res, 500, { error: 'Could not load content permissions.' });
      return send(res, 200, { unrestricted: false, rules: data || [] });
    }

    const admin = await requireAdmin(req, res);
    if (!admin) return;
    const username = String(req.query?.username || req.body?.username || '').trim().toLowerCase();
    if (!validUsername(username)) return send(res, 400, { error: 'Provide a valid member Access ID.' });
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
        if (rule.rule_type === 'media_type' && !['movie', 'tv'].includes(value))
          return send(res, 400, { error: 'Invalid media type.' });
        if (rule.rule_type === 'title' && !/^(movie|tv):([1-9]\d{0,11}|tt\d{6,12})$/.test(value))
          return send(res, 400, { error: 'Invalid title ID.' });
        clean.push({ rule_type: rule.rule_type, rule_value: value, effect: rule.effect });
      }
      const { data: savedCount, error: replaceError } = await supabase.rpc('qwerty_replace_member_permissions', {
        actor_id: admin.user.id, member_id: member.user_id, new_rules: clean
      });
      if (replaceError) return send(res, 503, { error: 'Could not confirm saved permissions. Reload before retrying.' });
      return send(res, 200, { ok: true, count: savedCount });
    }
    return send(res, 405, { error: 'Method not allowed.' });
  } catch {
    return send(res, 503, { error: 'Permissions service is temporarily unavailable. Try again shortly.' });
  }
}
