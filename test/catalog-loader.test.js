import test from 'node:test';
import assert from 'node:assert/strict';
import { loadCatalogPages } from '../src/lib/catalog-loader.js';

test('catalogue publishes partial successes with at most four active requests', async () => {
  let active = 0, peak = 0;
  const seen = [];
  const jobs = Array.from({ length: 9 }, (_, i) => async () => {
    peak = Math.max(peak, ++active);
    await new Promise(resolve => setTimeout(resolve, 3));
    active--;
    if (i === 1) throw new Error('offline');
    return i;
  });
  await loadCatalogPages(jobs, item => seen.push(item), new AbortController().signal);
  assert.equal(peak, 4);
  assert.equal(seen.length, 8);
  assert.ok(seen.includes(8));
});

test('cancelled catalogue loads never start another job or publish stale pages', async () => {
  const controller = new AbortController();
  controller.abort();
  let calls = 0;
  await loadCatalogPages([async () => calls++], () => calls++, controller.signal);
  assert.equal(calls, 0);
});
