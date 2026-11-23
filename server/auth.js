import { createClient } from '@supabase/supabase-js';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { loadMaintenance } from './platform.js';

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
  const cookies = Object.create(null);
  for (const part of String(req.headers?.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i < 1) continue;
    const key = part.slice(0, i).trim();
    try { cookies[key] = decodeURIComponent(part.slice(i + 1).trim()); }
    catch { /* Ignore malformed cookies rather than breaking every authenticated route. */ }
  }
  return cookies;
}

export function requireSameOrigin(req, res) {
  const origin = req.headers?.origin;
  let matches = !origin;
  if (origin) {
    try {
      const parsed = new globalThis.URL(origin);
      const protocol = req.headers['x-forwarded-proto'] || (req.socket?.encrypted ? 'https' : process.env.VERCEL ? 'https' : 'http');
      matches = parsed.host === req.headers.host && parsed.protocol === `${protocol}:`;
    } catch { matches = false; }
  }
  if (!matches || req.headers?.['sec-fetch-site'] === 'cross-site') {
    send(res, 403, { error: 'This request must come from GRAND LINE.' });
    return false;
  }
  return true;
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
  if (!cookies.qwerty_at && !cookies.qwerty_rt) return null;
  const authClient = createAuthClient();
  if (cookies.qwerty_at) {
    const { data, error } = await authClient.auth.getUser(cookies.qwerty_at);
    if (!error && data?.user) return { user: data.user, accessToken: cookies.qwerty_at };
    if (error && (!error.status || error.status >= 500)) throw new Error('Authentication service unavailable');
  }
  if (!cookies.qwerty_rt) { clearSessionCookies(res); return null; }
  const { data, error: refreshError } = await authClient.auth.refreshSession({ refresh_token: cookies.qwerty_rt });
  if (refreshError && (!refreshError.status || refreshError.status >= 500)) throw new Error('Authentication service unavailable');
  if (refreshError || !data?.session || !data.user) { clearSessionCookies(res); return null; }
  setSessionCookies(res, data.session);
  return { user: data.user, accessToken: data.session.access_token };
}

export async function activeProfile(userId) {
  const { data, error } = await supabase.from('qwerty_members')
    .select('user_id, username, role, active').eq('user_id', userId).maybeSingle();
  if (error) throw new Error('Account service unavailable');
  if (!data || !data.active || !['admin', 'viewer'].includes(data.role)) return null;
  return data;
}

export async function requireActive(req, res) {
  try {
    const session = await sessionFor(req, res);
    if (!session) { send(res, 401, { error: 'Please log in.' }); return null; }
    const profile = await activeProfile(session.user.id);
    if (!profile) { clearSessionCookies(res); send(res, 403, { error: 'Account is disabled or not provisioned.' }); return null; }
    return { ...session, profile };
  } catch {
    send(res, 503, { error: 'Account service is temporarily unavailable. Try again shortly.' });
    return null;
  }
}

export async function requireAdmin(req, res) {
  const active = await requireActive(req, res);
  if (!active) return null;
  if (active.profile.role !== 'admin') { send(res, 403, { error: 'Admin access required.' }); return null; }
  return active;
}

export async function requireViewing(req, res) {
  const active = await requireActive(req, res);
  if (!active || active.profile.role === 'admin') return active;
  try {
    const maintenance = await loadMaintenance(supabase);
    if (maintenance.active) {
      send(res, 503, { code: 'MAINTENANCE', error: maintenance.message, reopensAt: maintenance.endsAt });
      return null;
    }
    return active;
  } catch {
    send(res, 503, { error: 'Could not check viewing availability. Try again shortly.' });
    return null;
  }
}

export function validUsername(value) {
  return typeof value === 'string' && /^[a-zA-Z0-9._-]{3,32}$/.test(value);
}


// A short-lived proof that a password-protected profile was unlocked.
// The service-role key is server-only and is already required by this module.
function profilePasswordFingerprint(userId, profileId, passwordHash) {
  return createHmac('sha256', KEY).update(JSON.stringify(['profile-password', userId, profileId, passwordHash])).digest('base64url');
}

export function createProfileAccessToken(userId, profileId, passwordHash = null) {
  const payload = Buffer.from(JSON.stringify({ userId, profileId, passwordFingerprint: profilePasswordFingerprint(userId, profileId, passwordHash), expiresAt: Date.now() + 12 * 60 * 60 * 1000 })).toString('base64url');
  const signature = createHmac('sha256', KEY).update(payload).digest('base64url');
  return `${payload}.${signature}`;
}

function validProfileAccessToken(token, userId, profileId, passwordHash) {
  if (typeof token !== 'string' || token.length > 2048) return false;
  const [payload, signature, extra] = token.split('.');
  if (!payload || !signature || extra) return false;
  const expected = createHmac('sha256', KEY).update(payload).digest();
  let supplied;
  try { supplied = Buffer.from(signature, 'base64url'); } catch { return false; }
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return false;
  try {
    const value = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return value.userId === userId && value.profileId === profileId && value.passwordFingerprint === profilePasswordFingerprint(userId, profileId, passwordHash) && Number(value.expiresAt) > Date.now();
  } catch { return false; }
}

export async function requireProfileAccess(req, res, userId, profileId) {
  const { data, error } = await supabase.from('qwerty_profiles')
    .select('id,password_hash').eq('id', profileId).eq('user_id', userId).maybeSingle();
  if (error) { send(res, 503, { error: 'Could not verify profile access.' }); return false; }
  if (!data) { send(res, 404, { error: 'Profile not found.' }); return false; }
  if (!validProfileAccessToken(req.headers?.['x-profile-access'], userId, profileId, data.password_hash || null)) {
    send(res, 423, { error: 'Unlock this profile to continue.' });
    return false;
  }
  return true;
}
