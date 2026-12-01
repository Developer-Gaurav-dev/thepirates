import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSpotlightSlides } from '../src/lib/spotlight.js';

const title=(id,genres=['Drama'],rating='8.0')=>({id:String(id),tmdbId:String(id),mediaType:'movie',name:'Title '+id,genres,rating});

test('spotlight prefers unseen titles and avoids duplicates',()=>{
  const items=buildSpotlightSlides({catalogue:[title(1),title(2),title(2)],watched:['movie:tmdb:1']});
  assert.deepEqual(items.map(x=>x.tmdbId),['2']);
});
test('mood filters titles by matching genres',()=>{
  const items=buildSpotlightSlides({catalogue:[title(1,['Romance']),title(2,['Action'])],mood:'action'});
  assert.deepEqual(items.map(x=>x.tmdbId),['2']);
});
test('admin pins appear before other eligible titles and exclusions win',()=>{
  const items=buildSpotlightSlides({catalogue:[title(1),title(2),title(3)],pinned:['3'],excluded:['2']});
  assert.deepEqual(items.map(x=>x.tmdbId),['3','1']);
});
test('low-rated titles are filtered out',()=>{
  const items=buildSpotlightSlides({catalogue:[title(1,['Drama'],'5.9'),title(2)]});
  assert.deepEqual(items.map(x=>x.tmdbId),['2']);
});
