export function trailerEmbed(video) {
  if (!video || video.site !== 'YouTube' || video.type !== 'Trailer' || typeof video.key !== 'string' || !/^[A-Za-z0-9_-]{11}$/.test(video.key)) return null;
  return `https://www.youtube-nocookie.com/embed/${video.key}?autoplay=0&playsinline=1&rel=0`;
}
