import { titleIdentity } from './identity.js';

const normal = value => String(value || '').trim().toLowerCase();
const moodGenres = {
  action:['action','action & adventure','adventure'],
  comedy:['comedy'],
  romance:['romance'],
  thriller:['thriller','mystery','crime'],
  scifi:['science fiction','sci-fi & fantasy','fantasy'],
  anime:['animation','anime'],
  family:['family','animation','adventure'],
  chill:['comedy','romance','family','music']
};

export function buildSpotlightSlides({ recommendations=[], catalogue=[], community=[], pinned=[], excluded=[], watched=[], mood='all', limit=12 }={}) {
  const key = item => titleIdentity(item) || '';
  const blocked = new Set(excluded.map(value=>String(value)));
  const watchedSet = new Set(watched.map(value=>String(value)));
  const pinnedSet = new Set(pinned.map(value=>String(value)));
  const communityByKey = new Map(community.map(item=>[key(item),item]).filter(([identity])=>identity));
  const preferred = [
    ...pinned.map(value=>catalogue.find(item=>String(item.tmdbId||item.id)===String(value))).filter(Boolean),
    ...recommendations,
    ...community,
    ...catalogue
  ];
  const unique = new Map();
  for (const item of preferred) {
    const identity = key(item);
    if (!identity || unique.has(identity)) continue;
    const id = String(item.tmdbId || item.id || '');
    if (blocked.has(id) || blocked.has(identity)) continue;
    if (Number(item.rating) > 0 && Number(item.rating) < 6.5) continue;
    const communityItem=communityByKey.get(identity);
    unique.set(identity, communityItem ? {...item,communityUsers:communityItem.communityUsers,communityPlays:communityItem.communityPlays} : item);
  }
  let items = [...unique.values()];
  const genres = moodGenres[normal(mood)];
  if (genres) {
    const matching = items.filter(item => (item.genres||[]).some(genre=>genres.includes(normal(genre))) || (mood==='anime' && item.type==='Anime'));
    items = matching;
  }
  const fresh = items.filter(item=>!watchedSet.has(key(item)) && !watchedSet.has(String(item.tmdbId||item.id)));
  // Prefer unseen titles; retain a fallback so an established profile never gets an empty hero.
  items = fresh.length >= Math.min(4,limit) ? fresh : [...fresh,...items.filter(item=>!fresh.includes(item))];
  // Curated admin pins always stay at the front, even when already watched.
  items.sort((a,b)=>{
    const ap=pinnedSet.has(String(a.tmdbId||a.id))?1:0;
    const bp=pinnedSet.has(String(b.tmdbId||b.id))?1:0;
    return bp-ap;
  });
  return items.slice(0,Math.max(1,Math.min(24,limit)));
}

export const SPOTLIGHT_MOODS = [
  {value:'all',label:'For You'},
  {value:'action',label:'Action'},
  {value:'comedy',label:'Comedy'},
  {value:'romance',label:'Romance'},
  {value:'thriller',label:'Thriller'},
  {value:'scifi',label:'Sci-Fi & Fantasy'},
  {value:'anime',label:'Anime'},
  {value:'family',label:'Family'},
  {value:'chill',label:'Easy Watch'}
];
