import { titleIdentity } from './identity.js';

// 999,999 is an application capacity target, not a claim about source availability.
export const CATALOGUE_TARGET = 999_999;
export const CATALOGUE_PAGE_SIZE = 20;

export function nextCatalogOffset(currentOffset, returnedCount, pageSize = CATALOGUE_PAGE_SIZE) {
  const offset = Number.isSafeInteger(Number(currentOffset)) && Number(currentOffset) >= 0 ? Number(currentOffset) : 0;
  const count = Number.isSafeInteger(Number(returnedCount)) && Number(returnedCount) >= 0 ? Number(returnedCount) : 0;
  const size = Number.isSafeInteger(Number(pageSize)) && Number(pageSize) > 0 ? Number(pageSize) : CATALOGUE_PAGE_SIZE;
  return Math.min(CATALOGUE_TARGET, offset + count || offset + size);
}

export function hasCatalogueCapacity(currentCount, target = CATALOGUE_TARGET) {
  const count = Number(currentCount);
  const cap = Number(target);
  return Number.isFinite(count) && Number.isFinite(cap) && count >= 0 && cap > 0 && count < cap;
}

export function mergeCatalogPage(existing = [], incoming = [], target = CATALOGUE_TARGET) {
  const map = new Map();
  for (const title of [...(Array.isArray(existing) ? existing : []), ...(Array.isArray(incoming) ? incoming : [])]) {
    if (!title || typeof title !== 'object') continue;
    const identity = titleIdentity(title);
    if (!identity) continue;
    if (!map.has(identity) && map.size < target) map.set(identity, title);
  }
  return [...map.values()];
}
