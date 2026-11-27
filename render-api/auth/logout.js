import { clearSessionCookies, requireSameOrigin, send, sessionFor, supabase } from '../../server/auth.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed.' }, { Allow: 'POST' });
  if (!requireSameOrigin(req, res)) return;
  try {
    const session = await sessionFor(req, res);
    if (session) {
      const { error } = await supabase.auth.admin.signOut(session.accessToken, 'local');
      if (error && error.status !== 401 && error.status !== 404) throw error;
    }
  } catch {
    clearSessionCookies(res);
    return send(res, 503, { error: 'Signed out on this device. Server session revocation could not be confirmed.' });
  }
  clearSessionCookies(res);
  return send(res, 200, { ok: true });
}
