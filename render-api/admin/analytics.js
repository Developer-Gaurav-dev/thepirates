import { requireAdmin, send, supabase } from '../../server/auth.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed.' }, { Allow: 'GET' });
  const admin = await requireAdmin(req, res);
  if (!admin) return;
  try {
    const [members, logins, viewing, profiles, watchlist, sessions] = await Promise.all([
      supabase.from('qwerty_members').select('user_id,username,role,active,created_at,last_seen,content_expires_at,content_settings').order('created_at', { ascending: false }),
      supabase.from('qwerty_login_events').select('id,user_id,username,logged_in_at,country,region,city,device_type,device_model,operating_system,browser,ip_masked').order('logged_in_at', { ascending: false }).limit(2000),
      supabase.from('qwerty_watch_activity_events').select('id,user_id,profile_id,title_key,title,active_seconds,recorded_at').order('recorded_at', { ascending: false }).limit(5000),
      supabase.from('qwerty_profiles').select('id,user_id,name,avatar,is_kids,created_at,updated_at,is_primary').order('created_at', { ascending: false }).limit(2000),
      supabase.from('qwerty_watchlist').select('user_id,profile_id,title_key,title,updated_at').order('updated_at', { ascending: false }).limit(5000),
      supabase.rpc('admin_list_member_sessions')
    ]);
    if (members.error || logins.error || viewing.error || profiles.error || watchlist.error || sessions.error)
      throw members.error || logins.error || viewing.error || profiles.error || watchlist.error || sessions.error;
    return send(res, 200, {
      members: members.data || [],
      logins: logins.data || [],
      viewing: viewing.data || [],
      profiles: profiles.data || [],
      watchlist: watchlist.data || [],
      sessions: sessions.data || [],
      generatedAt: new Date().toISOString(),
      limits: { loginEvents: 2000, viewingEvents: 5000, profiles: 2000, watchlist: 5000 }
    });
  } catch (error) {
    console.error('Admin analytics API error', error?.message || error);
    return send(res, 503, { error: 'Analytics are temporarily unavailable. Apply the user-intelligence SQL migration and retry.' });
  }
}
