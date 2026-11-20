import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const config = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
const rules = config.headers || [];
const globalRule = rules.find(rule => rule.source === '/(.*)');
const headers = new Map((globalRule?.headers || []).map(header => [header.key.toLowerCase(), header.value]));

test('Vercel applies baseline browser security headers globally', () => {
  assert.ok(globalRule, 'global header rule must exist');
  assert.equal(headers.get('x-content-type-options'), 'nosniff');
  assert.equal(headers.get('x-frame-options'), 'DENY');
  assert.equal(headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
  assert.equal(headers.get('strict-transport-security'), 'max-age=31536000');
  assert.equal(headers.get('permissions-policy'), 'camera=(), microphone=(), geolocation=(), payment=()');
});
