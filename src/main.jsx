import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {createRoot} from 'react-dom/client';
import {
  Search, Play, Plus, Check, ChevronRight, ChevronLeft, Film, Tv, Eye, EyeOff,
  Clapperboard, Menu, X, ArrowLeft, Bookmark, Star, Flame, Info,
  LoaderCircle, Home, Compass, Settings, Palette, SlidersHorizontal, RotateCcw
} from 'lucide-react';
import { isTitleSaved, makeTitleSnapshot, migrateWatchlist, titleIdentity, titleMatchesRoute, titleAliases, parseMediaId } from './lib/identity.js';
import { parseRoute, routeToPath } from './lib/routes.js';
import { readArrayStorage, readJsonStorage, writeJsonStorage } from './lib/storage.js';
import { getFestivalTheme } from './lib/festivals.js';
import { CATALOGUE_TARGET, CATALOGUE_PAGE_SIZE, mergeCatalogPage, nextCatalogOffset, hasCatalogueCapacity } from './lib/catalog.js';
import './style.css';

const IMAGE = 'https://image.tmdb.org/t/p';
const SEED = [
  {tmdbId:550,name:'Fight Club',year:1999,type:'Movie',mediaType:'movie',genres:['Drama'],rating:'8.8',runtime:'2h 19m',poster:`${IMAGE}/w500/pB8BM7pdSp6B6Ih7QZ4DrQ3PmJK.jpg`,backdrop:`${IMAGE}/w1280/hZkgoQYus5vegHoetLkCJzb17zJ.jpg`,overview:'An insomniac office worker and a devil-may-care soap maker form an underground fight club that evolves into something much more.',tagline:'Mischief. Mayhem. Soap.'},
  {tmdbId:693134,name:'Dune: Part Two',year:2024,type:'Movie',mediaType:'movie',genres:['Science Fiction','Adventure'],rating:'8.5',runtime:'2h 46m',poster:`${IMAGE}/w500/1pdfLvkbY9ohJlCjQH2CZjjYVvJ.jpg`,backdrop:`${IMAGE}/w1280/xOMo8BRK7PfcJv9JCouxYnbulNu.jpg`,overview:'Paul Atreides unites with Chani and the Fremen while seeking revenge against the conspirators who destroyed his family.',tagline:'Long live the fighters.'},
  {tmdbId:414906,name:'The Batman',year:2022,type:'Movie',mediaType:'movie',genres:['Crime','Drama'],rating:'7.8',runtime:'2h 56m',poster:`${IMAGE}/w500/74xTEgt7R36Fpooo50r9T25onhq.jpg`,backdrop:`${IMAGE}/w1280/b0PlSFdDwbyK0cf5RxwDpaange.jpg`,overview:'Batman ventures into Gotham City’s underworld when a sadistic killer leaves behind a trail of cryptic clues.',tagline:'Unmask the truth.'},
  {tmdbId:157336,name:'Interstellar',year:2014,type:'Movie',mediaType:'movie',genres:['Science Fiction','Drama'],rating:'8.7',runtime:'2h 49m',poster:`${IMAGE}/w500/gEU2QniE6E77NI6lCU6MisdW2hV.jpg`,backdrop:`${IMAGE}/w1280/xJHokMbljvjADYdit5fK5VYsXTs.jpg`,overview:'A team of explorers travels beyond this galaxy to discover whether mankind has a future among the stars.',tagline:'Mankind was born on Earth. It was never meant to die here.'},
  {tmdbId:569094,name:'Spider-Man: Across the Spider-Verse',year:2023,type:'Movie',mediaType:'movie',genres:['Animation','Action'],rating:'8.6',runtime:'2h 20m',poster:`${IMAGE}/w500/8Vt6mWEReuy4Of61Lnj5Xj704m8.jpg`,backdrop:`${IMAGE}/w1280/4HodYYKEIsGOdinkGi2Ucz6X9i0.jpg`,overview:'Miles Morales catapults across the Multiverse, where he encounters a team of Spider-People.',tagline:'Destiny is written in the stars.'},
  {tmdbId:872585,name:'Oppenheimer',year:2023,type:'Movie',mediaType:'movie',genres:['Drama','History'],rating:'8.1',runtime:'3h 0m',poster:`${IMAGE}/w500/ptpr0kGAckfQkJeJIt8st5dglvd.jpg`,backdrop:`${IMAGE}/w1280/rLb2cwF3Pazuxaj0sRXQ037tGI1.jpg`,overview:'The story of J. Robert Oppenheimer and his role in the development of the atomic bomb.',tagline:'The world forever changes.'},
  {tmdbId:299534,name:'Avengers: Endgame',year:2019,type:'Movie',mediaType:'movie',genres:['Adventure','Science Fiction'],rating:'8.2',runtime:'3h 1m',poster:`${IMAGE}/w500/or06FN3Dka5tukK1e9sl16pB3iy.jpg`,backdrop:`${IMAGE}/w1280/7RyBsGBg0z8q2Qd4Z4o7G2WZJg5.jpg`,overview:'After the devastating events of Infinity War, the Avengers assemble once more to reverse the damage.',tagline:'Part of the journey is the end.'},
  {tmdbId:94605,name:'Arcane',year:2021,type:'Anime',mediaType:'tv',genres:['Animation','Drama','Fantasy'],rating:'9.0',runtime:'2 Seasons',poster:`${IMAGE}/w500/fqldf2t8ztc9aiwn3k6mlX3tvRT.jpg`,backdrop:`${IMAGE}/w1280/abf8tHzNHG6aPGH3H0h8fE2C7g4.jpg`,overview:'Set in utopian Piltover and the oppressed underground of Zaun, two sisters fight on opposing sides of a conflict.',tagline:'Every legend has a price.'},
  {tmdbId:100088,name:'The Last of Us',year:2023,type:'TV Show',mediaType:'tv',genres:['Drama','Action'],rating:'8.6',runtime:'2 Seasons',poster:`${IMAGE}/w500/uKvVjHNqB5r8DH6lz4NrcFTdKE6.jpg`,backdrop:`${IMAGE}/w1280/2KGxQFV9Wp1MshPBf8BuqW9va4.jpg`,overview:'Joel and Ellie traverse a post-apocalyptic world and form an unlikely bond.',tagline:'When you are lost in the darkness, look for the light.'},
  {tmdbId:372058,name:'Your Name.',year:2016,type:'Anime',mediaType:'movie',genres:['Animation','Romance'],rating:'8.5',runtime:'1h 46m',poster:`${IMAGE}/w500/q719jXXEzOoYaps6babgKnONONX.jpg`,backdrop:`${IMAGE}/w1280/8GJsy7w7frGquw1cy9chaszB1k.jpg`,overview:'Two teenagers share a profound, magical connection upon discovering they are swapping bodies.',tagline:'A story that transcends time.'},
  {tmdbId:916224,name:'Suzume',year:2022,type:'Anime',mediaType:'movie',genres:['Animation','Adventure'],rating:'7.7',runtime:'2h 2m',poster:`${IMAGE}/w500/vIeu8WysZrTSFb2uhPVi3YVv8N.jpg`,backdrop:`${IMAGE}/w1280/8GJsy7w7frGquw1cy9chaszB1k.jpg`,overview:'A young woman travels across Japan closing mysterious doors that unleash disasters.',tagline:'Doors are closing. Time to say goodbye.'},
];

const navItems = [
  {label:'Home',path:'/',icon:Home},
  {label:'Movies',path:'/movies',icon:Film},
  {label:'TV Shows',path:'/tv',icon:Tv},
  {label:'Anime',path:'/anime',icon:Clapperboard},
  {label:'Watchlist',path:'/watchlist',icon:Bookmark},
  {label:'Settings',path:'/settings',icon:Settings},
];

function normalise(meta, mediaType) {
  if (!meta || typeof meta !== 'object' || typeof meta.name !== 'string' || !meta.name.trim()) return null;
  const imdbCandidate = meta.imdb_id || (String(meta.id || '').startsWith('tt') ? meta.id : null);
  const tmdbCandidate = meta.moviedb_id || meta.tmdb_id || null;
  const parsedImdb = parseMediaId(imdbCandidate);
  const parsedTmdb = parseMediaId(tmdbCandidate);
  const imdbId = parsedImdb?.kind === 'imdb' ? parsedImdb.value : null;
  const tmdbId = parsedTmdb?.kind === 'tmdb' ? parsedTmdb.value : null;
  if (!imdbId && !tmdbId) return null;
  const genres = Array.isArray(meta.genres) ? meta.genres : (Array.isArray(meta.genre) ? meta.genre : []);
  const language = String(meta.language || meta.original_language || '').toLowerCase();
  const anime = genres.some(g => /anime/i.test(g)) || (language === 'ja' && genres.some(g => /animation/i.test(g)));
  const id = tmdbId || imdbId;
  const poster = meta.poster || (imdbId ? `https://images.metahub.space/poster/medium/${imdbId}/img` : '');
  return {
    id, tmdbId, imdbId, name:meta.name,
    year:Number(meta.year || String(meta.releaseInfo || '').slice(0,4)) || '—',
    type:anime ? 'Anime' : (mediaType === 'series' ? 'TV Show' : 'Movie'),
    mediaType:mediaType === 'series' ? 'tv' : 'movie',
    genres, genre:genres[0] || (anime ? 'Anime' : 'Drama'), language:String(meta.language || meta.original_language || '').toLowerCase(), country:String(meta.country || '').toLowerCase(),
    rating:meta.imdbRating && meta.imdbRating !== 'N/A' ? String(meta.imdbRating) : '—',
    runtime:meta.runtime || (mediaType === 'series' ? 'Series' : 'Feature film'),
    poster, backdrop:meta.background || poster,
    overview:meta.description || 'Discover this title and explore its details.',
    tagline:'DISCOVER YOUR NEXT FAVOURITE'
  };
}

const TMDB_GENRES = {12:'Adventure',14:'Fantasy',16:'Animation',18:'Drama',27:'Horror',28:'Action',35:'Comedy',36:'History',37:'Western',53:'Thriller',80:'Crime',99:'Documentary',878:'Science Fiction',9648:'Mystery',10402:'Music',10749:'Romance',10751:'Family',10752:'War',10759:'Action & Adventure',10765:'Sci-Fi & Fantasy',10766:'Soap',10768:'War & Politics'};

function normaliseTmdb(meta, mediaType, forceAnime = false) {
  if (!meta || !Number.isInteger(Number(meta.id))) return null;
  const name = mediaType === 'tv' ? meta.name : meta.title;
  if (!name) return null;
  const date = mediaType === 'tv' ? meta.first_air_date : meta.release_date;
  const genres = Array.isArray(meta.genres) ? meta.genres.map(g => typeof g === 'string' ? g : g.name).filter(Boolean)
    : (Array.isArray(meta.genre_ids) ? meta.genre_ids.map(id => TMDB_GENRES[id]).filter(Boolean) : []);
  const language = String(meta.original_language || '').toLowerCase();
  const isAnime = forceAnime || (language === 'ja' && genres.includes('Animation'));
  const poster = meta.poster_path ? `https://image.tmdb.org/t/p/w500${meta.poster_path}` : '';
  const backdrop = meta.backdrop_path ? `https://image.tmdb.org/t/p/w1280${meta.backdrop_path}` : poster;
  return {
    id: String(meta.id), tmdbId: String(meta.id), imdbId: meta.imdb_id || null,
    name, year: date ? Number(String(date).slice(0, 4)) || '—' : '—', releaseDate: date || '', popularity: Number(meta.popularity) || 0, voteCount: Number(meta.vote_count) || 0,
    type: isAnime ? 'Anime' : (mediaType === 'tv' ? 'TV Show' : 'Movie'), mediaType,
    genres, genre: genres[0] || (isAnime ? 'Anime' : 'Explore'), language,
    country: (Array.isArray(meta.origin_country)?meta.origin_country:Array.isArray(meta.production_countries)?meta.production_countries.map(c=>c.iso_3166_1):[]).join(',').toLowerCase(), rating: meta.vote_average ? Number(meta.vote_average).toFixed(1) : '—',
    runtime: meta.runtime ? `${meta.runtime} min` : mediaType === 'tv' ? 'Series' : 'Feature film',
    poster, backdrop, overview: meta.overview || 'Discover this title and explore its details.',
    tagline: meta.tagline || 'DISCOVER YOUR NEXT FAVOURITE'
  };
}

const INITIAL_CATALOG_PROGRESS = readJsonStorage('qwerty-catalog-progress-v1', {});
const INITIAL_MOVIES = readArrayStorage('qwerty-catalog-movies-v2').filter(item => item && typeof item === 'object' && item.mediaType === 'movie' && typeof item.name === 'string' && titleIdentity(item));
const INITIAL_SHOWS = readArrayStorage('qwerty-catalog-series-v2').filter(item => item && typeof item === 'object' && item.mediaType === 'tv' && typeof item.name === 'string' && titleIdentity(item));
const STORED_WATCHLIST_V4 = readJsonStorage('qwerty-watchlist-v4', null);
const INITIAL_RECENT = readArrayStorage('prism-recent-v1').filter(entry => entry && entry.title && typeof entry.title === 'object');
const INITIAL_WATCHLIST = Array.isArray(STORED_WATCHLIST_V4)
  ? { keys: STORED_WATCHLIST_V4.filter(value => typeof value === 'string'), snapshots: readArrayStorage('qwerty-watchlist-snapshots-v1').filter(entry => entry && typeof entry.key === 'string' && entry.title && typeof entry.title === 'object') }
  : migrateWatchlist(readArrayStorage('qwerty-watchlist-v3'), [...SEED, ...INITIAL_MOVIES, ...INITIAL_SHOWS]);

function QwertyApp({user}){
  const [permissions,setPermissions]=useState(user.role==='admin'?{unrestricted:true,rules:[]}:{unrestricted:false,rules:[]});
  const [permissionsReady,setPermissionsReady]=useState(user.role==='admin');
  useEffect(()=>{
    if(user.role==='admin'){setPermissions({unrestricted:true,rules:[]});setPermissionsReady(true);return;}
    let cancelled=false;
    fetch('/api/auth/permissions',{credentials:'same-origin'}).then(r=>r.json().then(data=>({ok:r.ok,data}))).then(({ok,data})=>{
      if(cancelled)return;
      if(!ok)throw new Error(data.error||'Could not load content permissions.');
      setPermissions(data);setPermissionsReady(true);
    }).catch(()=>{if(!cancelled){setPermissions({unrestricted:false,rules:[]});setPermissionsReady(true);}});
    return ()=>{cancelled=true;};
  },[user]);
  const [route,setRoute] = useState(()=>parseRoute(window.location.pathname, window.location.search));
  useEffect(()=>{
    const payload={event_type:'page_view',path:window.location.pathname};
    fetch('/api/analytics/track',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',keepalive:true,body:JSON.stringify(payload)}).catch(()=>{});
  },[route.kind,route.id,route.section,route.query,route.season,route.episode]);
  const [movies,setMovies] = useState(INITIAL_MOVIES);
  const [shows,setShows] = useState(INITIAL_SHOWS);
  const [catalogState,setCatalogState] = useState('loading');
  const [movieOffset,setMovieOffset] = useState(()=>Math.max(CATALOGUE_PAGE_SIZE*5, Number(INITIAL_CATALOG_PROGRESS.movies)||0));
  const [seriesOffset,setSeriesOffset] = useState(()=>Math.max(CATALOGUE_PAGE_SIZE*5, Number(INITIAL_CATALOG_PROGRESS.series)||0));
  const [movieHasMore,setMovieHasMore] = useState(()=>INITIAL_CATALOG_PROGRESS.moviesDone!==true);
  const [seriesHasMore,setSeriesHasMore] = useState(()=>INITIAL_CATALOG_PROGRESS.seriesDone!==true);
  const [loadingMore,setLoadingMore] = useState({movie:false,series:false});
  const [catalogNotice,setCatalogNotice] = useState('');
  const [tmdbResults,setTmdbResults] = useState([]);
  const [tmdbDetail,setTmdbDetail] = useState(null);
  const [tmdbDetailState,setTmdbDetailState] = useState('idle');
  const [tmdbShowInfo,setTmdbShowInfo] = useState(null);
  const [tmdbSeasonInfo,setTmdbSeasonInfo] = useState(null);
  const [tmdbSeasonState,setTmdbSeasonState] = useState('idle');
  const [tmdbSearchState,setTmdbSearchState] = useState('idle');
  const pageRequests = useRef(new Set());
  const [query,setQuery] = useState('');
  const [saved,setSaved] = useState(INITIAL_WATCHLIST.keys);
  const [savedSnapshots,setSavedSnapshots] = useState(INITIAL_WATCHLIST.snapshots);
  const [recentTitles,setRecentTitles] = useState(INITIAL_RECENT);
  const [menuOpen,setMenuOpen] = useState(false);
  const [season,setSeason] = useState(route.season||1);
  const [episode,setEpisode] = useState(route.episode||1);
  const [heroIndex,setHeroIndex] = useState(1);
  const [preferences,setPreferences]=useState(()=>({...{theme:'ocean',autoFestivalTheme:true,autoRotate:true,reduceMotion:false,compactCards:false,showRatings:true},...readJsonStorage('grand-line-preferences-v1',{})}));
  const [currentFestival,setCurrentFestival]=useState(()=>getFestivalTheme());
  const [settingsSaved,setSettingsSaved]=useState(false);
  useEffect(()=>{const refreshFestival=()=>setCurrentFestival(getFestivalTheme());window.addEventListener('focus',refreshFestival);document.addEventListener('visibilitychange',refreshFestival);return ()=>{window.removeEventListener('focus',refreshFestival);document.removeEventListener('visibilitychange',refreshFestival);};},[]);
  const activeTheme=preferences.autoFestivalTheme&&currentFestival?currentFestival.id:preferences.theme;
  const updatePreference=(key,value)=>setPreferences(previous=>({...previous,[key]:value}));
  useEffect(()=>{writeJsonStorage('grand-line-preferences-v1',preferences);setSettingsSaved(true);const timer=setTimeout(()=>setSettingsSaved(false),1600);return ()=>clearTimeout(timer);},[preferences]);

  // Request landscape while the embedded player is fullscreen on browsers that support it.
  useEffect(()=>{
    const handleFullscreenChange=()=>{
      const frame=document.querySelector('.q-iframe-wrap iframe');
      const fullscreenElement=document.fullscreenElement||document.webkitFullscreenElement;
      const playerIsFullscreen=Boolean(frame&&fullscreenElement&&(fullscreenElement===frame||fullscreenElement.contains?.(frame)));
      if(playerIsFullscreen){
        try{
          const lock=screen.orientation?.lock;
          if(typeof lock==='function')lock.call(screen.orientation,'landscape').catch(()=>{});
        }catch{}
      }else{
        try{screen.orientation?.unlock?.();}catch{}
      }
    };
    document.addEventListener('fullscreenchange',handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange',handleFullscreenChange);
    return ()=>{
      document.removeEventListener('fullscreenchange',handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange',handleFullscreenChange);
      try{screen.orientation?.unlock?.();}catch{}
    };
  },[]);

  const allTitles = useMemo(()=>{
    const map = new Map();
    [...SEED,...movies,...shows].forEach(t=>map.set(titleIdentity(t) || `${t.mediaType||'movie'}-${t.tmdbId||t.imdbId||t.id}`,t));
    const catalogue=[...map.values()];
    if(!permissionsReady||permissions.unrestricted)return catalogue;
    const rules=permissions.rules||[];
    const allows=rules.filter(r=>r.effect==='allow');
    const denies=rules.filter(r=>r.effect==='deny');
    const matches=(rule,t)=>{
      if(rule.rule_type==='title')return rule.rule_value===`${t.mediaType==='tv'?'tv':'movie'}:${t.tmdbId||t.imdbId||t.id}`;
      if(rule.rule_type==='media_type')return rule.rule_value===t.mediaType;
      if(rule.rule_type==='genre')return (t.genres||[]).some(g=>g.toLowerCase()===rule.rule_value.toLowerCase());
      return false;
    };
    return catalogue.filter(t=>allows.some(r=>matches(r,t))&&!denies.some(r=>matches(r,t)));
  },[movies,shows,permissions,permissionsReady]);

  const [heroDay,setHeroDay]=useState(()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()));
  useEffect(()=>{
    const refreshDay=()=>setHeroDay(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()));
    const timer=setInterval(refreshDay,60000);
    window.addEventListener('focus',refreshDay);
    return ()=>{clearInterval(timer);window.removeEventListener('focus',refreshDay);};
  },[]);
  const featuredMovies = useMemo(()=>{
    const today=new Date();
    const recentCutoff=new Date(today);
    recentCutoff.setDate(recentCutoff.getDate()-365);
    const recent=allTitles.filter(t=>t.mediaType==='movie'&&t.backdrop&&Number(t.rating)>=8&&Number(t.voteCount)>=50&&t.releaseDate&&new Date(t.releaseDate)>=recentCutoff&&new Date(t.releaseDate)<=today);
    const highlyRated=allTitles.filter(t=>t.mediaType==='movie'&&t.backdrop&&Number(t.rating)>=8&&Number(t.voteCount)>=100);
    const pool=recent.length>=6?recent:highlyRated;
    const dailyHash=value=>{
      let hash=2166136261;
      for(let i=0;i<value.length;i++){hash^=value.charCodeAt(i);hash=Math.imul(hash,16777619);}
      return hash>>>0;
    };
    return [...pool].sort((a,b)=>dailyHash(`${heroDay}:${a.tmdbId||a.id}`)-dailyHash(`${heroDay}:${b.tmdbId||b.id}`)).slice(0,12);
  },[allTitles,heroDay]);
  const heroSlides=featuredMovies;
  const featured=heroSlides[heroIndex%Math.max(1,heroSlides.length)]||{name:`This year's hits are loading`,year:new Date().getFullYear(),mediaType:'movie',rating:'—',genres:[],overview:'The latest releases for this year are being gathered. Please refresh shortly.',backdrop:'',poster:''};
  useEffect(()=>{
    if(route.kind!=='home'||heroSlides.length<2||!preferences.autoRotate||preferences.reduceMotion)return;
    const timer=setInterval(()=>setHeroIndex(i=>(i+1)%heroSlides.length),8500);
    return ()=>clearInterval(timer);
  },[route.kind,heroSlides.length,preferences.autoRotate,preferences.reduceMotion]);

  // Warm the browser cache for all hero backdrops before the carousel advances.
  useEffect(()=>{
    const images=heroSlides.map(movie=>movie.backdrop||movie.poster).filter(Boolean).map(src=>{
      const image=new Image();
      image.decoding='async';
      image.src=src;
      if(image.decode)image.decode().catch(()=>{});
      return image;
    });
    return ()=>{images.length=0;};
  },[heroSlides]);

  useEffect(()=>{writeJsonStorage('qwerty-catalog-movies-v2',movies);},[movies]);
  useEffect(()=>{writeJsonStorage('qwerty-catalog-series-v2',shows);},[shows]);
  useEffect(()=>{writeJsonStorage('qwerty-watchlist-v4',saved);},[saved]);
  useEffect(()=>{writeJsonStorage('qwerty-watchlist-snapshots-v1',savedSnapshots);},[savedSnapshots]);
  useEffect(()=>{writeJsonStorage('prism-recent-v1',recentTitles.slice(0,30));},[recentTitles]);

  useEffect(()=>{
    const onPop=()=>{setRoute(parseRoute(window.location.pathname, window.location.search));setMenuOpen(false);};
    window.addEventListener('popstate',onPop);
    return ()=>window.removeEventListener('popstate',onPop);
  },[]);
  useEffect(()=>{
    if(route.kind==='search') setQuery(route.query||'');
    if(route.kind==='detail'){setSeason(route.season||1);setEpisode(route.episode||1);}
  },[route]);

  useEffect(()=>{
    let cancelled=false;
    const load=async()=>{
      const cachedMovies=(()=>{try{return JSON.parse(localStorage.getItem('qwerty-catalog-movies-v2')||'[]')}catch{return []}})();
      const cachedShows=(()=>{try{return JSON.parse(localStorage.getItem('qwerty-catalog-series-v2')||'[]')}catch{return []}})();
      if(cachedMovies.length||cachedShows.length)setCatalogState('cached');
      const nextMovies=new Map(); const nextShows=new Map();
      const add=(kind,item)=>{
        if(!item)return;
        const key=item.tmdbId||item.imdbId||item.id;
        (kind==='movie'?nextMovies:nextShows).set(String(key),item);
      };
      const discover=(kind,page,extra={},label='general',anime=false,sortBy='popularity.desc')=>{
        const params=new URLSearchParams({path:`discover/${kind}`,page:String(page),sort_by:sortBy,...extra});
        return fetch(`/api/tmdb?${params.toString()}`,{credentials:'same-origin'})
          .then(r=>r.json().then(data=>{if(!r.ok)throw new Error(data.error||`TMDb ${label} discovery failed`);return data;}))
          .then(data=>({source:'tmdb',kind,data,anime}));
      };
      try{
        const requests=[];
        // Broad fallback catalogue.
        for(const kind of ['movie','series'])for(const skip of [0,20,40,60,80]){
          const suffix=skip?`/skip=${skip}`:'';
          requests.push(fetch(`https://v3-cinemeta.strem.io/catalog/${kind}/top${suffix}.json`)
            .then(r=>{if(!r.ok)throw new Error(`Catalog ${r.status}`);return r.json();})
            .then(data=>({source:'cinemeta',kind,data})));
        }
        for(const kind of ['movie','tv'])for(const page of [1,2,3])requests.push(discover(kind,page));
        // High-quality recent releases feed the home hero. Fetch independently of the
        // general catalogue so new 8+ rated films can enter the daily rotation.
        const today=new Date().toISOString().slice(0,10);
        const recentStart=new Date();recentStart.setDate(recentStart.getDate()-365);
        const recentStartKey=recentStart.toISOString().slice(0,10);
        for(const page of [1,2,3])requests.push(discover('movie',page,{'primary_release_date.gte':recentStartKey,'primary_release_date.lte':today,'vote_average.gte':'8','vote_count.gte':'50'},'highly-rated-recent',false,'primary_release_date.desc'));
        for(const page of [1,2])requests.push(discover('movie',page,{'vote_average.gte':'8','vote_count.gte':'100'},'highly-rated',false,'vote_average.desc'));
        // Region-specific shelves: do not infer country from the global top charts.
        // India spans several original languages, so query each language rather
        // than treating the global charts as an Indian catalogue.
        for(const language of ['hi','ta','te','ml','bn','mr','kn'])for(const page of [1,2])
          requests.push(discover('movie',page,{with_original_language:language,region:'IN'},'Indian'));
        for(const page of [1,2])
          requests.push(discover('tv',page,{with_origin_country:'IN'},'Indian'));
        // Korean titles are reliably identified by their original language.
        for(const kind of ['movie','tv'])for(const page of [1,2])
          requests.push(discover(kind,page,{with_original_language:'ko'},'Korean'));
        // Targeted genre discovery keeps specialist shelves populated even when
        // the global popular pages happen not to contain enough matching titles.
        const genreFeeds=[
          {movie:'28|12',tv:'10759'},
          {movie:'878|14',tv:'10765'},
          {movie:'27|53',tv:'27|53'},
          {movie:'80|9648',tv:'80|9648'}
        ];
        for(const feed of genreFeeds)for(const kind of ['movie','tv'])for(const page of [1,2])
          requests.push(discover(kind,page,{with_genres:feed[kind]},'genre'));
        // Japanese animation remains its own dedicated collection.
        for(const kind of ['movie','tv'])for(const page of [1,2])
          requests.push(discover(kind,page,{with_genres:'16',with_original_language:'ja'},'anime',true));

        const results=await Promise.allSettled(requests);
        for(const result of results){
          if(result.status!=='fulfilled')continue;
          const {source,kind,data,anime}=result.value;
          const mediaType=kind==='series'?'series':kind;
          const rawItems=Array.isArray(data.results)?data.results:(Array.isArray(data.metas)?data.metas:[]);
          for(const raw of rawItems){
            const item=source==='tmdb'?normaliseTmdb(raw,kind,anime):normalise(raw,mediaType);
            add(kind==='tv'||kind==='series'?'series':'movie',item);
          }
        }
        if(cancelled)return;
        if(nextMovies.size)setMovies(previous=>mergeCatalogPage(previous,[...nextMovies.values()],CATALOGUE_TARGET));
        if(nextShows.size)setShows(previous=>mergeCatalogPage(previous,[...nextShows.values()],CATALOGUE_TARGET));
        setCatalogState(nextMovies.size||nextShows.size||cachedMovies.length||cachedShows.length?'ready':'offline');
      }catch(err){
        console.warn('Catalogue enrichment failed',err);
        if(!cancelled)setCatalogState(nextMovies.size||nextShows.size||cachedMovies.length||cachedShows.length?'ready':'offline');
      }
    };
    load();return()=>{cancelled=true;};
  },[]);

  const loadMore = useCallback(async(kind)=>{
    if(kind!=='movie' && kind!=='series') return;
    if(pageRequests.current.has(kind)) return;
    const isMovie=kind==='movie';
    const currentOffset=isMovie?movieOffset:seriesOffset;
    const existingCount=isMovie?movies.length:shows.length;
    const hasMore=isMovie?movieHasMore:seriesHasMore;
    if(!hasMore || !hasCatalogueCapacity(existingCount)) {
      if(isMovie)setMovieHasMore(false); else setSeriesHasMore(false);
      return;
    }
    pageRequests.current.add(kind);
    setLoadingMore(previous=>({...previous,[kind]:true}));
    setCatalogNotice('');
    try{
      const url=`https://v3-cinemeta.strem.io/catalog/${kind}/top/skip=${currentOffset}.json`;
      const response=await fetch(url);
      if(!response.ok) throw new Error(`Catalogue request failed (${response.status})`);
      const data=await response.json();
      const metas=Array.isArray(data.metas)?data.metas:[];
      const incoming=metas.map(raw=>normalise(raw,kind)).filter(Boolean);
      const currentItems=isMovie?movies:shows;
      const mergedItems=mergeCatalogPage(currentItems,incoming,CATALOGUE_TARGET);
      const cacheKey=isMovie?'qwerty-catalog-movies-v2':'qwerty-catalog-series-v2';
      const cacheSaved=writeJsonStorage(cacheKey,mergedItems);
      if(isMovie)setMovies(mergedItems); else setShows(mergedItems);
      const nextOffset=nextCatalogOffset(currentOffset,metas.length);
      if(isMovie){
        setMovieOffset(nextOffset);
        setMovieHasMore(metas.length===CATALOGUE_PAGE_SIZE && nextOffset<CATALOGUE_TARGET);
      }else{
        setSeriesOffset(nextOffset);
        setSeriesHasMore(metas.length===CATALOGUE_PAGE_SIZE && nextOffset<CATALOGUE_TARGET);
      }
      if(cacheSaved){
        const progress=readJsonStorage('qwerty-catalog-progress-v1',{});
        writeJsonStorage('qwerty-catalog-progress-v1',{...progress,[isMovie?'movies':'series']:nextOffset,[isMovie?'moviesDone':'seriesDone']:metas.length!==CATALOGUE_PAGE_SIZE});
      }
      if(metas.length===0)setCatalogNotice(`The source returned no more ${isMovie?'movies':'series'}.`);
      else if(!cacheSaved)setCatalogNotice('Loaded this batch for this session, but browser storage is full. Later pages will be fetched again after a refresh.');
      else if(incoming.length===0)setCatalogNotice('This page contained no new valid titles. You can continue to the next page.');
      else setCatalogState('ready');
    }catch(error){
      console.warn('Could not load another catalogue page',error);
      setCatalogNotice(`Could not load more ${isMovie?'movies':'series'}. Check your connection and try again.`);
    }finally{
      pageRequests.current.delete(kind);
      setLoadingMore(previous=>({...previous,[kind]:false}));
    }
  },[movieOffset,seriesOffset,movies,shows,movieHasMore,seriesHasMore]);

  useEffect(()=>{
    if(route.kind!=='search' || !(route.query||'').trim()) {
      setTmdbResults([]);
      setTmdbSearchState('idle');
      return;
    }
    const controller = new AbortController();
    const term = (route.query || '').trim();
    setTmdbSearchState('loading');
    Promise.all(['movie','tv'].map(async mediaType=>{
      const params = new URLSearchParams({path:`search/${mediaType}`,query:term,page:'1'});
      const response = await fetch(`/api/tmdb?${params.toString()}`,{signal:controller.signal});
      const data = await response.json();
      if(!response.ok) throw new Error(data.error || 'TMDb search failed.');
      return (data.results||[]).map(item=>normaliseTmdb(item,mediaType)).filter(Boolean);
    })).then(groups=>{
      if(controller.signal.aborted)return;
      const merged = groups.flat().sort((a,b)=>Number(b.rating)-Number(a.rating));
      setTmdbResults(merged);
      setTmdbSearchState('ready');
    }).catch(error=>{
      if(controller.signal.aborted)return;
      console.warn('TMDb search unavailable',error);
      setTmdbResults([]);
      setTmdbSearchState('error');
    });
    return ()=>controller.abort();
  },[route.kind,route.query]);

  useEffect(()=>{
    if(route.kind!=='detail' || route.mediaType!=='tv' || !/^\d+$/.test(String(route.id||''))) { setTmdbShowInfo(null); setTmdbSeasonInfo(null); setTmdbSeasonState('idle'); return; }
    const controller=new AbortController();
    fetch(`/api/tmdb?${new URLSearchParams({path:`tv/${route.id}`}).toString()}`,{signal:controller.signal})
      .then(async response=>{const data=await response.json();if(!response.ok)throw new Error(data.error||'Could not load series seasons.');return data;})
      .then(data=>{if(!controller.signal.aborted)setTmdbShowInfo(data);})
      .catch(error=>{if(!controller.signal.aborted){console.warn('TMDb series metadata unavailable',error);setTmdbShowInfo(null);}});
    return ()=>controller.abort();
  },[route.kind,route.id,route.mediaType]);

  useEffect(()=>{
    if(route.kind!=='detail' || route.mediaType!=='tv' || !/^\d+$/.test(String(route.id||'')) || !Number.isFinite(Number(season))) { setTmdbSeasonInfo(null);setTmdbSeasonState('idle');return; }
    const controller=new AbortController(); setTmdbSeasonState('loading');
    fetch(`/api/tmdb?${new URLSearchParams({path:`tv/${route.id}/season/${season}`}).toString()}`,{signal:controller.signal})
      .then(async response=>{const data=await response.json();if(!response.ok)throw new Error(data.error||'Could not load episodes.');return data;})
      .then(data=>{if(!controller.signal.aborted){setTmdbSeasonInfo(data);setTmdbSeasonState('ready');}})
      .catch(error=>{if(!controller.signal.aborted){console.warn('TMDb episode list unavailable',error);setTmdbSeasonInfo(null);setTmdbSeasonState('error');}});
    return ()=>controller.abort();
  },[route.kind,route.id,route.mediaType,season]);

  const navigate = useCallback((path)=>{
    if(path === -1){
      if(window.history.length > 1) window.history.back();
      else { window.history.replaceState({},'', '/'); setRoute(parseRoute('/', '')); }
      return;
    }
    window.history.pushState({},'',path);
    setRoute(parseRoute(window.location.pathname, window.location.search)); setMenuOpen(false); window.scrollTo({top:0,behavior:'auto'});
  },[]);

  const resolveTitle = useCallback((r)=>{
    if(!r || r.kind!=='detail') return null;
    const found=allTitles.find(t=>titleMatchesRoute(t,r));
    if(found) return found;
    const parsedId=parseMediaId(r.id);
    return {id:r.id,tmdbId:parsedId?.kind==='tmdb'?parsedId.value:null,imdbId:parsedId?.kind==='imdb'?parsedId.value:null,name:`${r.mediaType==='tv'?'Series':'Movie'} ${r.id}`,year:'—',type:r.mediaType==='tv'?'TV Show':'Movie',mediaType:r.mediaType,genres:['Explore'],genre:'Explore',rating:'—',runtime:'',poster:'',backdrop:'',overview:'This title was opened by its catalogue ID. Details may appear when metadata is available.',tagline:'NOW SHOWING'};
  },[allTitles,recentTitles]);

  useEffect(()=>{
    const numericId=/^\d+$/.test(String(route.id||''));
    const alreadyKnown=route.kind==='detail' && allTitles.some(t=>titleMatchesRoute(t,route));
    if(route.kind!=='detail' || !numericId || alreadyKnown){
      setTmdbDetail(null);setTmdbDetailState('idle');return;
    }
    const controller=new AbortController();
    const mediaType=route.mediaType==='tv'?'tv':'movie';
    setTmdbDetail(null);setTmdbDetailState('loading');
    const params=new URLSearchParams({path:mediaType+'/'+route.id});
    fetch('/api/tmdb?'+params.toString(),{credentials:'same-origin',signal:controller.signal})
      .then(async response=>{const data=await response.json();if(!response.ok)throw new Error(data.error||'TMDb title lookup failed ('+response.status+').');return data;})
      .then(data=>{if(controller.signal.aborted)return;const title=normaliseTmdb(data,mediaType);setTmdbDetail(title);setTmdbDetailState(title?'ready':'error');})
      .catch(error=>{if(!controller.signal.aborted){console.error('GRAND LINE TMDb detail lookup failed:',error);setTmdbDetail(null);setTmdbDetailState('error');}});
    return ()=>controller.abort();
  },[route.kind,route.id,route.mediaType,allTitles]);

  const requestedTitle=resolveTitle(route);
  const remoteDetailAllowed = Boolean(tmdbDetail && (permissions.unrestricted || ((permissions.rules||[]).some(r=>r.effect==='allow' && (r.rule_type==='media_type' && r.rule_value===tmdbDetail.mediaType || r.rule_type==='title' && r.rule_value===`${tmdbDetail.mediaType}:${tmdbDetail.tmdbId}` || r.rule_type==='genre' && (tmdbDetail.genres||[]).some(g=>g.toLowerCase()===String(r.rule_value).toLowerCase()))) && !(permissions.rules||[]).some(r=>r.effect==='deny' && (r.rule_type==='media_type' && r.rule_value===tmdbDetail.mediaType || r.rule_type==='title' && r.rule_value===`${tmdbDetail.mediaType}:${tmdbDetail.tmdbId}` || r.rule_type==='genre' && (tmdbDetail.genres||[]).some(g=>g.toLowerCase()===String(r.rule_value).toLowerCase()))))));
  const selected=requestedTitle&&allTitles.some(t=>titleIdentity(t)===titleIdentity(requestedTitle))?requestedTitle:(remoteDetailAllowed?tmdbDetail:null);
  const listForRoute = useMemo(()=>{
    if(route.kind==='settings') return [];
    if(route.kind==='watchlist'){
      const live=allTitles.filter(t=>isTitleSaved(t,saved));
      const liveKeys=new Set(live.map(titleIdentity));
      const snapshots=savedSnapshots.filter(entry=>saved.includes(entry.key)&&!liveKeys.has(entry.key)&&entry.title).map(entry=>entry.title);
      return [...live,...snapshots];
    }
    if(route.kind==='search'){
      const local=allTitles.filter(t=>`${t.name} ${(t.genres||[]).join(' ')} ${t.year} ${t.language||''} ${t.country||''}`.toLowerCase().includes((route.query||query).toLowerCase()));
      const remoteAllowed = tmdbResults.filter(t => {
        if (permissions.unrestricted) return true;
        const matchesPermissionRule = rule => {
          if (rule.rule_type === 'media_type') return rule.rule_value === t.mediaType;
          if (rule.rule_type === 'title') return rule.rule_value === String(t.mediaType) + ':' + String(t.tmdbId);
          if (rule.rule_type === 'genre') return (t.genres || []).some(g => g.toLowerCase() === String(rule.rule_value).toLowerCase());
          return false;
        };
        const rules = permissions.rules || [];
        return rules.some(rule => rule.effect === 'allow' && matchesPermissionRule(rule))
          && !rules.some(rule => rule.effect === 'deny' && matchesPermissionRule(rule));
      });
      const seen=new Set(local.map(t=>titleIdentity(t)));
      return [...local,...remoteAllowed.filter(t=>!seen.has(titleIdentity(t)))];
    }
    if(route.kind==='catalog')return allTitles.filter(t=>route.section==='Anime'?t.type==='Anime':route.section==='TV Show'?t.mediaType==='tv'&&t.type!=='Anime':t.mediaType==='movie'&&t.type!=='Anime');
    return allTitles;
  },[allTitles,route,query,saved,savedSnapshots,tmdbResults,permissions]);

  const toggleSaved=(t)=>{
    const key=titleIdentity(t);
    if(!key) return;
    const aliases=titleAliases(t).map(alias=>`legacy:${alias}`);
    const currentlySaved=isTitleSaved(t,saved);
    if(currentlySaved){
      setSaved(previous=>previous.filter(value=>value!==key&&!aliases.includes(value)));
      setSavedSnapshots(previous=>previous.filter(entry=>entry.key!==key));
    }else{
      setSaved(previous=>[...new Set([...previous.filter(value=>!aliases.includes(value)),key])]);
      const snapshot=makeTitleSnapshot(t);
      setSavedSnapshots(previous=>[...previous.filter(entry=>entry.key!==key),{key,title:snapshot}]);
    }
  };
  const openTitle=(t)=>{
    const id=t.tmdbId||t.imdbId||t.id;
    const type=t.mediaType==='tv'?'tv':'movie';
    const resumeSeason=t._resumeSeason||1,resumeEpisode=t._resumeEpisode||1;
    const path=routeToPath(type,id,resumeSeason,resumeEpisode);
    if(!path) return;
    setSeason(resumeSeason);setEpisode(resumeEpisode);
    const key=titleIdentity(t);
    if(key)setRecentTitles(previous=>[{key,title:makeTitleSnapshot(t),watchedAt:Date.now(),season:resumeSeason,episode:resumeEpisode},...previous.filter(entry=>entry.key!==key)].slice(0,30));
    navigate(path);
  };
  const playerId=selected?(selected.tmdbId||selected.imdbId||route.id):'';
  const playerUrl=selected? (selected.mediaType==='tv'
    ?`https://nxsha.space/embed/tv/${encodeURIComponent(playerId)}/${season}/${episode}?disable_dl_button=true&disable_app_ad=true&color=%23a77bff`
    :`https://nxsha.space/embed/movie/${encodeURIComponent(playerId)}?disable_dl_button=true&disable_app_ad=true&color=%23a77bff`):'';

  const submitSearch=(e)=>{e?.preventDefault();navigate(`/search?q=${encodeURIComponent(query.trim())}`);};
  const updateEpisode=(which,value)=>{
    const nextSeason=which==='season'?Math.max(1,Math.min(99,Number(value)||1)):season;
    const nextEpisode=which==='season'?1:which==='episode'?Math.max(1,Math.min(999,Number(value)||1)):episode;
    setSeason(nextSeason);setEpisode(nextEpisode);
    if(selected){
      const key=titleIdentity(selected);
      if(key)setRecentTitles(previous=>[{key,title:makeTitleSnapshot(selected),watchedAt:Date.now(),season:nextSeason,episode:nextEpisode},...previous.filter(entry=>entry.key!==key)].slice(0,30));const id=selected.tmdbId||selected.imdbId||route.id;const path=routeToPath('tv',id,nextSeason,nextEpisode);if(path){window.history.replaceState({},'',path);setRoute(parseRoute(window.location.pathname,window.location.search));}}
  };
  const rows=useMemo(()=>{
    const movieList=allTitles.filter(t=>t.mediaType==='movie'&&t.type!=='Anime');
    const showList=allTitles.filter(t=>t.mediaType==='tv'&&t.type!=='Anime');
    const animeList=allTitles.filter(t=>t.type==='Anime');
    const high=allTitles.filter(t=>Number(t.rating)>=8).sort((a,b)=>Number(b.rating)-Number(a.rating));
    const byGenre=(name)=>allTitles.filter(t=>(t.genres||[]).some(g=>g.toLowerCase()===name.toLowerCase()));
    const india = allTitles.filter(t=>['hi','ta','te','ml','bn','mr','kn'].includes(t.language) || /india|in/.test(t.country));
    const korean = allTitles.filter(t=>t.language==='ko' || /korea|kr/.test(t.country));
    const continueItems=recentTitles.map(entry=>({...entry.title,_resumeSeason:entry.season||1,_resumeEpisode:entry.episode||1}));
    const rows = [
      ...(continueItems.length?[{title:'Continue Watching',items:continueItems.slice(0,12)}]:[]),
      {title:'🔥 Trending Movies',items:movieList.slice(0,24)},
      {title:'Popular TV Shows',items:showList.slice(0,24)},
      {title:'Anime Universe',items:animeList.slice(0,24)},
      {title:'💰 Box Office & Fan Favourites',items:movieList.filter(t=>Number(t.rating)>=7.5).slice(0,24)},
      {title:'🏅 Critically Acclaimed',items:high.slice(0,24)},
      {title:'🌀 Mind-Bending Stories',items:byGenre('Science Fiction').concat(byGenre('Mystery')).slice(0,24)},
      {title:'⚔️ Action-Packed',items:byGenre('Action').concat(byGenre('Adventure')).slice(0,24)},
      {title:'🚀 Sci-Fi & Fantasy',items:byGenre('Science Fiction').concat(byGenre('Fantasy')).slice(0,24)},
      {title:'👻 Horror & Thrillers',items:byGenre('Horror').concat(byGenre('Thriller')).slice(0,24)},
      {title:'❤️ Romantic Hits',items:byGenre('Romance').slice(0,24)},
      {title:'😂 Comedy Time',items:byGenre('Comedy').slice(0,24)},
      {title:'🔍 Crime & Mystery',items:byGenre('Crime').concat(byGenre('Mystery')).slice(0,24)},
      {title:'🇮🇳 Indian Cinema',items:india.slice(0,24)},
      {title:'🎎 Korean Picks',items:korean.slice(0,24)},
      {title:'🎨 Must-Watch Animation',items:byGenre('Animation').slice(0,24)}
    ];
    const seenOnHome=new Set();
    const takeUnique=(items)=>{
      const selected=[];
      for(const item of items){
        const key=titleIdentity(item)||`${item.mediaType||'movie'}:${item.tmdbId||item.imdbId||item.id||item.name}`;
        if(seenOnHome.has(key))continue;
        seenOnHome.add(key);
        selected.push(item);
        if(selected.length===12)break;
      }
      return selected;
    };
    return rows.map(row=>({...row,items:takeUnique(row.items)})).filter(row=>row.items.length);
  },[allTitles]);

  if(!permissionsReady)return <div className="q-auth-screen"><div className="q-auth-card"><span className="q-mark">☠</span><p>Loading your content permissions…</p></div></div>;
  return <div className="q-app" data-theme={activeTheme} data-festival={preferences.autoFestivalTheme&&currentFestival?currentFestival.id:""} data-motion={preferences.reduceMotion?'reduced':'full'} data-card-density={preferences.compactCards?'compact':'comfortable'} data-show-ratings={preferences.showRatings?'yes':'no'}>
    <header className="q-nav">
      <button className="q-brand" onClick={(event)=>{navigate('/');event.currentTarget.blur();}} aria-label="GRAND LINE home"><span className="q-mark"><Play size={21} fill="currentColor"/></span><span className="q-brand-label">GRAND LINE</span></button>
      <button className="q-mobile-toggle" onClick={()=>setMenuOpen(v=>!v)} aria-label="Toggle menu">{menuOpen?<X/>:<Menu/>}</button>
      <nav className={menuOpen?'q-links open':'q-links'} aria-label="Main navigation">
        {navItems.map(({label,path,icon:Icon})=><button title={label} key={path} className={(path==='/'?route.kind==='home':path==='/movies'?route.section==='Movie'&&route.kind==='catalog':path==='/tv'?route.section==='TV Show'&&route.kind==='catalog':path==='/anime'?route.section==='Anime'&&route.kind==='catalog':path==='/settings'?route.kind==='settings':route.kind==='watchlist')?'active':''} onClick={(event)=>{navigate(path);setMenuOpen(false);event.currentTarget.blur();}}><Icon size={19}/><span className="q-link-label">{label}</span></button>)}
      </nav>
    </header>
    <form className="q-search" onSubmit={submitSearch}><Search size={19}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search titles..." aria-label="Search catalogue"/><button type="submit">Go</button></form>

    {route.kind==='detail'&&!selected&&/^\d+$/.test(String(route.id||''))&&!allTitles.some(t=>titleMatchesRoute(t,route))&&tmdbDetailState!=='error'&&tmdbDetailState!=='ready' ? <main className="q-results-page"><div className="q-empty"><Compass size={30}/><h1>Loading title…</h1><p>Fetching title details and checking your Grand Line access.</p></div></main> : route.kind==='detail'&&!selected ? <main className="q-results-page"><div className="q-empty"><Compass size={30}/><h1>Title not available</h1><p>This title isn't included in your Grand Line access permissions.</p><button className="q-primary" onClick={()=>navigate('/')}>Back to your library</button></div></main> : selected ? <main className="q-detail">
      <button className="q-back" onClick={()=>navigate(-1)}><ArrowLeft size={16}/> Back to browse</button>
      <section className="q-detail-hero" style={{'--detail-backdrop':`url(${selected.backdrop||selected.poster||''})`}}>
        <div className="q-detail-content">
          <span className="q-eyebrow"><span className="q-live-dot"/> A GRAND LINE ORIGINAL</span>
          <h1>{selected.name}</h1>
          <div className="q-meta"><span><Star size={14} fill="currentColor"/> {selected.rating}</span><i/>{selected.year}<i/>{selected.mediaType==='tv'?'TV Series':'Movie'}<i/>{(selected.genres||[]).slice(0,2).join(' · ')}</div>
          <p>{selected.overview}</p>
        </div>
        {selected.poster&&<div className="q-detail-poster"><img src={selected.poster} alt={`${selected.name} poster`}/></div>}
      </section>
      <section className="q-player-area" id="q-player" style={{'--detail-backdrop':`url(${selected.backdrop||selected.poster||''})`}}>
        <div className="q-section-head"><div><span className="q-eyebrow">NOW PLAYING</span><h2>Watch on <em>GRAND LINE</em></h2></div><span className="q-provider"><i/> NXsha EMBED</span></div>

        <div className="q-iframe-wrap"><iframe key={playerUrl} src={playerUrl} title={`Watch ${selected.name}`} sandbox="allow-scripts allow-same-origin allow-forms allow-presentation allow-orientation-lock" allow="autoplay; fullscreen; picture-in-picture" allowFullScreen referrerPolicy="no-referrer"/></div>
        {selected.mediaType==='tv'&&<div className="q-tv-browser"><div className="q-tv-toolbar"><div className="q-tv-count"><strong>{tmdbShowInfo?.number_of_seasons ?? '—'}</strong><span>Seasons</span><i>·</i><strong>{tmdbSeasonInfo?.episodes?.length ?? '—'}</strong><span>Selected season</span><i>·</i><strong>{(tmdbShowInfo?.seasons||[]).reduce((total,item)=>total+(Number(item.episode_count)||0),0)||'—'}</strong><span>Total episodes</span></div><label>Season <select value={season} onChange={e=>updateEpisode('season',e.target.value)}>{(tmdbShowInfo?.seasons||[]).filter(item=>item.season_number>0).map(item=><option key={item.id||item.season_number} value={item.season_number}>Season {item.season_number} · {item.episode_count} episodes</option>)}</select></label><label>Episode <input type="number" min="1" max={tmdbSeasonInfo?.episodes?.length||999} value={episode} onChange={e=>updateEpisode('episode',e.target.value)}/></label><button type="button" className="q-episode-step" onClick={()=>updateEpisode('episode',episode-1)} disabled={episode<=1}>Previous</button><button type="button" className="q-episode-step" onClick={()=>updateEpisode('episode',episode+1)} disabled={Boolean(tmdbSeasonInfo?.episodes?.length&&episode>=tmdbSeasonInfo.episodes.length)}>Next episode <ChevronRight size={14}/></button></div><div className="q-tv-episode-list"><div className="q-tv-list-heading"><strong>Season {season} episodes</strong><span>{tmdbSeasonState==='loading'?'Loading episodes…':tmdbSeasonInfo?.episodes?.length?tmdbSeasonInfo.episodes.length+' episodes':'Episode guide unavailable'}</span></div>{(tmdbSeasonInfo?.episodes||[]).map(item=><button type="button" key={item.id||item.episode_number} className={Number(episode)===item.episode_number?'q-tv-episode active':'q-tv-episode'} onClick={()=>updateEpisode('episode',item.episode_number)}><span className="q-tv-episode-number">{item.episode_number}</span>{item.still_path?<img src={'https://image.tmdb.org/t/p/w300'+item.still_path} alt=""/>:<span className="q-tv-no-still">GRAND LINE</span>}<span className="q-tv-episode-copy"><strong>{item.name||'Episode '+item.episode_number}</strong><small>{item.air_date||'Release date unavailable'}{item.runtime?' · '+item.runtime+' min':''}</small><span>{item.overview||'No episode description available.'}</span></span><span className="q-tv-play"><Play size={15} fill="currentColor"/></span></button>)}</div></div>}
        <p className="q-fineprint"><Info size={13}/> Playback availability depends on Nxsha and its third-party providers. Only embed content you are authorized to access or make available.</p>
      </section>
    </main> : <main>
      {route.kind==='home'&&<>
        <section className="q-hero q-hero-carousel" style={{'--hero-backdrop':`url(${featured.backdrop||featured.poster||''})`}}>
          <div key={featured.tmdbId||featured.id||featured.name} className="q-hero-art" style={{backgroundImage:`url("${featured.backdrop||featured.poster||''}")`}}/>
          <div className="q-hero-shade"/><div key={featured.tmdbId||featured.id||featured.name} className="q-hero-copy q-hero-copy-enter"><span className="q-eyebrow"><span className="q-live-dot"/> NOW BOARDING · LATEST FILMS</span><p className="q-feature-label">FEATURED MOVIE · {String(heroIndex%Math.max(1,heroSlides.length)+1).padStart(2,'0')} / {String(heroSlides.length).padStart(2,'0')}</p><h1>{featured.name}</h1><div className="q-meta"><span><Star size={14} fill="currentColor"/> {featured.rating}</span><i/>{featured.year}<i/>Movie<i/>{(featured.genres||[]).slice(0,2).join(' · ')}</div><p className="q-hero-desc">{featured.overview}</p><div className="q-detail-actions">{heroSlides.length>0?<><button className="q-primary" onClick={()=>openTitle(featured)}><Play size={17} fill="currentColor"/> Watch now</button><button className="q-secondary" onClick={()=>toggleSaved(featured)}><Plus size={16}/> My List</button></>:<span className="q-hero-loading">Gathering this year's popular releases…</span>}{heroSlides.length>1&&<button className="q-icon-btn" title="Next featured movie" onClick={()=>setHeroIndex(i=>(i+1)%heroSlides.length)}><ChevronRight size={18}/></button>}</div></div>
          <div className="q-hero-bottom"><span>GRAND LINE · THE SEA OF CINEMA</span>{heroSlides.length>1&&<div className="q-hero-controls"><button className="q-hero-arrow" aria-label="Previous featured movie" onClick={()=>setHeroIndex(i=>(i-1+heroSlides.length)%heroSlides.length)}>‹</button><div className="q-hero-dots">{heroSlides.map((movie,index)=><button key={movie.tmdbId||movie.id||index} className={index===heroIndex%heroSlides.length?'active':''} aria-label={`Show ${movie.name}`} onClick={()=>setHeroIndex(index)}/>)}</div><button className="q-hero-arrow" aria-label="Next featured movie" onClick={()=>setHeroIndex(i=>(i+1)%heroSlides.length)}>›</button></div>}</div>
        </section>
        <div className="q-catalog-shell">
          <div className="q-statusline">{catalogState==='loading'?<><LoaderCircle className="spin" size={14}/> Loading movie and series catalogues…</>:catalogState==='offline'?'Showing saved titles. Catalogue source unavailable.':catalogState==='cached'?'Showing cached catalogue while refreshing…':`Catalogue updated · ${allTitles.filter(t=>t.mediaType==='movie').length.toLocaleString()} movies · ${allTitles.filter(t=>t.mediaType==='tv').length.toLocaleString()} series`}</div>
          {rows.map((row,i)=><Shelf key={row.title} row={row} onOpen={openTitle} saved={saved} onSave={toggleSaved} index={i}/>) }
        </div>
      </>}
      {route.kind==='settings'&&<section className="q-results-page q-settings-page">
        <div className="q-results-heading"><div><span className="q-eyebrow">YOUR GRAND LINE</span><h1>Settings</h1><p>Make the sea of cinema feel like yours. Changes save automatically on this device.</p></div><span className="q-settings-saved" role="status">{settingsSaved?'✓ SAVED':'LOCAL PREFERENCES'}</span></div>
        <div className="q-settings-layout">
          <section className="q-settings-section"><div className="q-settings-section-head"><span className="q-settings-icon"><Palette size={20}/></span><div><h2>Appearance</h2><p>Choose the atmosphere of your GRAND LINE.</p></div></div>
            <div className="q-theme-options">
              <button type="button" className={preferences.theme==='ocean'?'selected':''} onClick={()=>updatePreference('theme','ocean')}><span className="q-theme-swatch ocean"/><b>Deep Ocean</b><small>Navy & brass</small></button>
              <button type="button" className={preferences.theme==='violet'?'selected':''} onClick={()=>updatePreference('theme','violet')}><span className="q-theme-swatch violet"/><b>Arcane Violet</b><small>Midnight & violet</small></button>
              <button type="button" className={preferences.theme==='contrast'?'selected':''} onClick={()=>updatePreference('theme','contrast')}><span className="q-theme-swatch contrast"/><b>High Contrast</b><small>Sharper surfaces</small></button>
            </div>
          </section>
          <section className="q-settings-section"><div className="q-settings-section-head"><span className="q-settings-icon"><SlidersHorizontal size={20}/></span><div><h2>Experience</h2><p>Control motion and browsing behaviour.</p></div></div>
            <div className="q-setting-list">
              <div className="q-setting-row"><div><b>Automatic festival themes</b><small>{currentFestival?`Currently celebrating ${currentFestival.label} · India time`:'Automatically switch the site atmosphere for Indian and seasonal festivals.'}</small></div><button type="button" role="switch" aria-checked={preferences.autoFestivalTheme} className={preferences.autoFestivalTheme?'q-switch on':'q-switch'} onClick={()=>updatePreference('autoFestivalTheme',!preferences.autoFestivalTheme)}><span/></button></div>
              <div className="q-setting-row"><div><b>Auto-rotate featured movies</b><small>Automatically advance the home hero carousel.</small></div><button type="button" role="switch" aria-checked={preferences.autoRotate} className={preferences.autoRotate?'q-switch on':'q-switch'} onClick={()=>updatePreference('autoRotate',!preferences.autoRotate)}><span/></button></div>
              <div className="q-setting-row"><div><b>Reduce motion</b><small>Disable automatic movement and minimise transitions.</small></div><button type="button" role="switch" aria-checked={preferences.reduceMotion} className={preferences.reduceMotion?'q-switch on':'q-switch'} onClick={()=>updatePreference('reduceMotion',!preferences.reduceMotion)}><span/></button></div>
            </div>
          </section>
          <section className="q-settings-section"><div className="q-settings-section-head"><span className="q-settings-icon"><Clapperboard size={20}/></span><div><h2>Catalogue</h2><p>Adjust how titles appear while browsing.</p></div></div>
            <div className="q-setting-list">
              <div className="q-setting-row"><div><b>Compact poster cards</b><small>Fit more titles across each shelf.</small></div><button type="button" role="switch" aria-checked={preferences.compactCards} className={preferences.compactCards?'q-switch on':'q-switch'} onClick={()=>updatePreference('compactCards',!preferences.compactCards)}><span/></button></div>
              <div className="q-setting-row"><div><b>Show ratings</b><small>Display TMDb scores on poster cards.</small></div><button type="button" role="switch" aria-checked={preferences.showRatings} className={preferences.showRatings?'q-switch on':'q-switch'} onClick={()=>updatePreference('showRatings',!preferences.showRatings)}><span/></button></div>
            </div>
          </section>
          <div className="q-settings-footer"><span><b>Preferences are stored locally</b><small>They apply to this browser and device only.</small></span><button type="button" className="q-settings-reset" onClick={()=>setPreferences({theme:'ocean',autoFestivalTheme:true,autoRotate:true,reduceMotion:false,compactCards:false,showRatings:true})}><RotateCcw size={14}/> Reset to defaults</button></div>
        </div>
      </section>}
      {route.kind==='notFound'&&<section className="q-results-page q-not-found"><div className="q-empty"><Compass size={30}/><h1>Lost at sea?</h1><p>Check the URL or head back to the GRAND LINE homepage.</p><button className="q-primary" onClick={()=>navigate('/')}>Return to the deck</button></div></section>}
      {(route.kind==='catalog'||route.kind==='watchlist'||route.kind==='search')&&<section className="q-results-page">
        <div className="q-results-heading"><div><span className="q-eyebrow">GRAND LINE LIBRARY</span><h1>{route.kind==='watchlist'?'My Watchlist':route.kind==='search'?`Search results`:route.section==='TV Show'?'TV Shows':route.section==='Anime'?'Anime':'Movies'}</h1><p>{route.kind==='search'?`Results for “${route.query}” · ${tmdbSearchState==='loading'?'Searching TMDb…':tmdbSearchState==='ready'?'TMDb catalogue search':''}`:route.kind==='watchlist'?'Your saved titles, ready for the next voyage.':'Chart the catalogue and discover your next favourite.'}</p></div><span>{listForRoute.length} TITLES</span></div>
        <div className="q-results-grid">{listForRoute.map((item,i)=><PosterCard key={`${item.mediaType}-${item.tmdbId||item.imdbId||item.id}`} item={item} onOpen={openTitle} saved={saved} onSave={toggleSaved}/>)}</div>
        {!listForRoute.length&&<div className="q-empty">{route.kind==='search'&&tmdbSearchState==='loading'?<><LoaderCircle className="spin"/><h2>Searching TMDb…</h2></>:route.kind==='search'&&tmdbSearchState==='error'?<><Compass size={28}/><h2>TMDb search unavailable</h2><p>Check the TMDB_BEARER_TOKEN Vercel setting and redeploy GRAND LINE.</p></>:catalogState==='loading'?<><LoaderCircle className="spin"/><h2>Loading catalogue…</h2></>:<><Compass size={28}/><h2>No titles found</h2><p>Try another search or visit another section.</p></>}</div>}
        {(route.kind==='catalog'||route.kind==='search')&&<div className="q-load-more-wrap">
          {catalogNotice&&<p className="q-load-more-note" role="status">{catalogNotice}</p>}
          {(route.kind==='search'||route.section==='Movie'||route.section==='Anime')&&<button className="q-load-more" onClick={()=>loadMore('movie')} disabled={loadingMore.movie||!movieHasMore||!hasCatalogueCapacity(movies.length)}>{loadingMore.movie?<><LoaderCircle className="spin" size={15}/> Loading movies…</>:movieHasMore?`Load more movies · ${allTitles.filter(t=>t.mediaType==='movie').length.toLocaleString()} loaded`:'No more movies from this source'}</button>}
          {(route.kind==='search'||route.section==='TV Show'||route.section==='Anime')&&<button className="q-load-more secondary" onClick={()=>loadMore('series')} disabled={loadingMore.series||!seriesHasMore||!hasCatalogueCapacity(shows.length)}>{loadingMore.series?<><LoaderCircle className="spin" size={15}/> Loading series…</>:seriesHasMore?`Load more series · ${allTitles.filter(t=>t.mediaType==='tv').length.toLocaleString()} loaded`:'No more series from this source'}</button>}
        </div>}
      </section>}
    </main>}
    <footer className="q-footer"><button className="q-brand" onClick={()=>navigate('/')}><span className="q-mark"><Play size={18} fill="currentColor"/></span><span>GRAND LINE</span></button><span>EXPLORE. DISCOVER. SET SAIL.</span><small>Metadata via TMDb & Cinemeta · Player via Nxsha embed</small></footer>
  </div>;
}

function Shelf({row,onOpen,saved,onSave}){
  const viewport=useRef(null);
  return <section className="q-shelf">
    <div className="q-shelf-head"><h2>{row.title}</h2><div className="q-shelf-actions"><button onClick={()=>viewport.current?.scrollBy({left:-650,behavior:'smooth'})} aria-label="Scroll left"><ChevronLeft size={17}/></button><button onClick={()=>viewport.current?.scrollBy({left:650,behavior:'smooth'})} aria-label="Scroll right"><ChevronRight size={17}/></button></div></div>
    <div className="q-row-viewport" ref={viewport}><div className="q-row-track">{row.items.map(item=><PosterCard key={`${item.mediaType}-${item.tmdbId||item.imdbId||item.id}`} item={item} onOpen={onOpen} saved={saved} onSave={onSave}/>)}</div></div>
  </section>;
}

function PosterCard({item,onOpen,saved,onSave}){
  const savedItem=isTitleSaved(item,saved);
  return <article className="q-card"><button className="q-card-poster" onClick={()=>onOpen(item)} title={`Open ${item.name}`}><img src={item.poster||item.art} alt={`${item.name} poster`} loading="lazy" onError={e=>{e.currentTarget.src='https://placehold.co/400x600/171717/eeeeee?text=GRAND%20LINE';}}/><span className="q-card-hover"><span className="q-card-play"><Play size={19} fill="currentColor"/></span><b>{item.name}</b><small>{item.year} · {(item.genres||[]).slice(0,1).join('')}</small></span><span className="q-card-rating"><Star size={11} fill="currentColor"/> {item.rating}</span></button><div className="q-card-info"><span>{item.name}</span><button className={savedItem?'q-save saved':'q-save'} onClick={()=>onSave(item)} title={savedItem?'Remove from watchlist':'Add to watchlist'}>{savedItem?<Check size={15}/>:<Plus size={15}/>} </button></div></article>;
}


function MaintenanceScreen(){
  const reopenAt=1794767400000;
  const [remaining,setRemaining]=useState(()=>Math.max(0,reopenAt-Date.now()));
  useEffect(()=>{const tick=()=>setRemaining(Math.max(0,reopenAt-Date.now()));tick();const timer=setInterval(tick,1000);return ()=>clearInterval(timer);},[]);
  useEffect(()=>{if(remaining===0)window.location.reload();},[remaining]);
  const days=Math.floor(remaining/86400000),hours=Math.floor(remaining%86400000/3600000),minutes=Math.floor(remaining%3600000/60000),seconds=Math.floor(remaining%60000/1000);
  const pad=value=>String(value).padStart(2,'0');
  return <main className="q-maintenance-screen">
    <div className="q-blackhole-scene" aria-hidden="true"><div className="q-blackhole-halo"/><div className="q-blackhole-disk"/><div className="q-blackhole-core"/></div>
    <div className="q-maintenance-content">
      <span className="q-maintenance-brand">GRAND LINE</span>
      <span className="q-maintenance-kicker">A BRIEF PAUSE IN OUR UNIVERSE</span>
      <h1>We’ll be back soon.</h1>
      <p className="q-maintenance-apology">We’re sincerely sorry for the interruption. Grand Line is currently undergoing development as we work to make your experience better. Thank you for your patience and for being part of our journey.</p>
      <p className="q-maintenance-return">We expect to welcome you back on Monday, November 16 at 12:00 AM IST.</p>
      <div className="q-maintenance-countdown" role="timer" aria-label={`${days} days ${hours} hours ${minutes} minutes ${seconds} seconds until reopening`}>
        {[['DAYS',days],['HOURS',hours],['MINUTES',minutes],['SECONDS',seconds]].map(([label,value])=><div className="q-maintenance-time" key={label}><strong>{pad(value)}</strong><span>{label}</span></div>)}
      </div>
      <p className="q-maintenance-contact"><strong>For more details, contact Gaurav.</strong></p>
      <span className="q-maintenance-thanks">THANK YOU FOR UNDERSTANDING</span>
    </div>
  </main>;
}

function AuthGate(){
  const [user,setUser]=useState(null),[checking,setChecking]=useState(true);
  const [id,setId]=useState(''),[password,setPassword]=useState(''),[showPassword,setShowPassword]=useState(false);
  const [error,setError]=useState(''),[busy,setBusy]=useState(false);
  const [members,setMembers]=useState([]),[newId,setNewId]=useState(''),[newPassword,setNewPassword]=useState('');
  const [showNewPassword,setShowNewPassword]=useState(false),[adminError,setAdminError]=useState(''),[adminMessage,setAdminMessage]=useState('');
  const [showAdmin,setShowAdmin]=useState(false),[membersLoading,setMembersLoading]=useState(false);
  const [memberSearch,setMemberSearch]=useState(''),[memberFilter,setMemberFilter]=useState('all');
  const [resetTarget,setResetTarget]=useState(''),[resetPassword,setResetPassword]=useState(''),[busyAction,setBusyAction]=useState('');
  const [analytics,setAnalytics]=useState(null),[analyticsLoading,setAnalyticsLoading]=useState(false);

  const refreshUser=useCallback(async()=>{
    try{
      const response=await fetch('/api/auth/me',{credentials:'same-origin'});
      const data=await response.json();
      const nextUser=response.ok?data.user:null;
      setUser(previous=>{
        // Keep the existing user object when the authenticated identity has not changed.
        // This avoids needless app/permissions updates on the 30-second session check.
        if(previous&&nextUser&&previous.id===nextUser.id&&previous.role===nextUser.role)return previous;
        if(!previous&&!nextUser)return previous;
        return nextUser;
      });
    }catch{setUser(null);}finally{setChecking(false);}
  },[]);
  useEffect(()=>{refreshUser();const timer=setInterval(refreshUser,30000);return ()=>clearInterval(timer);},[refreshUser]);
  const login=async(event)=>{
    event.preventDefault();setBusy(true);setError('');
    try{const response=await fetch('/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify({id,password})});const data=await response.json();if(!response.ok)throw new Error(data.error||'Login failed.');setUser(data.user);setPassword('');}
    catch(err){setError(err.message||'Unable to log in.');}finally{setBusy(false);}
  };
  const logout=async()=>{await fetch('/api/auth/logout',{method:'POST',credentials:'same-origin'}).catch(()=>{});setUser(null);setShowAdmin(false);};
  const loadMembers=async()=>{
    setAdminError('');setMembersLoading(true);
    try{const response=await fetch('/api/admin/members',{credentials:'same-origin'});const data=await response.json();if(!response.ok)throw new Error(data.error||'Could not load accounts.');setMembers(data.members||[]);}
    finally{setMembersLoading(false);}
  };
  const loadAnalytics=async()=>{
    setAnalyticsLoading(true);
    try{
      const response=await fetch('/api/admin/analytics',{credentials:'same-origin',cache:'no-store'});
      const data=await response.json();
      if(!response.ok)throw new Error(data.error||'Could not load analytics.');
      setAnalytics(data);
    }finally{setAnalyticsLoading(false);}
  };
  useEffect(()=>{
    if(user?.role!=='admin'||!showAdmin) return;
    loadMembers().catch(e=>setAdminError(e.message));
    loadAnalytics().catch(e=>setAdminError(e.message));
    const timer=setInterval(()=>{
      loadMembers().catch(e=>setAdminError(e.message));
      loadAnalytics().catch(e=>setAdminError(e.message));
    },30000);
    return ()=>clearInterval(timer);
  },[user,showAdmin]);
  const createMember=async(event)=>{
    event.preventDefault();setAdminError('');setAdminMessage('');setBusyAction('create');
    try{const response=await fetch('/api/admin/members',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify({id:newId.trim().toLowerCase(),password:newPassword})});const data=await response.json();if(!response.ok)throw new Error(data.error||'Could not create account.');setNewId('');setNewPassword('');setShowNewPassword(false);setAdminMessage('Account '+data.member.username+' created successfully.');await loadMembers();}
    catch(e){setAdminError(e.message);}finally{setBusyAction('');}
  };
  const updateMember=async(id,payload)=>{
    setAdminError('');setAdminMessage('');setBusyAction(id);
    try{const response=await fetch('/api/admin/members',{method:'PATCH',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify({id,...payload})});const data=await response.json();if(!response.ok)throw new Error(data.error||'Update failed.');setAdminMessage(payload.password?'Password updated for '+id+'.':'Access updated for '+id+'.');setResetTarget('');setResetPassword('');await loadMembers();}
    catch(e){setAdminError(e.message);}finally{setBusyAction('');}
  };
  const copyAccessId=async(value)=>{
    try{await navigator.clipboard.writeText(value);setAdminMessage('Access ID '+value+' copied.');setAdminError('');}
    catch{setAdminError('Clipboard access is unavailable. Select and copy the Access ID manually.');}
  };
  const visibleMembers=members.filter(member=>{
    const matchesSearch=member.username.toLowerCase().includes(memberSearch.trim().toLowerCase());
    const matchesFilter=memberFilter==='all'||(memberFilter==='enabled'?member.active:!member.active);
    return matchesSearch&&matchesFilter;
  });
  const isOnline=member=>Boolean(member.last_seen)&&Date.now()-new Date(member.last_seen).getTime()<90000;
  const onlineCount=members.filter(isOnline).length;
  const hourlyMax=Math.max(1,...(analytics?.hourlyTraffic||[]).map(slot=>slot.views));
  const activeCount=members.filter(member=>member.active).length,disabledCount=members.length-activeCount;

  if(user&&user.role!=='admin'&&Date.now()<1794767400000)return <MaintenanceScreen/>;
  if(checking)return <div className="q-auth-screen"><div className="q-auth-card"><span className="q-mark">☠</span><p>Checking access…</p></div></div>;
  if(!user)return <div className="q-auth-screen"><form className="q-auth-card" onSubmit={login}>
    <div className="q-auth-brand"><span className="q-mark">☠</span><span>GRAND LINE</span></div>
    <span className="q-eyebrow">THE CAPTAIN'S QUARTERS</span><h1>Welcome back</h1><p>Sign in with the access ID and password you were given.</p>
    <label htmlFor="q-login-id">Access ID</label><input id="q-login-id" autoComplete="username" value={id} onChange={e=>setId(e.target.value)} required maxLength={32}/>
    <label htmlFor="q-login-password">Password</label><div className="q-password-wrap"><input id="q-login-password" type={showPassword?'text':'password'} autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} required/><button className="q-password-toggle" type="button" onClick={()=>setShowPassword(v=>!v)} aria-label={showPassword?'Hide password':'Show password'} aria-pressed={showPassword}>{showPassword?<EyeOff size={18}/>:<Eye size={18}/>}</button></div>
    {error&&<div className="q-auth-error" role="alert">{error}</div>}
    <button className="q-primary q-auth-submit" disabled={busy}>{busy?'Signing in…':'Log in'}</button>
    <small>Access is issued by the Grand Line owner. Public registration is disabled.</small>
  </form></div>;
  return <><div className="q-session-bar"><span>Signed in as <b>{user.id}</b>{user.role==='admin'?' · Owner':''}</span><div>{user.role==='admin'&&<button onClick={()=>setShowAdmin(v=>!v)}>{showAdmin?'Close admin':'Manage access'}</button>}<button onClick={logout}>Log out</button></div></div>
    {showAdmin&&user.role==='admin'&&<section className="q-admin-panel">
      <div className="q-admin-topline"><div><span className="q-eyebrow">GRAND LINE QUARTERDECK</span><h2>Access management</h2><p>Manage invitations, credentials and account access from one place.</p></div><div className="q-admin-top-actions"><span className="q-admin-owner"><span className="q-admin-live-dot"/> OWNER MODE</span><button className="q-admin-refresh" onClick={()=>{loadMembers().catch(e=>setAdminError(e.message));loadAnalytics().catch(e=>setAdminError(e.message));}} disabled={membersLoading||analyticsLoading}>{membersLoading||analyticsLoading?<LoaderCircle className="spin" size={14}/>:<span>↻</span>} Refresh</button></div></div>
      <div className="q-admin-stats"><article className="q-admin-stat"><span>Total members</span><strong>{members.length}</strong><small>Registered crew accounts</small></article><article className="q-admin-stat"><span>Enabled accounts</span><strong className="q-stat-active">{activeCount}</strong><small>Allowed to sign in</small></article><article className="q-admin-stat"><span>Online now</span><strong className="q-stat-online">{onlineCount}</strong><small>Seen in the last 90 seconds</small></article><article className="q-admin-stat"><span>Disabled accounts</span><strong className="q-stat-disabled">{disabledCount}</strong><small>Access currently blocked</small></article></div>
      <div className="q-admin-workspace">
        <section className="q-admin-create-card"><div className="q-admin-section-title"><span className="q-admin-section-icon">＋</span><div><h3>Create an invitation</h3><p>Issue a new private Access ID.</p></div></div>
          <form className="q-admin-create" onSubmit={createMember}>
            <label>ACCESS ID<input placeholder="e.g. friend_01" value={newId} onChange={e=>setNewId(e.target.value.toLowerCase())} minLength={3} maxLength={32} pattern="[a-zA-Z0-9._-]{3,32}" autoComplete="off" required/><small>3–32 letters, numbers, dots, underscores or hyphens.</small></label>
            <label>TEMPORARY PASSWORD<div className="q-admin-password-wrap"><input placeholder="At least 6 characters" type={showNewPassword?'text':'password'} value={newPassword} onChange={e=>setNewPassword(e.target.value)} minLength={6} maxLength={128} autoComplete="new-password" required/><button type="button" onClick={()=>setShowNewPassword(v=>!v)} aria-label={showNewPassword?'Hide password':'Show password'}>{showNewPassword?<EyeOff size={16}/>:<Eye size={16}/>}</button></div><small>Share this password privately with the invited person.</small></label>
            <button className="q-admin-create-submit" disabled={busyAction==='create'}>{busyAction==='create'?<><LoaderCircle className="spin" size={15}/> Creating…</>:<>Create account <Plus size={15}/></>}</button>
          </form>
        </section>
        <section className="q-admin-members-card"><div className="q-admin-members-head"><div><h3>Members</h3><p>{members.length} account{members.length===1?'':'s'} in your private room</p></div><span className="q-admin-count">{visibleMembers.length} shown</span></div>
          <div className="q-admin-toolbar"><input aria-label="Search members" placeholder="Search by Access ID…" value={memberSearch} onChange={e=>setMemberSearch(e.target.value)}/><select aria-label="Filter members" value={memberFilter} onChange={e=>setMemberFilter(e.target.value)}><option value="all">All accounts</option><option value="enabled">Enabled only</option><option value="disabled">Disabled only</option></select></div>
          {adminError&&<p className="q-auth-error" role="alert">{adminError}</p>}{adminMessage&&<p className="q-admin-success" role="status">{adminMessage}</p>}
          {membersLoading?<div className="q-admin-empty"><LoaderCircle className="spin" size={22}/>Loading member list…</div>:visibleMembers.length===0?<div className="q-admin-empty"><span>⌕</span><b>No matching accounts</b><small>Try another search or filter.</small></div>:
          <div className="q-admin-list">{visibleMembers.map(member=><article className="q-admin-member" key={member.username}>
            <div className="q-admin-member-main"><span className="q-admin-avatar">{member.username.slice(0,1).toUpperCase()}</span><span className="q-admin-member-identity"><b>{member.username}</b><small>{member.role==='admin'?'Administrator':'Viewer'}{member.created_at?' · Added '+new Date(member.created_at).toLocaleDateString():''}</small></span><span className={member.active?'q-admin-status is-active':'q-admin-status is-disabled'}><i/>{member.active?'Enabled':'Disabled'}</span><span className={isOnline(member)?'q-admin-presence is-online':'q-admin-presence'}><i/>{isOnline(member)?'Online':'Offline'}</span></div>
            <div className="q-admin-member-actions"><button className="q-admin-copy" onClick={()=>copyAccessId(member.username)} title="Copy Access ID">Copy ID</button>{member.role!=='admin'&&<><button onClick={()=>setResetTarget(resetTarget===member.username?'':member.username)}>Reset password</button><button className={member.active?'q-admin-danger':'q-admin-enable'} onClick={()=>updateMember(member.username,{active:!member.active})} disabled={busyAction===member.username}>{busyAction===member.username?'Saving…':member.active?'Disable access':'Enable access'}</button></>}</div>
            {resetTarget===member.username&&member.role!=='admin'&&<form className="q-admin-reset" onSubmit={e=>{e.preventDefault();updateMember(member.username,{password:resetPassword});}}><label>NEW PASSWORD<input type="password" value={resetPassword} onChange={e=>setResetPassword(e.target.value)} minLength={6} maxLength={128} placeholder="At least 6 characters" autoComplete="new-password" required/></label><button disabled={busyAction===member.username||resetPassword.length<6}>{busyAction===member.username?'Saving…':'Save password'}</button><button type="button" className="q-admin-cancel" onClick={()=>{setResetTarget('');setResetPassword('');}}>Cancel</button></form>}
          </article>)}</div>}
        </section>
      </div>
      <section className="q-admin-analytics">
        <div className="q-admin-analytics-heading"><div><span className="q-eyebrow">INTELLIGENCE & ACTIVITY</span><h3>Grand Line analytics</h3><p>Account-level engagement and page traffic. All times are India Standard Time.</p></div><span className="q-admin-live-label"><i/> Updates every 30 seconds</span></div>
        <div className="q-admin-analytics-stats">
          <article className="q-admin-stat"><span>Unique visitors · 7 days</span><strong>{analytics?.uniqueVisitors7d??'—'}</strong><small>Distinct registered accounts</small></article>
          <article className="q-admin-stat"><span>Page views · 30 days</span><strong>{analytics?.pageViews30d??'—'}</strong><small>Recorded page visits</small></article>
          <article className="q-admin-stat"><span>Daily active accounts</span><strong>{analytics?.dailyActive??'—'}</strong><small>Unique accounts today</small></article>
          <article className="q-admin-stat"><span>Monthly active accounts</span><strong>{analytics?.monthlyActive??'—'}</strong><small>Unique accounts · 30 days</small></article>
        </div>
        <div className="q-admin-analytics-grid">
          <article className="q-admin-chart-card"><div className="q-admin-chart-heading"><div><h4>Traffic by hour</h4><p>Page views across the last 7 days · IST</p></div><b>{analytics?.pageViews7d??'—'} views</b></div>
            {analyticsLoading&&!analytics?<div className="q-admin-analytics-empty">Gathering traffic data…</div>:<div className="q-admin-hour-chart">{(analytics?.hourlyTraffic||[]).map((slot,index)=><div className="q-admin-hour-col" key={slot.hour} title={slot.hour+': '+slot.views+' views'}><div className="q-admin-hour-track"><i style={{height:(slot.views/hourlyMax*100)+'%'}}/></div>{index%3===0&&<small>{slot.hour}</small>}</div>)}</div>}
          </article>
          <article className="q-admin-chart-card"><div className="q-admin-chart-heading"><div><h4>Daily traffic</h4><p>Page views · last 7 days</p></div></div>
            <div className="q-admin-daily-chart">{(analytics?.dailyTraffic||[]).map(day=><div className="q-admin-day-col" key={day.date}><b>{day.views}</b><i style={{height:(day.views/Math.max(1,...(analytics?.dailyTraffic||[]).map(item=>item.views))*100)+'%'}}/><small>{day.label}</small></div>)}</div>
          </article>
        </div>
        <div className="q-admin-analytics-grid q-admin-analytics-lists">
          <article className="q-admin-chart-card"><div className="q-admin-chart-heading"><div><h4>Most visited pages</h4><p>Popular destinations · last 30 days</p></div></div>
            {(analytics?.topPages||[]).length?<div className="q-admin-top-pages">{analytics.topPages.map(page=><div key={page.path}><span title={page.path}>{page.path}</span><b>{page.views}</b></div>)}</div>:<div className="q-admin-analytics-empty">Page traffic will appear after accounts start using Grand Line.</div>}
          </article>
          <article className="q-admin-chart-card"><div className="q-admin-chart-heading"><div><h4>Recent account activity</h4><p>Each login is a separate account, not a profile</p></div><b>{analytics?.activeNow??0} online</b></div>
            {(analytics?.accounts||[]).length?<div className="q-admin-activity-list">{analytics.accounts.slice(0,8).map(account=><div key={account.user_id}><span className={account.online?'q-admin-activity-dot online':'q-admin-activity-dot'}/><span><b>{account.username}</b><small>{account.role==='admin'?'Administrator':'Viewer'} · {account.last_seen?new Date(account.last_seen).toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'short'}):'No activity recorded'}</small></span><em>{account.online?'Online':account.active?'Offline':'Disabled'}</em></div>)}</div>:<div className="q-admin-analytics-empty">No account activity yet.</div>}
          </article>
        </div>
        <p className="q-admin-privacy-note">Privacy: analytics records account ID, page path and timestamp only. No IP addresses, fingerprints, passwords or search terms are collected.</p>
      </section>
      <div className="q-admin-footnote"><span>🔒</span> Passwords are managed securely by Supabase Auth. Grand Line never displays existing passwords.</div>
    </section>}
    <QwertyApp user={user}/>
  </>;
}
createRoot(document.getElementById('root')).render(<AuthGate/>);

