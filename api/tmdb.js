import { activeProfile, send, sessionFor } from './lib/auth.js';

const TMDB_BASE = 'https://api.themoviedb.org/3';
const ALLOWED_PATHS = [
  /^search\/(movie|tv)$/,
  /^discover\/(movie|tv)$/,
  /^(movie|tv)\/\d+$/,
  /^(movie|tv)\/\d+\/credits$/,
  /^tv\/\d+\/season\/\d+$/
];

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed.' });
  }

  const session = await sessionFor(req, res);
  if (!session) return send(res, 401, { error: 'Please log in.' });
  const profile = await activeProfile(session.user.id);
  if (!profile) return send(res, 403, { error: 'Account disabled.' });

  const token = process.env.TMDB_BEARER_TOKEN;
  if (!token) return res.status(503).json({ error: 'TMDb is not configured on the server.' });

  const rawPath = String(req.query?.path || '').replace(/^\/+|\/+$/g, '');
  if (!ALLOWED_PATHS.some(pattern => pattern.test(rawPath))) {
    return res.status(400).json({ error: 'Unsupported TMDb endpoint.' });
  }

  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(req.query || {})) {
    if (key === 'path' || typeof value !== 'string') continue;
    if (!['query', 'page', 'language', 'region', 'year', 'primary_release_year',
      'first_air_date_year', 'sort_by', 'with_genres', 'with_original_language', 'with_origin_country',
      'include_adult', 'append_to_response'].includes(key)) continue;
    params.set(key, value);
  }
  if (!params.has('language')) params.set('language', 'en-US');
  if (rawPath.startsWith('search/')) params.set('include_adult', 'false');

  try {
    const upstream = await fetch(`${TMDB_BASE}/${rawPath}?${params.toString()}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' }
    });
    const payload = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      console.error('TMDb request failed:', upstream.status, payload?.status_message);
      return res.status(upstream.status).json({ error: payload?.status_message || 'TMDb request failed.' });
    }
    res.setHeader('Cache-Control', 'private, max-age=300');
    return res.status(200).json(payload);
  } catch (error) {
    console.error('TMDb proxy error:', error);
    return res.status(502).json({ error: 'Could not reach TMDb.' });
  }
}
