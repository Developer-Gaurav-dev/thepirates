import { createHmac } from 'node:crypto';
import { isIP } from 'node:net';

export function loginBuckets(req, username, secret) {
  // Vercel overwrites this header with the client address; do not trust a user-supplied forwarding chain.
  const forwarded = req.headers?.['x-vercel-forwarded-for'];
  const address = typeof forwarded === 'string' ? forwarded.split(',')[0].trim() : req.socket?.remoteAddress;
  const ip = isIP(address || '') ? address : 'unknown';
  return [`ip:${ip}`, `account:${username}`].map(value => createHmac('sha256', secret).update(value).digest('hex'));
}

export async function consumeLoginAttempt(db, req, username) {
  const { data, error } = await db.rpc('qwerty_consume_login_attempt', {
    bucket_keys: loginBuckets(req, username, process.env.SUPABASE_SERVICE_ROLE_KEY)
  });
  if (error || !data || typeof data.allowed !== 'boolean') throw new Error('Login protection unavailable');
  return data;
}
