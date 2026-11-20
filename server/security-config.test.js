import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const config = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
const rules = config.headers || [];
const globalRule = rules.find(rule => rule.source === '/(.*)');
const headers = new Map((globalRule?.headers || []).map(header => [header.key.toLowerCase(), header.value]));

test('Vercel preserves SPA routing and applies baseline browser security headers', () => {
  assert.ok(config.rewrites?.some(rule => rule.source === '/(.*)' && rule.destination === '/'),
    'SPA fallback rewrite must remain configured');
  assert.ok(globalRule, 'global header rule must exist');
  assert.match(headers.get('content-security-policy') || '', /frame-src https:\/\/nxsha\.space/);
  assert.match(headers.get('content-security-policy') || '', /object-src 'none'/);
  assert.equal(headers.get('x-content-type-options'), 'nosniff');
  assert.equal(headers.get('x-frame-options'), 'DENY');
  assert.equal(headers.get('referrer-policy'), 'no-referrer');
  assert.equal(headers.get('strict-transport-security'), 'max-age=31536000');
  assert.equal(headers.get('permissions-policy'), 'camera=(), microphone=(), geolocation=(), payment=()');
  assert.equal(headers.get('x-permitted-cross-domain-policies'), 'none');
});
