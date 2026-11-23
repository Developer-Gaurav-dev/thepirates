export function focusPoster(event) {
  if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
  const poster = event.target;
  if (!poster.matches('.q-card-poster')) return;
  const area = poster.closest('main');
  if (!area) return;
  const origin = poster.getBoundingClientRect(), horizontal = ['ArrowLeft', 'ArrowRight'].includes(event.key);
  const direction = ['ArrowLeft', 'ArrowUp'].includes(event.key) ? -1 : 1;
  const center = rect => [rect.left + rect.width / 2, rect.top + rect.height / 2];
  const [x, y] = center(origin);
  const candidates = [...area.querySelectorAll('.q-card-poster')].filter(item => item !== poster).map(item => {
    const rect = item.getBoundingClientRect(), [cx, cy] = center(rect);
    const forward = direction * (horizontal ? cx - x : cy - y), cross = Math.abs(horizontal ? cy - y : cx - x);
    return { item, rect, forward, cross };
  }).filter(candidate => candidate.forward > 2 && candidate.rect.width > 0 && (horizontal || (candidate.rect.left < poster.ownerDocument.defaultView.innerWidth && candidate.rect.right > 0)) && (!horizontal || candidate.cross < origin.height / 2))
    .sort((a, b) => a.forward + a.cross * 2 - b.forward - b.cross * 2);
  if (!candidates.length) return;
  event.preventDefault(); candidates[0].item.focus(); candidates[0].item.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'auto' });
}
