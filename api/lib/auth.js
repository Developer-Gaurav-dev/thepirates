import { createClient } from '@supabase/supabase-js';

const URL = process.env.SUPABASE_URL;
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!URL || !KEY) throw new Error('Missing Supabase server environment variables');

// Keep this client exclusively for privileged database operations.
// Never use its Auth methods to sign users in or refresh their sessions.
export const supabase = createClient(URL, KEY, {
  auth: { autoRefreshToken: false, persistSession: false }
});

// Auth operations get an isolated client per request so a user's session
// can never replace the service-role authorization on the database client.
export function createAuthClient() {
  return createClient(URL, KEY, {
    auth: { autoRefreshToken: false, persistSession: false }
  });
}

export function send(res, status, body, headers = {}) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  for (const [key, value] of Object.entries(headers)) res.setHeader(key, value);
  return res.status(status).json(body);
}

export function parseCookies(req) {
  return Object.fromEntries(String(req.headers.cookie || '').split(';').map(part => {
    const i = part.indexOf('=');
    return i < 0 ? ['', ''] : [part.slice(0, i).trim(), decodeURIComponent(part.slice(i + 1).trim())];
  }).filter(([k]) => k));
}

const cookieBase = 'Path=/; HttpOnly; Secure; SameSite=Strict';
export function setSessionCookies(res, session) {
  res.setHeader('Set-Cookie', [
    `qwerty_at=${encodeURIComponent(session.access_token)}; ${cookieBase}; Max-Age=${Math.max(0, session.expires_in || 3600)}`,
    `qwerty_rt=${encodeURIComponent(session.refresh_token)}; ${cookieBase}; Max-Age=2592000`
  ]);
}
export function clearSessionCookies(res) {
  res.setHeader('Set-Cookie', [
    `qwerty_at=; ${cookieBase}; Max-Age=0`,
    `qwerty_rt=; ${cookieBase}; Max-Age=0`
  ]);
}

export async function sessionFor(req, res) {
  const cookies = parseCookies(req);
  if (!cookies.qwerty_at) return null;
  const authClient = createAuthClient();
  let { data: { user }, error } = await authClient.auth.getUser(cookies.qwerty_at);
  if (!error && user) return { user, accessToken: cookies.qwerty_at };
  if (!cookies.qwerty_rt) return null;
  const { data, error: refreshError } = await authClient.auth.refreshSession({ refresh_token: cookies.qwerty_rt });
  if (refreshError || !data.session) return null;
  setSessionCookies(res, data.session);
  return { user: data.user, accessToken: data.session.access_token };
}

export async function activeProfile(userId) {
  const { data, error } = await supabase.from('qwerty_members')
    .select('user_id, username, role, active').eq('user_id', userId).maybeSingle();
  if (error || !data || !data.active) return null;
  return data;
}

export async function requireAdmin(req, res) {
  const session = await sessionFor(req, res);
  if (!session) { send(res, 401, { error: 'Please log in.' }); return null; }
  const profile = await activeProfile(session.user.id);
  if (!profile) { send(res, 403, { error: 'Account is disabled or not provisioned.' }); return null; }
  if (profile.role !== 'admin') { send(res, 403, { error: 'Admin access required.' }); return null; }
  return { ...session, profile };
}

export function validUsername(value) {
  return typeof value === 'string' && /^[a-zA-Z0-9._-]{3,32}$/.test(value);
}
