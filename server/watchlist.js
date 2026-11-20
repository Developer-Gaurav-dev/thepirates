import { makeTitleSnapshot, titleIdentity } from '../src/lib/identity.js';

export function validWatchlistKey(key) {
  return typeof key === 'string' && /^(?:(?:movie|tv):(?:tmdb:[1-9]\d{0,11}|imdb:tt\d{6,12})|legacy:(?:[1-9]\d{0,11}|tt\d{6,12}))$/.test(key);
}

export function watchlistTitle(key, value) {
  if (value == null) return null;
  if (typeof value !== 'object' || Array.isArray(value) || !['movie', 'tv'].includes(value.mediaType)) throw new Error('Invalid title.');
  if (!key.startsWith('legacy:') && titleIdentity(value) !== key) throw new Error('Title does not match its key.');
  if (typeof value.name !== 'string' || !value.name.trim() || value.name.length > 300) throw new Error('Invalid title name.');
  const title = makeTitleSnapshot(value);
  for (const [field, item] of Object.entries(title)) {
    if (field === 'genres') {
      if (item.length > 30 || item.some(genre => typeof genre !== 'string' || genre.length > 100)) throw new Error('Invalid genres.');
    } else if (item !== null && typeof item !== 'string' && !(typeof item === 'number' && Number.isFinite(item))) {
      throw new Error('Invalid title field.');
    } else if (typeof item === 'string' && item.length > (field === 'overview' ? 6000 : 2000)) {
      throw new Error('Title field is too long.');
    }
  }
  for (const field of ['poster', 'backdrop']) {
    if (title[field] && !/^https:\/\/[^\s]+$/i.test(title[field])) throw new Error('Invalid image URL.');
  }
  if (JSON.stringify(title).length > 16000) throw new Error('Title is too large.');
  return title;
}

export async function handleWatchlist(req, res, dependencies) {
  const { requireActive, send, supabase } = dependencies;
  if (!['GET', 'PUT', 'DELETE'].includes(req.method)) return send(res, 405, { error: 'Method not allowed.' }, { Allow: 'GET, PUT, DELETE' });
  try {
    const session = await requireActive(req, res);
    if (!session) return;
    const userId = session.user.id;
    // The account hint only guards stale browser requests; session identity owns every query.
    if (req.headers['x-qwerty-account'] !== userId) return send(res, 409, { error: 'Your account changed. Reload your watchlist.' });
    const profileId = String(req.method === 'GET' ? req.query?.profileId || '' : (typeof req.body === 'string' ? (()=>{try{return JSON.parse(req.body).profileId}catch{return ''}})() : req.body?.profileId) || '');
    if (!profileId) return send(res,400,{error:'A profile is required.'});
    const {data:profile,error:profileError}=await supabase.from('qwerty_profiles').select('id').eq('id',profileId).eq('user_id',userId).maybeSingle();
    if(profileError) return send(res,503,{error:'Could not verify profile.'});
    if(!profile) return send(res,404,{error:'Profile not found.'});
    const checkProfileAccess = dependencies.requireProfileAccess || (await import('./auth.js')).requireProfileAccess;
    if (!await checkProfileAccess(req,res,userId,profileId)) return;
    if (req.method === 'GET') {
      const cursor = req.query?.after;
      if (cursor !== undefined && !validWatchlistKey(cursor)) return send(res, 400, { error: 'Invalid watchlist cursor.' });
      let query = supabase.from('qwerty_watchlist').select('title_key, title').eq('user_id', userId).eq('profile_id',profileId).order('title_key').limit(200);
      if (cursor) query = query.gt('title_key', cursor);
      const { data, error } = await query;
      if (error) return send(res, 503, { error: 'Watchlist is temporarily unavailable. Please retry.' });
      const entries = (data || []).map(row => ({ key: row.title_key, title: row.title }));
      return send(res, 200, { entries, nextCursor: entries.length === 200 ? entries.at(-1).key : null });
    }
    if (!String(req.headers['content-type'] || '').toLowerCase().startsWith('application/json')) return send(res, 415, { error: 'JSON content is required.' });
    let body;
    try { body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body; } catch { return send(res, 400, { error: 'Invalid JSON.' }); }
    if (!body || typeof body !== 'object' || Array.isArray(body) || !validWatchlistKey(body.key)) return send(res, 400, { error: 'Invalid watchlist key.' });
    if (req.method === 'DELETE') {
      const { error } = await supabase.from('qwerty_watchlist').delete().eq('user_id', userId).eq('profile_id',profileId).eq('title_key', body.key);
      return error ? send(res, 503, { error: 'Could not remove this title. Please retry.' }) : send(res, 200, { ok: true });
    }
    let title;
    try { title = watchlistTitle(body.key, body.title); } catch (error) { return send(res, 400, { error: error.message }); }
    const { error } = await supabase.from('qwerty_watchlist').upsert({ user_id: userId, profile_id:profileId, title_key: body.key, title, updated_at: new Date().toISOString() }, { onConflict: 'user_id,profile_id,title_key' });
    return error ? send(res, 503, { error: 'Could not save this title. Please retry.' }) : send(res, 200, { ok: true });
  } catch {
    return send(res, 503, { error: 'Watchlist is temporarily unavailable. Please retry.' });
  }
}
