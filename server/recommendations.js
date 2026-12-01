const TMDB_BASE = 'https://api.themoviedb.org/3';
const TMDB_IMAGE = 'https://image.tmdb.org/t/p/w500';

export const CACHE_TTL_MS = 2 * 60 * 60 * 1000;
const MIN_RATING = 6.5;
const MIN_VOTES = 80;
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
  if (!Number.isSafeInteger(id) || id < 1 || typeof name !== 'string' || !name.trim()) return null;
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

export function buildTaste(history, feedback) {
  const genre = new Map(), language = new Map(), positiveKeys = new Set();
  const watchedKeys = new Set();
  const add = (map,key,amount) => { if(key) map.set(key,(map.get(key)||0)+amount); };
  const now = Date.now();
  for (const row of history || []) {
    const title = row.title || {};
    if (!row.title_key) continue;
    watchedKeys.add(row.title_key);
    if (title.tmdbId) watchedKeys.add(titleKey(row.media_type || title.mediaType,title.tmdbId));
    const ageDays = Math.max(0,(now-new Date(row.last_watched_at || now).getTime())/86400000);
    const recency = Math.max(.2,Math.exp(-ageDays/120));
    const completion = row.completed ? 1.35 : .7;
    const weight = recency * completion;
    for (const value of Array.isArray(title.genres)?title.genres:[]) add(genre,String(value).toLowerCase(),weight);
    add(language,String(title.language || '').toLowerCase(),weight*.35);
  }
  for (const row of feedback || []) {
    if (row.action === 'like') {
      positiveKeys.add(row.title_key);
      for (const value of Array.isArray(row.title?.genres)?row.title.genres:[]) add(genre,String(value).toLowerCase(),4);
      add(language,String(row.title?.language || '').toLowerCase(),1.5);
    }
  }
  return {genre,language,positiveKeys,watchedKeys};
}

const daysOld = date => {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return Infinity;
  const time = new Date(date + 'T00:00:00Z').getTime();
  return Number.isFinite(time) ? Math.max(0,(Date.now()-time)/86400000) : Infinity;
};

function scoreTitle(title,taste) {
  const genres = (title.genres || []).map(value=>String(value).toLowerCase());
  const totalGenre = [...taste.genre.values()].reduce((sum,value)=>sum+value,0) || 1;
  const genreScore = genres.reduce((sum,value)=>sum+(taste.genre.get(value)||0),0) / totalGenre;
  const languageWeight = taste.language.get(String(title.language||'').toLowerCase()) || 0;
  const totalLanguage = [...taste.language.values()].reduce((sum,value)=>sum+value,0) || 1;
  const languageScore = languageWeight / totalLanguage;
  const rating = Number(title.rating)||0;
  const ratingScore = Math.max(0,Math.min(1,(rating-6)/4));
  const voteConfidence = Math.min(1,Math.log1p(Number(title.voteCount)||0)/Math.log(2001));
  const qualityScore = ratingScore*(.65 + .35*voteConfidence);
  const age = daysOld(title.releaseDate);
  const freshnessScore = Number.isFinite(age) ? Math.exp(-age/420) : 0;
  const popularityScore = Math.min(1,Math.log1p(Math.max(0,title.popularity||0))/Math.log(2001));
  const score = (taste.genre.size ? genreScore*.54 : .12)
    + (taste.language.size ? languageScore*.08 : .03)
    + qualityScore*.25 + freshnessScore*.09 + popularityScore*.04;
  const overlap = genres.sort((a,b)=>(taste.genre.get(b)||0)-(taste.genre.get(a)||0));
  const reason = overlap.length && taste.genre.has(overlap[0])
    ? 'Because you like ' + overlap[0]
    : age <= 540 ? 'A recent, highly rated discovery' : 'Picked for your viewing taste';
  return {score,reason};
}

function isQualityTitle(title) {
  return Number(title.rating) >= MIN_RATING && Number(title.voteCount) >= MIN_VOTES;
}

function selectDiverse(items,used,limit,{maxGenre=3,maxMedia=8}={}) {
  const selected=[], genreCounts=new Map(), mediaCounts=new Map();
  for (const item of items) {
    const key=titleKey(item.mediaType,item.tmdbId);
    if(used.has(key)) continue;
    const primary=(item.genres||[])[0] || 'other';
    if((genreCounts.get(primary)||0)>=maxGenre) continue;
    if((mediaCounts.get(item.mediaType)||0)>=maxMedia) continue;
    used.add(key); selected.push(item);
    genreCounts.set(primary,(genreCounts.get(primary)||0)+1);
    mediaCounts.set(item.mediaType,(mediaCounts.get(item.mediaType)||0)+1);
    if(selected.length>=limit) break;
  }
  return selected;
}

export function rankRecommendations(candidates,history,feedback,profileId='') {
  const taste = buildTaste(history,feedback);
  const feedbackByKey = new Map((feedback||[]).map(row=>[row.title_key,row.action]));
  const seen = new Set([...taste.watchedKeys,...taste.positiveKeys]);
  let eligible = [];
  for (const title of candidates || []) {
    if (!title || !title.tmdbId || !['movie','tv'].includes(title.mediaType)) continue;
    const key=titleKey(title.mediaType,title.tmdbId);
    if(seen.has(key) || ['dislike','not_interested'].includes(feedbackByKey.get(key))) continue;
    if(!isQualityTitle(title)) continue;
    const {score,reason}=scoreTitle(title,taste);
    eligible.push({...title,recommendationScore:Math.round(score*1000)/10,recommendationReason:reason});
  }
  // A strict quality floor is preferred; relax only when the catalogue is genuinely sparse.
  if(eligible.length<12) {
    const existing=new Set(eligible.map(item=>titleKey(item.mediaType,item.tmdbId)));
    for(const title of candidates||[]) {
      if(!title || !['movie','tv'].includes(title.mediaType)) continue;
      const key=titleKey(title.mediaType,title.tmdbId);
      if(existing.has(key)||seen.has(key)||['dislike','not_interested'].includes(feedbackByKey.get(key))) continue;
      if(Number(title.rating)<6.0 || Number(title.voteCount)<25) continue;
      const {score,reason}=scoreTitle(title,taste);
      eligible.push({...title,recommendationScore:Math.round(score*1000)/10,recommendationReason:reason});
      existing.add(key);
    }
  }
  eligible.sort((a,b)=>b.recommendationScore-a.recommendationScore || Number(b.rating)-Number(a.rating) || Number(b.voteCount)-Number(a.voteCount));
  const coldStart=!taste.genre.size&&!taste.watchedKeys.size&&!(feedback||[]).length;
  if(coldStart&&eligible.length>1) {
    let seed=0;
    for(const char of String(profileId)) seed=(seed*31+char.charCodeAt(0))>>>0;
    const offset=seed%eligible.length;
    eligible.push(...eligible.splice(0,offset));
  }

  const used=new Set();
  const sections=[];
  const addSection=(title,items)=>{if(items.length)sections.push({title,items});};
  const madeForYou=selectDiverse(eligible,used,12,{maxGenre:3,maxMedia:8});
  addSection('Made for You',madeForYou);

  const fresh=eligible.filter(item=>daysOld(item.releaseDate)<=540)
    .sort((a,b)=>daysOld(a.releaseDate)-daysOld(b.releaseDate)||b.recommendationScore-a.recommendationScore);
  addSection('Fresh Finds',selectDiverse(fresh,used,8,{maxGenre:3,maxMedia:6}));

  const hidden=eligible.filter(item=>Number(item.rating)>=7 && Number(item.voteCount)>=100
    && Number(item.popularity)<180);
  addSection('Hidden Gems',selectDiverse(hidden,used,8,{maxGenre:2,maxMedia:6}));

  const tasteMatches=eligible.filter(item=>item.recommendationReason.startsWith('Because you like'));
  addSection('Because You Like These Genres',selectDiverse(tasteMatches,used,8,{maxGenre:3,maxMedia:6}));

  const explore=eligible.slice().sort((a,b)=>Number(b.popularity)-Number(a.popularity));
  addSection('More Worth Discovering',selectDiverse(explore,used,8,{maxGenre:3,maxMedia:6}));

  return {
    algorithmVersion:3,
    generatedAt:new Date().toISOString(),
    sections,
    tasteGenres:[...taste.genre.entries()].sort((a,b)=>b[1]-a[1]).slice(0,5).map(([name])=>name),
    coldStart,
    qualityFloor:{rating:6.0,votes:25,strictRating:MIN_RATING,strictVotes:MIN_VOTES}
  };
}

async function tmdb(path,token) {
  const response=await fetch(TMDB_BASE+'/'+path,{headers:{Authorization:'Bearer '+token,Accept:'application/json'},signal:AbortSignal.timeout(10000)});
  if(!response.ok) throw new Error('TMDb recommendation source unavailable ('+response.status+').');
  const data=await response.json();
  if(!data || !Array.isArray(data.results)) throw new Error('TMDb returned an invalid recommendation catalogue.');
  return data.results;
}

export async function fetchCandidates(token,history) {
  const now=new Date();
  const today=now.toISOString().slice(0,10);
  const recent=new Date(now.getTime()-540*86400000).toISOString().slice(0,10);
  const requests=[
    tmdb('trending/all/week?language=en-US',token),
    tmdb('discover/movie?language=en-US&sort_by=vote_average.desc&vote_count.gte=100&vote_average.gte=6.5&include_adult=false',token),
    tmdb('discover/tv?language=en-US&sort_by=vote_average.desc&vote_count.gte=100&vote_average.gte=6.5&include_adult=false',token),
    tmdb('discover/movie?language=en-US&sort_by=primary_release_date.desc&primary_release_date.gte='+recent+'&primary_release_date.lte='+today+'&vote_count.gte=25&vote_average.gte=6.0&include_adult=false',token),
    tmdb('discover/tv?language=en-US&sort_by=first_air_date.desc&first_air_date.gte='+recent+'&first_air_date.lte='+today+'&vote_count.gte=25&vote_average.gte=6.0&include_adult=false',token),
    tmdb('discover/movie?language=en-US&sort_by=popularity.asc&vote_count.gte=100&vote_average.gte=7.0&include_adult=false',token),
    tmdb('discover/tv?language=en-US&sort_by=popularity.asc&vote_count.gte=100&vote_average.gte=7.0&include_adult=false',token)
  ];
  const genreIds=new Set();
  for(const row of (history||[]).slice(0,40)){
    for(const genre of Array.isArray(row.title?.genres)?row.title.genres:[]){
      const id=GENRE_NAMES[String(genre).toLowerCase()];
      if(id)genreIds.add(id);
    }
  }
  for(const id of [...genreIds].slice(0,4)){
    requests.push(tmdb('discover/movie?language=en-US&sort_by=vote_average.desc&with_genres='+id+'&vote_count.gte=80&vote_average.gte=6.5&include_adult=false',token));
    requests.push(tmdb('discover/tv?language=en-US&sort_by=vote_average.desc&with_genres='+id+'&vote_count.gte=80&vote_average.gte=6.5&include_adult=false',token));
  }
  const pages=await Promise.allSettled(requests);
  const candidates=new Map();
  for(let i=0;i<pages.length;i++){
    const result=pages[i];
    if(result.status!=='fulfilled')continue;
    for(const raw of result.value){
      const mediaType=raw.media_type || ([2,4,6,8].includes(i) || (i>=7 && (i-7)%2===1) ? 'tv' : 'movie');
      if(mediaType!=='movie'&&mediaType!=='tv')continue;
      const title=cleanTitle(raw,mediaType);
      if(!title)continue;
      candidates.set(titleKey(mediaType,title.tmdbId),title);
    }
  }
  if(!candidates.size)throw new Error('No recommendation candidates are available.');
  return [...candidates.values()];
}
