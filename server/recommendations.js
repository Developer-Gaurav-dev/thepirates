const TMDB_BASE = 'https://api.themoviedb.org/3';
const TMDB_IMAGE = 'https://image.tmdb.org/t/p/w500';

export const CACHE_TTL_MS = 4 * 60 * 60 * 1000;
const GENRE_IDS = {
  12:'Adventure',14:'Fantasy',16:'Animation',18:'Drama',27:'Horror',28:'Action',
  35:'Comedy',36:'History',37:'Western',53:'Thriller',80:'Crime',99:'Documentary',
  878:'Science Fiction',9648:'Mystery',10402:'Music',10749:'Romance',10751:'Family',
  10752:'War',10759:'Action & Adventure',10765:'Sci-Fi & Fantasy',10766:'Soap',
  10768:'War & Politics'
};
const GENRE_NAMES = Object.fromEntries(Object.entries(GENRE_IDS).map(([id,name])=>[name.toLowerCase(),Number(id)]));

export function titleKey(mediaType,id) {
  return (mediaType === 'tv' ? 'tv' : 'movie') + ':tmdb:' + String(id);
}

function cleanTitle(item, mediaType) {
  const id = Number(item?.id);
  const name = mediaType === 'tv' ? item?.name : item?.title;
  if (!Number.isSafeInteger(id) || id < 1 || typeof name !== 'string' || !name.trim() || item.adult === true) return null;
  const date = mediaType === 'tv' ? item.first_air_date : item.release_date;
  const genres = Array.isArray(item.genre_ids) ? item.genre_ids.map(value=>GENRE_IDS[value]).filter(Boolean) : [];
  const poster = item.poster_path ? TMDB_IMAGE + item.poster_path : '';
  return {
    id:String(id), tmdbId:String(id), imdbId:null, name:name.trim(),
    year:date ? Number(String(date).slice(0,4)) || '—' : '—',
    releaseDate:date || '', mediaType, type:mediaType === 'tv' ? 'TV Show' : 'Movie',
    genres, genre:genres[0] || 'Explore', language:String(item.original_language || ''),
    country:Array.isArray(item.origin_country) ? item.origin_country.join(',').toLowerCase() : '',
    rating:Number(item.vote_average || 0).toFixed(1), voteCount:Number(item.vote_count || 0),
    popularity:Number(item.popularity || 0), poster,
    backdrop:item.backdrop_path ? 'https://image.tmdb.org/t/p/w1280' + item.backdrop_path : poster,
    overview:String(item.overview || ''), tagline:'DISCOVER YOUR NEXT FAVOURITE'
  };
}

export function buildTaste(history, feedback, preferences = {}) {
  const genre = new Map(), language = new Map(), positiveKeys = new Set();
  const watchedKeys = new Set(), completedKeys = new Set();
  const add = (map,key,amount) => { if(key) map.set(key,(map.get(key)||0)+amount); };
  for (const value of Array.isArray(preferences.genres) ? preferences.genres.slice(0, 8) : []) add(genre, String(value).toLowerCase(), 3);
  for (const value of Array.isArray(preferences.languages) ? preferences.languages.slice(0, 6) : []) add(language, String(value).toLowerCase(), 1.5);
  const now = Date.now();
  for (const row of history || []) {
    const title = row.title || {};
    if (!row.title_key) continue;
    watchedKeys.add(row.title_key);
    if (title.tmdbId) watchedKeys.add(titleKey(row.media_type || title.mediaType,title.tmdbId));
    if (row.completed) completedKeys.add(row.title_key);
    const ageDays = Math.max(0,(now-new Date(row.last_watched_at || now).getTime())/86400000);
    const recency = Math.max(.25,Math.exp(-ageDays/90));
    const completion = row.completed ? 1.25 : .8;
    const weight = recency * completion;
    for (const value of Array.isArray(title.genres)?title.genres:[]) add(genre,String(value).toLowerCase(),weight);
    add(language,String(title.language || '').toLowerCase(),weight*.45);
  }
  for (const row of feedback || []) {
    if (row.action === 'like') {
      positiveKeys.add(row.title_key);
      for (const value of Array.isArray(row.title?.genres)?row.title.genres:[]) add(genre,String(value).toLowerCase(),3);
      add(language,String(row.title?.language || '').toLowerCase(),1.2);
    }
  }
  return {genre,language,positiveKeys,watchedKeys,completedKeys};
}

function scoreTitle(title,taste,feedbackByKey) {
  const key = titleKey(title.mediaType,title.tmdbId);
  const genres = (title.genres || []).map(value=>String(value).toLowerCase());
  const totalGenre = [...taste.genre.values()].reduce((sum,value)=>sum+value,0) || 1;
  const genreScore = genres.reduce((sum,value)=>sum+(taste.genre.get(value)||0),0) / totalGenre;
  const languageWeight = taste.language.get(String(title.language||'').toLowerCase()) || 0;
  const totalLanguage = [...taste.language.values()].reduce((sum,value)=>sum+value,0) || 1;
  const languageScore = languageWeight / totalLanguage;
  const popularityScore = Math.min(1,Math.log1p(Math.max(0,title.popularity||0))/Math.log(1001));
  const ratingScore = Math.max(0,Math.min(1,(Number(title.rating)||0)/10));
  const qualityScore = ratingScore*.65 + popularityScore*.35;
  const explicitLike = taste.positiveKeys.has(key) ? 1 : 0;
  const interactionScore = explicitLike;
  const score = genreScore*.62 + languageScore*.18 + qualityScore*.12 + interactionScore*.08 + (taste.genre.size || taste.language.size ? 0 : .20);
  const feedback = feedbackByKey.get(key);
  if (feedback === 'dislike' || feedback === 'not_interested') return -1;
  return score;
}

export function rankRecommendations(candidates,history,feedback,profileId='',preferences={}) {
  const taste = buildTaste(history,feedback,preferences);
  const feedbackByKey = new Map((feedback||[]).map(row=>[row.title_key,row.action]));
  const ranked = [];
  const seen = new Set([...taste.watchedKeys,...taste.positiveKeys]);
  for (const title of candidates || []) {
    if (!title) continue;
    const key = titleKey(title.mediaType,title.tmdbId);
    if (seen.has(key) || feedbackByKey.get(key)==='dislike' || feedbackByKey.get(key)==='not_interested') continue;
    const score = scoreTitle(title,taste,feedbackByKey);
    if (score < 0) continue;
    const overlap = (title.genres||[]).filter(value=>taste.genre.has(String(value).toLowerCase())).sort((a,b)=>(taste.genre.get(String(b).toLowerCase())||0)-(taste.genre.get(String(a).toLowerCase())||0));
    const reason = overlap.length ? 'Because you enjoy ' + overlap[0] : (taste.language.has(String(title.language || '').toLowerCase()) ? 'In a language you enjoy' : taste.watchedKeys.size ? 'Picked for your viewing taste' : 'Popular with viewers');
    ranked.push({...title,recommendationScore:Math.round(score*1000)/10,recommendationReason:reason});
  }
  ranked.sort((a,b)=>b.recommendationScore-a.recommendationScore || Number(b.rating)-Number(a.rating));
  // Cold-start profiles have no taste data yet. Give each profile a stable catalogue offset
  // so every new profile does not receive the exact same first page of global trending titles.
  if (!taste.genre.size && !taste.language.size && !taste.watchedKeys.size && !(feedback||[]).length && ranked.length > 1) {
    let seed = 0;
    for (const char of String(profileId)) seed = (seed * 31 + char.charCodeAt(0)) >>> 0;
    const offset = seed % ranked.length;
    ranked.push(...ranked.splice(0, offset));
  }
  const selected=[], selectedKeys=new Set(), genreCounts=new Map();
  for (const item of ranked) {
    const primary=(item.genres||[])[0] || 'other';
    if ((genreCounts.get(primary)||0)>=4) continue;
    const key=titleKey(item.mediaType,item.tmdbId);
    if(selectedKeys.has(key))continue;
    selectedKeys.add(key);selected.push(item);genreCounts.set(primary,(genreCounts.get(primary)||0)+1);
    if(selected.length>=36)break;
  }
  const historyGenres=[...taste.genre.entries()].sort((a,b)=>b[1]-a[1]).slice(0,5).map(([name])=>name);
  return {
    algorithmVersion:3,
    generatedAt:new Date().toISOString(),
    sections:[
      {title:'Made for You',items:selected.slice(0,12)},
      {title:taste.watchedKeys.size?'Because You Watched':'Your Chosen Genres',items:selected.filter(item=>item.recommendationReason.startsWith('Because you enjoy')).slice(0,12)},
      {title:'Trending in Your Taste',items:[...selected].sort((a,b)=>Number(b.popularity)-Number(a.popularity)).slice(0,12)},
      {title:'Hidden Gems',items:selected.filter(item=>Number(item.voteCount)<1200 && Number(item.rating)>=6.5).slice(0,12)}
    ].filter(section=>section.items.length),
    tasteGenres:historyGenres,
    coldStart:!taste.genre.size && !taste.language.size && !taste.watchedKeys.size && !(feedback||[]).length
  };
}

async function tmdb(path,token) {
  const response=await fetch(TMDB_BASE+'/'+path,{headers:{Authorization:'Bearer '+token,Accept:'application/json'},signal:AbortSignal.timeout(10000)});
  if(!response.ok) throw new Error('TMDb recommendation source unavailable ('+response.status+').');
  const data=await response.json();
  if(!data || !Array.isArray(data.results)) throw new Error('TMDb returned an invalid recommendation catalogue.');
  return data.results;
}

export async function fetchCandidates(token,history,preferences={}) {
  const requests=[
    {mediaType:null,path:'trending/all/week?language=en-US'},
    {mediaType:'movie',path:'movie/popular?language=en-US&page=1'},
    {mediaType:'tv',path:'tv/popular?language=en-US&page=1'}
  ];
  const genreIds=new Set();
  for(const genre of Array.isArray(preferences.genres)?preferences.genres.slice(0,8):[]){
    const id=GENRE_NAMES[String(genre).toLowerCase()];
    if(id)genreIds.add(id);
  }
  for(const row of (history||[]).slice(0,30)){
    for(const genre of Array.isArray(row.title?.genres)?row.title.genres:[]){
      const id=GENRE_NAMES[String(genre).toLowerCase()];
      if(id)genreIds.add(id);
    }
  }
  for(const id of [...genreIds].slice(0,3)){
    for(const mediaType of ['movie','tv']) requests.push({mediaType,path:'discover/'+mediaType+'?language=en-US&sort_by=popularity.desc&with_genres='+id});
  }
  for(const language of (Array.isArray(preferences.languages)?preferences.languages:[]).filter(value=>/^[a-z]{2}$/.test(value)).slice(0,2)){
    for(const mediaType of ['movie','tv']) requests.push({mediaType,path:'discover/'+mediaType+'?language=en-US&sort_by=popularity.desc&with_original_language='+language});
  }
  const pages=await Promise.allSettled(requests.map(request=>tmdb(request.path,token)));
  const candidates=new Map();
  for(let i=0;i<pages.length;i++){
    const result=pages[i];
    if(result.status!=='fulfilled')continue;
    for(const raw of result.value){
      const mediaType=raw.media_type || requests[i].mediaType;
      if(mediaType!=='movie'&&mediaType!=='tv')continue;
      const title=cleanTitle(raw,mediaType);
      if(!title)continue;
      candidates.set(titleKey(mediaType,title.tmdbId),title);
    }
  }
  if(!candidates.size)throw new Error('No recommendation candidates are available.');
  return [...candidates.values()];
}
