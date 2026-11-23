import test from 'node:test';
import assert from 'node:assert/strict';
import { followingEpisode } from '../src/lib/episodes.js';

test('next episode follows actual guides and crosses only known aired seasons', () => {
  const seasons = [{ season_number: 2, episode_count: 2, air_date: '2020-01-01' }, { season_number: 1, episode_count: 3 }];
  assert.deepEqual(followingEpisode(1, 1, seasons, [{ episode_number: 3 }, { episode_number: 2 }]), { season: 1, episode: 2 });
  assert.deepEqual(followingEpisode(1, 3, seasons, [{ episode_number: 1 }, { episode_number: 3 }]), { season: 2, episode: 1 });
  assert.equal(followingEpisode(2, 2, seasons, [{ episode_number: 2 }]), null);
  assert.deepEqual(followingEpisode(1, 1, seasons), { season: 1, episode: 2 });
});

test('automatic next does not invent missing guides or jump over unreleased episodes', () => {
  const seasons = [{ season_number: 1, episode_count: 2 }, { season_number: 2, episode_count: 4 }];
  const now = Date.parse('2026-11-23');
  assert.equal(followingEpisode(1, 1, seasons, [{ episode_number: 1 }, { episode_number: 2, air_date: '2027-01-01' }], now), null);
  assert.equal(followingEpisode(1, 1, [], []), null);
  assert.equal(followingEpisode(0, 1, seasons), null);
  assert.equal(followingEpisode(1, 2, [{ season_number: 2, episode_count: 4, air_date: '2027-01-01' }], [{ episode_number: 2 }], now), null);
});
