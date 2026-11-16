import { requireAdmin, send, supabase } from '../lib/auth.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const IST_OFFSET_MS = 330 * 60 * 1000;

function istDateKey(value) {
  return new Date(new Date(value).getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

export default async function handler(req, res) {
  const admin = await requireAdmin(req, res);
  if (!admin) return;
  if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed.' });

  const now = Date.now();
  const thirtyDaysAgo = new Date(now - 30 * DAY_MS).toISOString();
  const sevenDaysAgo = new Date(now - 7 * DAY_MS).toISOString();
  const [eventResult, memberResult] = await Promise.all([
    supabase.from('qwerty_analytics_events')
      .select('user_id, username, event_type, path, created_at')
      .gte('created_at', thirtyDaysAgo)
      .order('created_at', { ascending: false })
      .limit(20000),
    supabase.from('qwerty_members')
      .select('user_id, username, role, active, created_at, last_seen')
      .order('last_seen', { ascending: false, nullsFirst: false })
  ]);
  if (eventResult.error || memberResult.error)
    return send(res, 500, { error: 'Could not load analytics data.' });

  const events = eventResult.data || [];
  const members = memberResult.data || [];
  const sevenDayEvents = events.filter(event => new Date(event.created_at).getTime() >= now - 7 * DAY_MS);
  const istNow = new Date(now + IST_OFFSET_MS);
  const todayKey = istNow.toISOString().slice(0, 10);
  const todayStart = new Date(todayKey + 'T00:00:00+05:30').getTime();
  const dailyActive = new Set(events.filter(event => new Date(event.created_at).getTime() >= todayStart).map(event => event.user_id)).size;
  const monthlyActive = new Set(events.map(event => event.user_id)).size;
  const uniqueVisitors7d = new Set(sevenDayEvents.map(event => event.user_id)).size;
  const pageViews30d = events.filter(event => event.event_type === 'page_view').length;
  const pageViews7d = sevenDayEvents.filter(event => event.event_type === 'page_view').length;

  const hourlyTraffic = Array.from({ length: 24 }, (_, hour) => ({ hour: String(hour).padStart(2, '0') + ':00', views: 0 }));
  const dailyMap = new Map();
  const topPageMap = new Map();
  for (let offset = 6; offset >= 0; offset--) {
    const day = new Date(now - offset * DAY_MS);
    const key = istDateKey(day);
    dailyMap.set(key, { date: key, label: new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short' }).format(day), views: 0 });
  }
  for (const event of events) {
    if (event.event_type !== 'page_view') continue;
    const timestamp = new Date(event.created_at).getTime();
    if (timestamp >= now - 7 * DAY_MS) {
      const hour = new Date(timestamp + IST_OFFSET_MS).getUTCHours();
      hourlyTraffic[hour].views += 1;
      const key = istDateKey(timestamp);
      if (dailyMap.has(key)) dailyMap.get(key).views += 1;
    }
    if (timestamp >= now - 30 * DAY_MS) topPageMap.set(event.path, (topPageMap.get(event.path) || 0) + 1);
  }

  const onlineCutoff = now - 90 * 1000;
  const activityByUser = new Map();
  for (const event of events) {
    const previous = activityByUser.get(event.user_id);
    if (!previous || event.created_at > previous) activityByUser.set(event.user_id, event.created_at);
  }
  const accounts = members.map(member => ({
    user_id: member.user_id,
    username: member.username,
    role: member.role,
    active: member.active,
    last_seen: member.last_seen || activityByUser.get(member.user_id) || null,
    online: Boolean(member.active && member.last_seen && new Date(member.last_seen).getTime() >= onlineCutoff)
  })).sort((a, b) => (b.last_seen ? new Date(b.last_seen).getTime() : 0) - (a.last_seen ? new Date(a.last_seen).getTime() : 0));

  return send(res, 200, {
    generated_at: new Date(now).toISOString(),
    activeNow: accounts.filter(account => account.online).length,
    uniqueVisitors7d,
    pageViews7d,
    pageViews30d,
    dailyActive,
    monthlyActive,
    hourlyTraffic,
    dailyTraffic: [...dailyMap.values()],
    topPages: [...topPageMap.entries()].map(([path, views]) => ({ path, views })).sort((a, b) => b.views - a.views).slice(0, 8),
    accounts: accounts.slice(0, 30)
  });
}
