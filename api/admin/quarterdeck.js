import { requireAdmin, send, supabase } from '../lib/auth.js';

async function audit(admin, action, target = '', details = {}) {
  await supabase.from('qwerty_audit_logs').insert({
    actor_id: admin.user.id,
    actor_username: admin.profile.username,
    action, target, details
  });
}

export default async function handler(req, res) {
  const admin = await requireAdmin(req, res);
  if (!admin) return;

  if (req.method === 'GET') {
    const [config, announcements, collections, logs, members, permissions] = await Promise.all([
      supabase.from('qwerty_platform_config').select('settings, updated_at').eq('id', true).maybeSingle(),
      supabase.from('qwerty_announcements').select('id,title,body,active,starts_at,ends_at,created_at').order('created_at', { ascending: false }).limit(50),
      supabase.from('qwerty_collections').select('id,name,description,items,active,created_at,updated_at').order('created_at', { ascending: false }).limit(100),
      supabase.from('qwerty_audit_logs').select('id,actor_username,action,target,details,created_at').order('created_at', { ascending: false }).limit(100),
      supabase.from('qwerty_members').select('username,role,active,last_seen,created_at'),
      supabase.from('qwerty_member_permissions').select('id,user_id,rule_type,rule_value,effect')
    ]);
    const errors = [config.error, announcements.error, collections.error, logs.error, members.error, permissions.error].filter(Boolean);
    if (errors.length) return send(res, 500, { error: 'Quarterdeck data is unavailable. Run supabase/quarterdeck.sql in Supabase SQL Editor first.' });
    return send(res, 200, {
      settings: config.data?.settings || { maintenanceMode: false, registrationEnabled: false, homepageNotice: '' },
      settingsUpdatedAt: config.data?.updated_at || null,
      announcements: announcements.data || [],
      collections: collections.data || [],
      auditLogs: logs.data || [],
      members: members.data || [],
      permissions: permissions.data || [],
      health: { database: 'ok', tmdbConfigured: Boolean(process.env.TMDB_BEARER_TOKEN), runtime: 'Vercel Functions' }
    });
  }

  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed.' });
  const action = String(req.body?.action || '');

  if (action === 'settings') {
    const input = req.body?.settings || {};
    const settings = {
      maintenanceMode: input.maintenanceMode === true,
      registrationEnabled: input.registrationEnabled === true,
      homepageNotice: String(input.homepageNotice || '').trim().slice(0, 240)
    };
    const { error } = await supabase.from('qwerty_platform_config').upsert({
      id: true, settings, updated_at: new Date().toISOString(), updated_by: admin.user.id
    }, { onConflict: 'id' });
    if (error) return send(res, 500, { error: 'Could not save platform settings.' });
    await audit(admin, 'platform.settings.updated', 'platform', settings);
    return send(res, 200, { ok: true, settings });
  }

  if (action === 'announcement.create') {
    const title = String(req.body?.title || '').trim();
    const body = String(req.body?.body || '').trim();
    if (!title || !body || title.length > 100 || body.length > 1000)
      return send(res, 400, { error: 'Provide a title (max 100 chars) and message (max 1000 chars).' });
    const { data, error } = await supabase.from('qwerty_announcements').insert({
      title, body, active: true, created_by: admin.user.id
    }).select('id,title,body,active,created_at').single();
    if (error) return send(res, 500, { error: 'Could not publish announcement.' });
    await audit(admin, 'announcement.created', title);
    return send(res, 201, { announcement: data });
  }

  if (action === 'announcement.toggle') {
    const id = String(req.body?.id || '');
    const active = req.body?.active === true;
    const { data, error } = await supabase.from('qwerty_announcements').update({ active }).eq('id', id).select('id,title,active').maybeSingle();
    if (error || !data) return send(res, 404, { error: 'Announcement not found.' });
    await audit(admin, active ? 'announcement.enabled' : 'announcement.disabled', data.title);
    return send(res, 200, { ok: true });
  }

  if (action === 'collection.create') {
    const name = String(req.body?.name || '').trim();
    const description = String(req.body?.description || '').trim();
    if (!name || name.length > 80 || description.length > 300)
      return send(res, 400, { error: 'Collection name is required (max 80 chars); description max 300 chars.' });
    const { data, error } = await supabase.from('qwerty_collections').insert({
      name, description, items: [], active: true, created_by: admin.user.id
    }).select('id,name,description,items,active,created_at').single();
    if (error) return send(res, 500, { error: 'Could not create collection.' });
    await audit(admin, 'collection.created', name);
    return send(res, 201, { collection: data });
  }

  if (action === 'collection.toggle') {
    const id = String(req.body?.id || '');
    const active = req.body?.active === true;
    const { data, error } = await supabase.from('qwerty_collections').update({ active, updated_at: new Date().toISOString() }).eq('id', id).select('id,name').maybeSingle();
    if (error || !data) return send(res, 404, { error: 'Collection not found.' });
    await audit(admin, active ? 'collection.enabled' : 'collection.hidden', data.name);
    return send(res, 200, { ok: true });
  }

  return send(res, 400, { error: 'Unknown Quarterdeck action.' });
}
