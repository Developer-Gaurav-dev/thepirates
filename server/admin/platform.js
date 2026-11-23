import { requireAdmin, requireSameOrigin, send, supabase } from '../../server/auth.js';
import { auditAdmin, cleanMaintenance, loadMaintenance } from '../../server/platform.js';

export default async function handler(req, res) {
  if (!['GET', 'PUT'].includes(req.method)) return send(res, 405, { error: 'Method not allowed.' }, { Allow: 'GET, PUT' });
  if (req.method === 'PUT' && !requireSameOrigin(req, res)) return;
  const admin = await requireAdmin(req, res); if (!admin) return;
  try {
    if (req.method === 'GET') return send(res, 200, { maintenance: await loadMaintenance(supabase) });
    let maintenance;
    try { maintenance = cleanMaintenance(req.body?.maintenance); } catch (error) { return send(res, 400, { error: error.message }); }
    const { data, error } = await supabase.rpc('qwerty_set_platform_maintenance', { actor_id: admin.user.id, maintenance_settings: maintenance });
    if (error || !data) return send(res, 503, { error: 'Shipyard settings could not be saved. Apply the platform schema before using these controls.' });
    const auditWritten = await auditAdmin(supabase, admin, 'platform.maintenance.updated', 'maintenance', { enabled: maintenance.enabled, startsAt: maintenance.startsAt, endsAt: maintenance.endsAt });
    return send(res, 200, { maintenance: cleanMaintenance(data), auditWarning: auditWritten ? null : 'Settings saved, but the audit log is temporarily unavailable.' });
  } catch { return send(res, 503, { error: 'Shipyard settings are temporarily unavailable.' }); }
}
