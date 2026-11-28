import { createAuthClient, supabase, send, setSessionCookies, requireSameOrigin } from '../../server/auth.js';
import { consumeLoginAttempt } from '../../server/login-limit.js';


function parseLoginDevice(userAgent = '') {
  const ua = String(userAgent);
  const deviceType = /iPad|Tablet/i.test(ua) ? 'Tablet' : /Mobile|Android|iPhone|iPod/i.test(ua) ? 'Mobile' : 'Desktop';
  let deviceModel = null;
  const androidModel = ua.match(/Android[^;)]*;\s*([^;)]+?)(?:\s+Build\/|\))/i);
  if (androidModel) deviceModel = androidModel[1].replace(/;.*$/, '').trim().slice(0, 80);
  else if (/iPhone/i.test(ua)) deviceModel = 'Apple iPhone';
  else if (/iPad/i.test(ua)) deviceModel = 'Apple iPad';
  else if (/Windows NT/i.test(ua)) deviceModel = 'Windows PC';
  else if (/Macintosh|Mac OS X/i.test(ua)) deviceModel = 'Mac';
  else if (/Linux/i.test(ua)) deviceModel = 'Linux device';

  const operatingSystem = /Windows NT 10/i.test(ua) ? 'Windows 10/11'
    : /Windows NT 6\.3/i.test(ua) ? 'Windows 8.1'
    : /Android ([0-9.]+)/i.exec(ua)?.[0]
    || (/iPhone|iPad|iPod/i.test(ua) ? 'iOS' : /Mac OS X/i.test(ua) ? 'macOS' : /Linux/i.test(ua) ? 'Linux' : 'Unknown');
  const browser = /Edg\//i.test(ua) ? 'Microsoft Edge'
    : /OPR\//i.test(ua) ? 'Opera'
    : /Firefox\//i.test(ua) ? 'Firefox'
    : /CriOS|Chrome\//i.test(ua) ? 'Chrome'
    : /Safari\//i.test(ua) ? 'Safari' : 'Unknown';
  return { device_type: deviceType, device_model: deviceModel, operating_system: operatingSystem, browser };
}
function maskIp(value = '') {
  const ip = String(value).split(',')[0].trim();
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(ip)) return ip.replace(/\.\d{1,3}$/, '.x');
  if (ip.includes(':')) return ip.split(':').slice(0, 3).join(':') + '::';
  return null;
}
function loginLocation(headers = {}) {
  const clean = value => typeof value === 'string' && value.length <= 100 ? value.trim() || null : null;
  return {
    country: clean(headers['x-vercel-ip-country'] || headers['cf-ipcountry']),
    region: clean(headers['x-vercel-ip-country-region']),
    city: clean(headers['x-vercel-ip-city'])
  };
}

function logAuth(event, details = {}) {
  // Never log passwords, cookies, access tokens, refresh tokens, or API keys.
  console.info('[QWERTY_AUTH]', JSON.stringify({
    event,
    timestamp: new Date().toISOString(),
    ...details
  }));
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed.' }, { Allow: 'POST' });
  if (!requireSameOrigin(req, res)) return;
  try {
    if (typeof req.body?.id !== 'string' || typeof req.body?.password !== 'string')
      return send(res, 400, { error: 'Enter a valid ID and password.' });
    const username = String(req.body?.id || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    if (!/^[a-zA-Z0-9._-]{3,32}$/.test(username) || password.length < 1 || password.length > 256)
      return send(res, 400, { error: 'Enter a valid ID and password.' });

    const limit = await consumeLoginAttempt(supabase, req, username);
    if (!limit.allowed) return send(res, 429, { error: 'Too many sign-in attempts. Try again in a few minutes.' }, {
      'Retry-After': String(Math.max(1, Math.min(900, Number(limit.retry_after) || 900)))
    });

    const { data: member, error: lookupError } = await supabase.from('qwerty_members')
      .select('user_id, username, role, active').eq('username', username).maybeSingle();

    if (lookupError) {
      logAuth('MEMBER_LOOKUP_ERROR', {
        errorCode: lookupError.code || null,
      });
      return send(res, 503, { error: 'Sign-in is temporarily unavailable. Try again shortly.' });
    }
    if (!member) {
      logAuth('LOGIN_REJECTED');
      return send(res, 401, { error: 'Invalid ID or password.' });
    }
    if (!member.active || !['admin', 'viewer'].includes(member.role)) {
      logAuth('LOGIN_REJECTED');
      return send(res, 401, { error: 'Invalid ID or password.' });
    }

    const email = `${username}@login.qwerty.invalid`;
    // Sign in with an isolated client; never mutate the service-role DB client's auth state.
    const authClient = createAuthClient();
    const { data, error } = await authClient.auth.signInWithPassword({ email, password });

    if (error) {
      logAuth('SUPABASE_AUTH_ERROR', {
        status: error.status || null,
        errorCode: error.code || null,
        errorName: error.name || null,
      });
      if (!error.status || error.status >= 500) return send(res, 503, { error: 'Sign-in is temporarily unavailable. Try again shortly.' });
      return send(res, 401, { error: 'Invalid ID or password.' });
    }
    if (!data.session || !data.user) {
      logAuth('SUPABASE_SESSION_MISSING', { hasUser: Boolean(data.user) });
      return send(res, 401, { error: 'Invalid ID or password.' });
    }
    if (data.user.id !== member.user_id) {
      logAuth('AUTH_USER_MISMATCH');
      return send(res, 401, { error: 'Invalid ID or password.' });
    }

    setSessionCookies(res, data.session);
    const device = parseLoginDevice(req.headers?.['user-agent']);
    const location = loginLocation(req.headers || {});
    const forwardedIp = req.headers?.['x-forwarded-for'] || req.headers?.['x-real-ip'] || '';
    // Analytics are best-effort: a telemetry outage must never invalidate authentication.
    try {
      const { error: telemetryError } = await supabase.from('qwerty_login_events').insert({
        user_id: member.user_id,
        username: member.username,
        ...location,
        ...device,
        ip_masked: maskIp(forwardedIp)
      });
      if (telemetryError) console.warn('[QWERTY_AUTH] Login telemetry was not stored:', telemetryError.message);
    } catch (telemetryFailure) {
      console.warn('[QWERTY_AUTH] Login telemetry failed; authentication continues:', telemetryFailure?.message || 'unknown error');
    }
    logAuth('LOGIN_SUCCESS');
    return send(res, 200, { user: { id: member.username, userId: member.user_id, role: member.role } });
  } catch (error) {
    logAuth('LOGIN_SERVICE_UNAVAILABLE', {
      errorName: error?.causeName || error?.name || null,
      errorCode: error?.causeCode || error?.code || null,
      errorStatus: error?.causeStatus || error?.status || null
    });
    return send(res, 503, { error: 'Sign-in is temporarily unavailable. Try again shortly.' });
  }
}
