import test from 'node:test';
import assert from 'node:assert/strict';
import { followingEpisode } from '../src/lib/episodes.js';

test('next episode crosses 999 for long-running shows without exceeding storage capacity', () => {
  const seasons = [{ season_number: 23, episode_count: 1168 }];
  assert.deepEqual(followingEpisode(23, 999, seasons, [{ episode_number: 1000 }]), { season: 23, episode: 1000 });
  assert.deepEqual(followingEpisode(23, 1167, seasons, [{ episode_number: 1168 }]), { season: 23, episode: 1168 });
  assert.equal(followingEpisode(23, 10000, [{ season_number: 23, episode_count: 10001 }]), null);
});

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
