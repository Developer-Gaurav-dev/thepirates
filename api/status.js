import { send, supabase } from '../server/auth.js';
import { platformStatus } from '../server/platform.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed.' }, { Allow: 'GET' });
  try { return send(res, 200, await platformStatus(supabase)); }
  catch { return send(res, 503, { error: 'Ship status is temporarily unavailable. Try again shortly.' }); }
}
