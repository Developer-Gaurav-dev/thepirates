import { requireAdmin, requireSameOrigin, send, supabase } from '../../server/auth.js';
import { announcementView, auditAdmin, cleanAnnouncement, validRecordId } from '../../server/platform.js';

const fields = 'id,title,body,severity,active,starts_at,ends_at,created_at,updated_at';
export default async function handler(req, res) {
  if (!['GET', 'POST', 'PATCH', 'DELETE'].includes(req.method)) return send(res, 405, { error: 'Method not allowed.' }, { Allow: 'GET, POST, PATCH, DELETE' });
  if (req.method !== 'GET' && !requireSameOrigin(req, res)) return;
  const admin = await requireAdmin(req, res); if (!admin) return;
  try {
    if (req.method === 'GET') {
      const { data, error } = await supabase.from('qwerty_announcements').select(fields).order('created_at', { ascending: false }).limit(100);
      if (error) throw error;
      return send(res, 200, { announcements: (data || []).map(announcementView) });
    }
    const id = req.body?.id;
    if (req.method !== 'POST' && !validRecordId(id)) return send(res, 400, { error: 'Choose a valid broadcast.' });
    if (req.method === 'DELETE') {
      const { data, error } = await supabase.from('qwerty_announcements').delete().eq('id', id).select('id').maybeSingle();
      if (error) throw error;
      if (!data) return send(res, 404, { error: 'Broadcast not found.' });
      const auditWritten = await auditAdmin(supabase, admin, 'platform.broadcast.deleted', id);
      return send(res, 200, { ok: true, auditWarning: auditWritten ? null : 'Broadcast removed, but the audit log is temporarily unavailable.' });
    }
    let row;
    try { row = cleanAnnouncement(req.body); } catch (error) { return send(res, 400, { error: error.message }); }
    row.updated_at = new Date().toISOString();
    const query = req.method === 'POST'
      ? supabase.from('qwerty_announcements').insert({ ...row, created_by: admin.user.id })
      : supabase.from('qwerty_announcements').update(row).eq('id', id);
    const { data, error } = await query.select(fields).maybeSingle();
    if (error) throw error;
    if (!data) return send(res, 404, { error: 'Broadcast not found.' });
    const auditWritten = await auditAdmin(supabase, admin, req.method === 'POST' ? 'platform.broadcast.created' : 'platform.broadcast.updated', data.id, { title: row.title, active: row.active, startsAt: row.starts_at, endsAt: row.ends_at });
    return send(res, req.method === 'POST' ? 201 : 200, { announcement: announcementView(data), auditWarning: auditWritten ? null : 'Broadcast saved, but the audit log is temporarily unavailable.' });
  } catch { return send(res, 503, { error: 'Broadcasts are temporarily unavailable. Apply the platform schema before using these controls.' }); }
}
