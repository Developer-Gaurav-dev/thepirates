import test from 'node:test';
import assert from 'node:assert/strict';
import { tmdbQuery } from './tmdb-query.js';

test('allows movie and TV video metadata for trailer previews',()=>{
  assert.equal(tmdbQuery({path:'movie/550/videos'}).path,'movie/550/videos');
  assert.equal(tmdbQuery({path:'tv/94605/videos'}).path,'tv/94605/videos');
});
test('continues to reject unsupported TMDb paths',()=>{
  assert.throws(()=>tmdbQuery({path:'movie/550/account_states'}),/Unsupported catalogue endpoint/);
});
