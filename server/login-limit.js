import { createHmac } from 'node:crypto';
import { isIP } from 'node:net';

export function loginBuckets(req, username, secret) {
  // Vercel supplies its own client-IP header. On Render, use the right-most
  // address appended by the platform proxy, falling back to the socket peer.
  const vercelAddress = req.headers?.['x-vercel-forwarded-for'];
  const forwarded = req.headers?.['x-forwarded-for'];
  const address = typeof vercelAddress === 'string'
    ? vercelAddress.split(',')[0].trim()
    : typeof forwarded === 'string'
      ? forwarded.split(',').at(-1).trim()
      : req.socket?.remoteAddress;
  const ip = isIP(address || '') ? address : 'unknown';
  return [`ip:${ip}`, `account:${username}`].map(value => createHmac('sha256', secret).update(value).digest('hex'));
}

export async function consumeLoginAttempt(db, req, username) {
  const { data, error } = await db.rpc('qwerty_consume_login_attempt', {
    bucket_keys: loginBuckets(req, username, process.env.SUPABASE_SERVICE_ROLE_KEY)
  });
  if (error) {
    throw Object.assign(new Error('Login protection unavailable'), {
      causeCode: error.code || null,
      causeStatus: error.status || null,
      causeName: error.name || null
    });
  }
  if (!data || typeof data.allowed !== 'boolean') {
    throw Object.assign(new Error('Login protection returned an invalid response'), {
      causeCode: 'INVALID_RPC_RESPONSE'
    });
  }
  return data;
}
