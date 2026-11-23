export const MAX_EPISODE = 10000;

export function followingEpisode(season, episode, seasons = [], episodes = [], now = Date.now()) {
  if (!Number.isInteger(season) || season < 1 || !Number.isInteger(episode) || episode < 1 || episode > MAX_EPISODE) return null;
  const aired = item => !item.air_date || Date.parse(item.air_date) <= now;
  const available = episodes.filter(item => Number.isInteger(item.episode_number) && item.episode_number > episode && item.episode_number <= MAX_EPISODE && aired(item))
    .sort((a, b) => a.episode_number - b.episode_number);
  if (available.length) return { season, episode: available[0].episode_number };
  const current = seasons.find(item => item.season_number === season);
  if (!episodes.length && current?.episode_count > episode && episode < MAX_EPISODE) return { season, episode: episode + 1 };
  if (episodes.some(item => item.episode_number > episode)) return null;
  if (!episodes.length && (!current || current.episode_count !== episode)) return null;
  const next = seasons.filter(item => Number.isInteger(item.season_number) && item.season_number > season && item.season_number <= 99 && item.episode_count > 0 && aired(item))
    .sort((a, b) => a.season_number - b.season_number)[0];
  return next ? { season: next.season_number, episode: 1 } : null;
}
