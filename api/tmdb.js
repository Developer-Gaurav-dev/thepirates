import { requireViewing as requireActive, send } from '../server/auth.js';
import { tmdbQuery } from '../server/tmdb-query.js';

const TMDB_BASE = 'https://api.themoviedb.org/3';
export default async function handler(req, res) {
  if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed.' }, { Allow: 'GET' });

  const session = await requireActive(req, res);
  if (!session) return;

  const token = process.env.TMDB_BEARER_TOKEN;
  if (!token) return send(res, 503, { error: 'The catalogue is temporarily unavailable. Try again later.' });

  let path, params;
  try { ({ path, params } = tmdbQuery(req.query)); }
  catch (error) {
    return send(res, 400, { error: error.message });
  }

  try {
    const upstream = await fetch(`${TMDB_BASE}/${path}?${params.toString()}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(10000)
    });
    if (!upstream.ok) {
      if (upstream.status === 404) return send(res, 404, { error: 'Title not found.' });
      if (upstream.status === 429) return send(res, 429, { error: 'The catalogue is busy. Try again shortly.' }, { 'Retry-After': '30' });
      return send(res, 502, { error: 'The catalogue could not load. Try again shortly.' });
    }
    const payload = await upstream.json();
    if (!payload || typeof payload !== 'object' || (/^(search|discover)\//.test(path) && !Array.isArray(payload.results))) throw new Error('Invalid catalogue response');
    return send(res, 200, payload);
  } catch {
    return send(res, 502, { error: 'The catalogue could not be reached. Try again shortly.' });
  }
}
