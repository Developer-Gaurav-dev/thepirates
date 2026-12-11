import { createServer as createHttpServer } from 'node:http';

export const API_ROUTES = Object.freeze({
  '/api/auth/login': '../render-api/auth/login.js',
  '/api/auth/signup': '../render-api/auth/signup.js',
  '/api/auth/logout': '../render-api/auth/logout.js',
  '/api/auth/me': '../render-api/auth/me.js',
  '/api/auth/permissions': '../render-api/auth/permissions.js',
  '/api/admin/audit': '../render-api/admin/audit.js',
  '/api/admin/collections': '../render-api/admin/collections.js',
  '/api/admin/content': '../render-api/admin/content.js',
  '/api/admin/members': '../render-api/admin/members.js',
  '/api/admin/analytics': '../render-api/admin/analytics.js',
  '/api/watch-activity': '../render-api/watch-activity.js',
  '/api/profiles': '../render-api/profiles.js',
  '/api/tmdb': '../render-api/tmdb.js',
  '/api/watch-history': '../render-api/watch-history.js',
  '/api/spotlight-config': '../render-api/spotlight-config.js',
  '/api/community-spotlight': '../render-api/community-spotlight.js',
  '/api/watch-progress': '../render-api/watch-progress.js',
  '/api/watchlist': '../render-api/watchlist.js'
});

export function queryFromUrl(requestUrl = '/') {
  const parsed = new URL(requestUrl, 'http://localhost');
  const query = Object.create(null);
  for (const [key, value] of parsed.searchParams) {
    if (Object.prototype.hasOwnProperty.call(query, key)) {
      query[key] = Array.isArray(query[key]) ? [...query[key], value] : [query[key], value];
    } else {
      query[key] = value;
    }
  }
  return { pathname: parsed.pathname, query };
}

async function readJsonBody(req) {
  if (req.method === 'GET' || req.method === 'HEAD') return undefined;
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 1024 * 1024) throw Object.assign(new Error('Request body is too large.'), { statusCode: 413 });
    chunks.push(chunk);
  }
  if (!size) return undefined;
  const contentType = String(req.headers['content-type'] || '').toLowerCase();
  if (!contentType.includes('application/json')) {
    throw Object.assign(new Error('JSON content is required.'), { statusCode: 415 });
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw Object.assign(new Error('Invalid JSON.'), { statusCode: 400 });
  }
}

function addResponseHelpers(res) {
  res.status = status => {
    res.statusCode = status;
    return res;
  };
  res.json = body => {
    if (!res.headersSent) res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(body));
    return res;
  };
  return res;
}

export function createRenderServer() {
  return createHttpServer(async (req, rawRes) => {
    const res = addResponseHelpers(rawRes);
    const { pathname, query } = queryFromUrl(req.url || '/');

    if (pathname === '/healthz') {
      if (req.method === 'HEAD') {
        const body = JSON.stringify({ ok: true, service: 'thepirates' });
        res.status(200);
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Content-Length', Buffer.byteLength(body));
        return res.end();
      }
      if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed.' });
      return res.status(200).json({ ok: true, service: 'thepirates' });
    }

    const routePath = API_ROUTES[pathname];
    if (!routePath) return res.status(404).json({ error: 'Not found.' });

    try {
      req.query = query;
      req.body = await readJsonBody(req);
      const route = await import(routePath);
      await route.default(req, res);
      if (!res.writableEnded) res.end();
    } catch (error) {
      const status = Number(error?.statusCode) || 503;
      if (!res.headersSent) {
        res.status(status).json({
          error: status === 503
            ? 'The API service is temporarily unavailable. Try again shortly.'
            : error.message
        });
      } else if (!res.writableEnded) {
        res.end();
      }
      if (status === 503) console.error('[GRAND_LINE_API] Route failed:', pathname, error?.message || 'unknown error');
    }
  });
}

if (process.env.NODE_ENV !== 'test' && process.argv[1] && process.argv[1].endsWith('/render-entry.js')) {
  const port = Number(process.env.PORT) || 10000;
  createRenderServer().listen(port, '0.0.0.0', () => {
    console.info(`[GRAND_LINE_API] thepirates listening on port ${port}`);
  });
}
