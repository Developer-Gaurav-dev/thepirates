import { requireAdmin, send, supabase } from '../../server/auth.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed.' }, { Allow: 'GET' });
  const admin = await requireAdmin(req, res);
  if (!admin) return;
  try {
    const [members, logins, viewing] = await Promise.all([
      supabase.from('qwerty_members').select('user_id,username,role,active,created_at,last_seen').order('created_at', { ascending: false }),
      supabase.from('qwerty_login_events').select('id,user_id,username,logged_in_at,country,region,city,device_type,device_model,operating_system,browser,ip_masked').order('logged_in_at', { ascending: false }).limit(2000),
      supabase.from('qwerty_watch_activity_events').select('id,user_id,profile_id,title_key,title,active_seconds,recorded_at').order('recorded_at', { ascending: false }).limit(5000)
    ]);
    if (members.error || logins.error || viewing.error) throw members.error || logins.error || viewing.error;
    return send(res, 200, {
      members: members.data || [],
      logins: logins.data || [],
      viewing: viewing.data || [],
      generatedAt: new Date().toISOString(),
      limits: { loginEvents: 2000, viewingEvents: 5000 }
    });
  } catch (error) {
    console.error('Admin analytics API error', error?.message || error);
    return send(res, 503, { error: 'Analytics are temporarily unavailable. Apply the user-intelligence SQL migration and retry.' });
  }
}
