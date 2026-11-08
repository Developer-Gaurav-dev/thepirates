import test from 'node:test';
import assert from 'node:assert/strict';
import { canViewTitle } from '../src/lib/permissions.js';

test('saved snapshots and history use the same deny-first content rules as discovery', () => {
  const title = { mediaType: 'movie', tmdbId: 550, genres: ['Drama'] };
  const allow = { rule_type: 'genre', rule_value: 'drama', effect: 'allow' };
  const deny = { rule_type: 'title', rule_value: 'movie:550', effect: 'deny' };
  assert.equal(canViewTitle(title, null), false);
  assert.equal(canViewTitle(title, { rules: [allow] }), true);
  assert.equal(canViewTitle(title, { rules: [allow, deny] }), false);
  assert.equal(canViewTitle(title, { unrestricted: true }), true);
  assert.equal(canViewTitle({ ...title, mediaType: 'tv' }, { rules: [{ ...allow, rule_type: 'title', rule_value: 'movie:550' }] }), false);
});
