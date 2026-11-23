import { requireAdmin, send, supabase } from '../../server/auth.js';
import { summarizeActivity } from '../../server/analytics.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed.' }, { Allow: 'GET' });
  const admin = await requireAdmin(req, res); if (!admin) return;
  if (req.query?.days !== undefined && !['7', '30'].includes(req.query.days)) return send(res, 400, { error: 'Choose a 7 or 30 day voyage.' });
  const days = Number(req.query?.days || 7), since = new Date(Date.now() - days * 86400000).toISOString();
  try {
    const [events, members, enabled, online, active] = await Promise.all([
      supabase.from('qwerty_analytics_events').select('event_type,title_key,media_type,server,created_at', { count: 'exact' }).gte('created_at', since).order('created_at', { ascending: false }).limit(5000),
      supabase.from('qwerty_members').select('user_id', { count: 'exact', head: true }),
      supabase.from('qwerty_members').select('user_id', { count: 'exact', head: true }).eq('active', true),
      supabase.from('qwerty_members').select('user_id', { count: 'exact', head: true }).eq('active', true).gte('last_seen', new Date(Date.now() - 90000).toISOString()),
      supabase.from('qwerty_members').select('user_id', { count: 'exact', head: true }).gte('last_seen', since)
    ]);
    if ([events, members, enabled, online, active].some(result => result.error)) throw new Error('Analytics query unavailable');
    const rows = events.data || [], result = summarizeActivity(rows);
    return send(res, 200, { ...result, days, since, sample: { rows: rows.length, total: events.count ?? rows.length, limited: (events.count ?? rows.length) > rows.length }, accounts: { total: members.count || 0, enabled: enabled.count || 0, online: online.count || 0, active: active.count || 0 } });
  } catch { return send(res, 503, { error: 'Voyage reports are temporarily unavailable. Apply the platform schema before viewing analytics.' }); }
}
