const TMDB_BASE = 'https://api.themoviedb.org/3';
const TMDB_IMAGE = 'https://image.tmdb.org/t/p/w500';

export const CACHE_TTL_MS = 4 * 60 * 60 * 1000;
export const ALGORITHM_VERSION = 3;

const GENRE_IDS = {
  12:'Adventure',14:'Fantasy',16:'Animation',18:'Drama',27:'Horror',28:'Action',
  35:'Comedy',36:'History',37:'Western',53:'Thriller',80:'Crime',99:'Documentary',
  878:'Science Fiction',9648:'Mystery',10402:'Music',10749:'Romance',10751:'Family',
  10752:'War',10759:'Action & Adventure',10765:'Sci-Fi & Fantasy',10766:'Soap',
  10768:'War & Politics'
};
const GENRE_NAMES = Object.fromEntries(Object.entries(GENRE_IDS).map(([id,name])=>[name.toLowerCase(),Number(id)]));
const STOP_WORDS = new Set(('about after again against all also although always among an and any are around as at back be because been before being between both but by can could did do does doing down during each even every few for from further get gets got had has have having he her here hers herself him himself his how however i if in into is it its itself just less many may me might more most much must my myself neither never no nor not of off on once one only or other our ours ourselves out over own same she should since so some such than that the their theirs them themselves then there these they this those through to too under until up us very was we were what when where which while who whom why will with within without would you your yours yourself yourselves').split(' '));

const normalize = value => String(value || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
export function titleKey(mediaType,id) {
  return (mediaType === 'tv' ? 'tv' : 'movie') + ':tmdb:' + String(id);
}

function tokenize(value) {
  return normalize(value).replace(/[^a-z0-9\s]/g, ' ').split(/\s+/)
    .map(word => word.replace(/(ing|ed|es|s)$/,''))
    .filter(word => word.length >= 3 && !STOP_WORDS.has(word) && !/^\d+$/.test(word));
}

function cleanTitle(item, mediaType, source = {}) {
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
    overview:String(item.overview || ''), tagline:'DISCOVER YOUR NEXT FAVOURITE',
    _sourceWeight:Number(source.weight || 0), _sourceNames:source.names || []
  };
}

function addWeight(map,key,amount) {
  if (key) map.set(key,(map.get(key)||0)+amount);
}

export function buildTaste(history = [], feedback = []) {
  const genre = new Map(), language = new Map(), terms = new Map();
  const positiveKeys = new Set(), watchedKeys = new Set(), completedKeys = new Set();
  const latestByTitle = new Map();

  // Episode-level history can contain many rows for one series. Count each title
  // once so a long-running show cannot drown out every other preference.
  for (const row of history || []) {
    if (!row?.title_key) continue;
    const previous = latestByTitle.get(row.title_key);
    if (!previous || new Date(row.last_watched_at || 0) > new Date(previous.last_watched_at || 0)) {
      latestByTitle.set(row.title_key,row);
    }
  }

  const now = Date.now();
  for (const row of latestByTitle.values()) {
    const title = row.title || {};
    watchedKeys.add(row.title_key);
    if (title.tmdbId) watchedKeys.add(titleKey(row.media_type || title.mediaType,title.tmdbId));
    if (row.completed) completedKeys.add(row.title_key);
    const parsedDate = new Date(row.last_watched_at || now).getTime();
    const ageDays = Math.max(0,(now-(Number.isFinite(parsedDate)?parsedDate:now))/86400000);
    const recency = Math.max(.18,Math.exp(-ageDays/100));
    const weight = recency * (row.completed ? 1.25 : .85);
    for (const value of Array.isArray(title.genres)?title.genres:[]) addWeight(genre,normalize(value),weight);
    addWeight(language,normalize(title.language),weight*.35);
    for (const word of new Set(tokenize([title.name,title.overview,title.tagline].join(' ')))) addWeight(terms,word,weight);
  }

  for (const row of feedback || []) {
    const title = row.title || {};
    if (row.action === 'like') {
      positiveKeys.add(row.title_key);
      for (const value of Array.isArray(title.genres)?title.genres:[]) addWeight(genre,normalize(value),2.5);
      addWeight(language,normalize(title.language),.8);
      for (const word of new Set(tokenize([title.name,title.overview,title.tagline].join(' ')))) addWeight(terms,word,2.5);
    }
  }
  return {genre,language,terms,positiveKeys,watchedKeys,completedKeys,historyCount:latestByTitle.size};
}

function cosineTextScore(title, taste) {
  if (!taste.terms.size) return 0;
  const candidate = new Map();
  for (const word of tokenize([title.name,title.overview,title.tagline].join(' '))) {
    candidate.set(word,(candidate.get(word)||0)+1);
  }
  if (!candidate.size) return 0;
  let dot = 0, candidateNorm = 0, profileNorm = 0;
  for (const value of taste.terms.values()) profileNorm += value*value;
  for (const [word,count] of candidate) {
    const profileWeight = taste.terms.get(word)||0;
    dot += profileWeight * Math.min(2,count);
    candidateNorm += Math.min(2,count)**2;
  }
  if (!dot || !candidateNorm || !profileNorm) return 0;
  return Math.max(0,Math.min(1,dot/Math.sqrt(candidateNorm*profileNorm)));
}

function scoreTitle(title,taste,feedbackByKey) {
  const key = titleKey(title.mediaType,title.tmdbId);
  const genres = (title.genres || []).map(value=>normalize(value));
  const totalGenre = [...taste.genre.values()].reduce((sum,value)=>sum+value,0) || 1;
  const genreScore = Math.min(1,genres.reduce((sum,value)=>sum+(taste.genre.get(value)||0),0) / totalGenre);
  const languageWeight = taste.language.get(normalize(title.language)) || 0;
  const totalLanguage = [...taste.language.values()].reduce((sum,value)=>sum+value,0) || 1;
  const languageScore = languageWeight / totalLanguage;
  const textScore = cosineTextScore(title,taste);
  const popularityScore = Math.min(1,Math.log1p(Math.max(0,title.popularity||0))/Math.log(1001));
  const ratingScore = Math.max(0,Math.min(1,(Number(title.rating)||0)/10));
  const qualityScore = ratingScore*.7 + popularityScore*.3;
  const explicitLike = taste.positiveKeys.has(key) ? 1 : 0;
  const sourceScore = Math.max(0,Math.min(1,Number(title._sourceWeight)||0));
  if (feedbackByKey.get(key) === 'dislike' || feedbackByKey.get(key) === 'not_interested') return -1;

  const hasTaste = taste.genre.size || taste.terms.size || taste.language.size;
  const score = genreScore*.36 + textScore*.34 + languageScore*.06 + qualityScore*.12
    + sourceScore*.10 + explicitLike*.02 + (hasTaste ? 0 : .20);
  return score;
}

function recommendationReason(title,taste) {
  const overlap = (title.genres||[])
    .filter(value=>taste.genre.has(normalize(value)))
    .sort((a,b)=>(taste.genre.get(normalize(b))||0)-(taste.genre.get(normalize(a))||0));
  if (Array.isArray(title._sourceNames) && title._sourceNames.length) return 'Because you watched ' + title._sourceNames[0];
  if (overlap.length) return 'Because you enjoy ' + overlap[0];
  const sharedTerms = tokenize([title.name,title.overview].join(' '))
    .filter(word=>taste.terms.has(word)).sort((a,b)=>(taste.terms.get(b)||0)-(taste.terms.get(a)||0));
  if (sharedTerms.length) return 'Matches themes in your viewing history';
  return taste.historyCount ? 'Picked for your viewing taste' : 'Popular with viewers';
}

export function rankRecommendations(candidates,history,feedback,profileId='') {
  const taste = buildTaste(history,feedback);
  const feedbackByKey = new Map((feedback||[]).map(row=>[row.title_key,row.action]));
  const ranked = [];
  const seen = new Set([...taste.watchedKeys,...taste.positiveKeys]);
  for (const title of candidates || []) {
    if (!title) continue;
    const key = titleKey(title.mediaType,title.tmdbId);
    if (seen.has(key) || feedbackByKey.get(key)==='dislike' || feedbackByKey.get(key)==='not_interested') continue;
    const score = scoreTitle(title,taste,feedbackByKey);
    if (score < 0) continue;
    ranked.push({...title,recommendationScore:Math.round(score*1000)/10,recommendationReason:recommendationReason(title,taste)});
  }
  ranked.sort((a,b)=>b.recommendationScore-a.recommendationScore || Number(b.rating)-Number(a.rating));
  if (!taste.genre.size && !taste.terms.size && !taste.watchedKeys.size && !(feedback||[]).length && ranked.length > 1) {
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
    algorithmVersion:ALGORITHM_VERSION,
    generatedAt:new Date().toISOString(),
    sections:[
      {title:'Made for You',items:selected.slice(0,12)},
      {title:'Because You Watched',items:selected.filter(item=>item.recommendationReason.startsWith('Because you watched') || item.recommendationReason.startsWith('Similar to ')).slice(0,12)},
      {title:'Trending in Your Taste',items:[...selected].sort((a,b)=>Number(b.popularity)-Number(a.popularity)).slice(0,12)},
      {title:'Hidden Gems',items:selected.filter(item=>Number(item.voteCount)<1500 && Number(item.rating)>=6.5).slice(0,12)}
    ].filter(section=>section.items.length),
    tasteGenres:historyGenres,
    coldStart:!taste.genre.size && !taste.terms.size && !taste.watchedKeys.size && !(feedback||[]).length
  };
}

async function tmdb(path,token) {
  const response=await fetch(TMDB_BASE+'/'+path,{headers:{Authorization:'Bearer '+token,Accept:'application/json'},signal:AbortSignal.timeout(10000)});
  if(!response.ok) throw new Error('TMDb recommendation source unavailable ('+response.status+').');
  const data=await response.json();
  if(!data || !Array.isArray(data.results)) throw new Error('TMDb returned an invalid recommendation catalogue.');
  return data.results;
}

async function runLimited(jobs,limit=5) {
  const results = new Array(jobs.length);
  let next = 0;
  await Promise.all(Array.from({length:Math.min(limit,jobs.length)},async()=>{
    while(next<jobs.length){
      const index=next++;
      try { results[index]={status:'fulfilled',value:await jobs[index].run()}; }
      catch(error) { results[index]={status:'rejected',reason:error}; }
    }
  }));
  return results;
}

export async function fetchCandidates(token,history=[]) {
  const jobs = [
    {path:'trending/all/week?language=en-US',mediaType:'',weight:.25,run:()=>tmdb('trending/all/week?language=en-US',token)},
    {path:'movie/popular?language=en-US&page=1',mediaType:'movie',weight:.2,run:()=>tmdb('movie/popular?language=en-US&page=1',token)},
    {path:'tv/popular?language=en-US&page=1',mediaType:'tv',weight:.2,run:()=>tmdb('tv/popular?language=en-US&page=1',token)}
  ];
  const genreIds=new Set();
  for(const row of (history||[]).slice(0,40)){
    for(const genre of Array.isArray(row.title?.genres)?row.title.genres:[]){
      const id=GENRE_NAMES[normalize(genre)];
      if(id)genreIds.add(id);
    }
  }
  for(const id of [...genreIds].slice(0,2)){
    jobs.push({mediaType:'movie',weight:.45,run:()=>tmdb('discover/movie?language=en-US&sort_by=popularity.desc&with_genres='+id,token)});
    jobs.push({mediaType:'tv',weight:.45,run:()=>tmdb('discover/tv?language=en-US&sort_by=popularity.desc&with_genres='+id,token)});
  }

  // TMDb's title-to-title graph is much more useful than generic trending lists.
  // Use a small, deduplicated sample of the profile's most recently watched titles.
  const watched = new Map();
  for(const row of history||[]){
    const title=row?.title||{};
    const id=Number(title.tmdbId);
    const mediaType=row.media_type||title.mediaType;
    if(!Number.isSafeInteger(id)||id<1||!['movie','tv'].includes(mediaType))continue;
    const key=titleKey(mediaType,id);
    if(!watched.has(key))watched.set(key,{id,mediaType,name:String(title.name||'')});
  }
  for(const item of [...watched.values()].slice(0,3)){
    for(const relation of ['recommendations','similar']){
      const path=item.mediaType+'/'+item.id+'/'+relation+'?language=en-US&page=1';
      jobs.push({mediaType:item.mediaType,weight:relation==='recommendations'?.95:.72,sourceName:item.name||null,run:()=>tmdb(path,token)});
    }
  }

  const pages=await runLimited(jobs,8);
  const candidates=new Map();
  for(let i=0;i<pages.length;i++){
    const result=pages[i], job=jobs[i];
    if(result.status!=='fulfilled')continue;
    for(const raw of result.value){
      const mediaType=raw.media_type||job.mediaType;
      if(mediaType!=='movie'&&mediaType!=='tv')continue;
      const title=cleanTitle(raw,mediaType,{weight:job.weight,names:job.sourceName?[job.sourceName]:[]});
      if(!title)continue;
      const key=titleKey(mediaType,title.tmdbId);
      const existing=candidates.get(key);
      if(existing){
        existing._sourceWeight=Math.max(existing._sourceWeight,title._sourceWeight);
        existing._sourceNames=[...new Set([...existing._sourceNames,...title._sourceNames])].slice(0,3);
        // Prefer the richer overview/artwork if a later endpoint returned it.
        if(title.overview.length>existing.overview.length)existing.overview=title.overview;
        if(!existing.genres.length&&title.genres.length)existing.genres=title.genres;
      } else candidates.set(key,title);
    }
  }
  if(!candidates.size)throw new Error('No recommendation candidates are available.');
  return [...candidates.values()];
}
