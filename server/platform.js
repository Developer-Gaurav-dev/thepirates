const defaultMaintenance = () => ({ enabled: false, message: '', startsAt: null, endsAt: null, active: false, configured: true });
export const validRecordId = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

function scheduledDate(value) {
  if (value == null || value === '') return null;
  if (typeof value !== 'string' || value.length > 40 || Number.isNaN(Date.parse(value))) throw new Error('Use a valid scheduled date.');
  return new Date(value).toISOString();
}
export function scheduledActive(enabled, startsAt, endsAt, now = Date.now()) {
  return Boolean(enabled && (!startsAt || Date.parse(startsAt) <= now) && (!endsAt || Date.parse(endsAt) > now));
}
export function cleanMaintenance(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || typeof value.enabled !== 'boolean') throw new Error('Choose whether maintenance is enabled.');
  if (typeof value.message !== 'string' || value.message.length > 300 || (value.enabled && !value.message.trim())) throw new Error('Maintenance needs a message of up to 300 characters.');
  const startsAt = scheduledDate(value.startsAt), endsAt = scheduledDate(value.endsAt);
  if (startsAt && endsAt && endsAt <= startsAt) throw new Error('Maintenance must end after it starts.');
  return { enabled: value.enabled, message: value.message.trim(), startsAt, endsAt };
}
export function cleanAnnouncement(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Provide a broadcast.');
  if (typeof value.title !== 'string' || !value.title.trim() || value.title.length > 100 || typeof value.message !== 'string' || !value.message.trim() || value.message.length > 1000) throw new Error('Use a title of up to 100 characters and a message of up to 1,000 characters.');
  if (!['info', 'warning', 'success'].includes(value.severity) || typeof value.active !== 'boolean') throw new Error('Choose a broadcast type and visibility.');
  const startsAt = scheduledDate(value.startsAt), endsAt = scheduledDate(value.endsAt);
  if (startsAt && endsAt && endsAt <= startsAt) throw new Error('A broadcast must end after it starts.');
  return { title: value.title.trim(), body: value.message.trim(), severity: value.severity, active: value.active, starts_at: startsAt, ends_at: endsAt };
}
export function announcementView(row) {
  return { id: row.id, title: row.title, message: row.body, severity: row.severity, active: row.active, startsAt: row.starts_at, endsAt: row.ends_at, createdAt: row.created_at, updatedAt: row.updated_at };
}
function missingTable(error) { return ['42P01', 'PGRST205'].includes(error?.code); }
export async function loadMaintenance(db, now = Date.now()) {
  const { data, error } = await db.from('qwerty_platform_config').select('settings').eq('id', true).maybeSingle();
  if (missingTable(error)) return { ...defaultMaintenance(), configured: false };
  if (error) throw new Error('Shipyard settings are temporarily unavailable.');
  if (!data) return defaultMaintenance();
  const settings = data.settings || {};
  const value = cleanMaintenance(settings.maintenance || { enabled: settings.maintenanceMode === true, message: typeof settings.maintenanceMessage === 'string' ? settings.maintenanceMessage : 'Grand Line is in the shipyard. The captain will reopen boarding shortly.', startsAt: null, endsAt: null });
  return { ...value, active: scheduledActive(value.enabled, value.startsAt, value.endsAt, now), configured: true };
}
export async function platformStatus(db, now = Date.now()) {
  const instant = new Date(now).toISOString();
  const [maintenance, broadcasts] = await Promise.all([
    loadMaintenance(db, now),
    db.from('qwerty_announcements').select('id,title,body,severity,active,starts_at,ends_at,created_at,updated_at').eq('active', true)
      .or(`starts_at.is.null,starts_at.lte.${instant}`).or(`ends_at.is.null,ends_at.gt.${instant}`).order('created_at', { ascending: false }).limit(5)
  ]);
  if (broadcasts.error && !missingTable(broadcasts.error)) throw new Error('Broadcasts are temporarily unavailable.');
  return { maintenance, announcements: (broadcasts.data || []).filter(row => scheduledActive(row.active, row.starts_at, row.ends_at, now)).map(announcementView) };
}
export async function auditAdmin(db, admin, action, target, details = {}) {
  try {
    const { error } = await db.from('qwerty_audit_logs').insert({ actor_id: admin.user.id, actor_username: admin.profile.username, action, target, details });
    if (!error) return true;
  } catch { /* A saved action must not be presented as failed when only its audit write failed. */ }
  console.warn('Admin audit unavailable', { action });
  return false;
}
