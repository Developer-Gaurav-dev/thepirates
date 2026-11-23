import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {createRoot} from 'react-dom/client';
import {
  Search, Play, Plus, Check, ChevronRight, ChevronLeft, Film, Tv,
  Clapperboard, Menu, X, ArrowLeft, Bookmark, Star, Info,
  LoaderCircle, Home, Compass, Settings, Palette, SlidersHorizontal, RotateCcw, ArrowRight, LogOut, ShieldCheck, ThumbsUp, ThumbsDown, Skull
} from 'lucide-react';
import { isTitleSaved, makeTitleSnapshot, migrateWatchlist, titleIdentity, titleMatchesRoute, parseMediaId } from './lib/identity.js';
import { parseRoute, routeToPath } from './lib/routes.js';
import { readArrayStorage, readJsonStorage, writeJsonStorage } from './lib/storage.js';
import { CATALOGUE_TARGET, CATALOGUE_PAGE_SIZE, mergeCatalogPage, nextCatalogOffset, hasCatalogueCapacity } from './lib/catalog.js';
import { DEFAULT_SEARCH_FILTERS, SEARCH_GENRES, SEARCH_LANGUAGES, filterSearchTitles } from './lib/discovery.js';
import { useTitleSearch } from './lib/useTitleSearch.js';
import './style.css';
import AuthGate from './AuthGate.jsx';
import HeroCarousel from './HeroCarousel.jsx';
import { canViewTitle } from './lib/permissions.js';
import { loadCatalogPages } from './lib/catalog-loader.js';
import { useWatchlist } from './lib/useWatchlist.js';
import { useRecommendations } from './lib/useRecommendations.js';
import './recommendations.css';
import ExploreSeas from './ExploreSeas.jsx';
import TitleTrailer from './TitleTrailer.jsx';
import TastePreferences from './TastePreferences.jsx';
import ContinueWatching from './ContinueWatching.jsx';
import WatchingControls from './WatchingControls.jsx';
import { ShipBroadcasts } from './ShipStatus.jsx';
import { useProfilePreferences } from './lib/useProfilePreferences.js';
import { useWatching } from './lib/useWatching.js';
import { followingEpisode } from './lib/episodes.js';
import { focusPoster } from './lib/focus-navigation.js';
import './platform.css';


const IMAGE = 'https://image.tmdb.org/t/p';
const SEED = [
  {tmdbId:550,name:'Fight Club',year:1999,type:'Movie',mediaType:'movie',genres:['Drama'],rating:'8.8',runtime:'2h 19m',poster:`${IMAGE}/w500/pB8BM7pdSp6B6Ih7QZ4DrQ3PmJK.jpg`,backdrop:`${IMAGE}/w1280/hZkgoQYus5vegHoetLkCJzb17zJ.jpg`,overview:'An insomniac office worker and a devil-may-care soap maker form an underground fight club that evolves into something much more.',tagline:'Mischief. Mayhem. Soap.'},
  {tmdbId:693134,name:'Dune: Part Two',year:2024,type:'Movie',mediaType:'movie',genres:['Science Fiction','Adventure'],rating:'8.5',runtime:'2h 46m',poster:`${IMAGE}/w500/1pdfLvkbY9ohJlCjQH2CZjjYVvJ.jpg`,backdrop:`${IMAGE}/w1280/eZ239CUp1d6OryZEBPnO2n87gMG.jpg`,overview:'Paul Atreides unites with Chani and the Fremen while seeking revenge against the conspirators who destroyed his family.',tagline:'Long live the fighters.'},
  {tmdbId:414906,name:'The Batman',year:2022,type:'Movie',mediaType:'movie',genres:['Crime','Drama'],rating:'7.8',runtime:'2h 56m',poster:`${IMAGE}/w500/74xTEgt7R36Fpooo50r9T25onhq.jpg`,backdrop:`${IMAGE}/w1280/rvtdN5XkWAfGX6xDuPL6yYS2seK.jpg`,overview:'Batman ventures into Gotham City’s underworld when a sadistic killer leaves behind a trail of cryptic clues.',tagline:'Unmask the truth.'},
  {tmdbId:157336,name:'Interstellar',year:2014,type:'Movie',mediaType:'movie',genres:['Science Fiction','Drama'],rating:'8.7',runtime:'2h 49m',poster:`${IMAGE}/w500/yQvGrMoipbRoddT0ZR8tPoR7NfX.jpg`,backdrop:`${IMAGE}/w1280/8sNiAPPYU14PUepFNeSNGUTiHW.jpg`,overview:'A team of explorers travels beyond this galaxy to discover whether mankind has a future among the stars.',tagline:'Mankind was born on Earth. It was never meant to die here.'},
  {tmdbId:569094,name:'Spider-Man: Across the Spider-Verse',year:2023,type:'Movie',mediaType:'movie',genres:['Animation','Action'],rating:'8.6',runtime:'2h 20m',poster:`${IMAGE}/w500/8Vt6mWEReuy4Of61Lnj5Xj704m8.jpg`,backdrop:`${IMAGE}/w1280/4HodYYKEIsGOdinkGi2Ucz6X9i0.jpg`,overview:'Miles Morales catapults across the Multiverse, where he encounters a team of Spider-People.',tagline:'Destiny is written in the stars.'},
  {tmdbId:872585,name:'Oppenheimer',year:2023,type:'Movie',mediaType:'movie',genres:['Drama','History'],rating:'8.1',runtime:'3h 0m',poster:`${IMAGE}/w500/ptpr0kGAckfQkJeJIt8st5dglvd.jpg`,backdrop:`${IMAGE}/w1280/rLb2cwF3Pazuxaj0sRXQ037tGI1.jpg`,overview:'The story of J. Robert Oppenheimer and his role in the development of the atomic bomb.',tagline:'The world forever changes.'},
  {tmdbId:299534,name:'Avengers: Endgame',year:2019,type:'Movie',mediaType:'movie',genres:['Adventure','Science Fiction'],rating:'8.2',runtime:'3h 1m',poster:`${IMAGE}/w500/or06FN3Dka5tukK1e9sl16pB3iy.jpg`,backdrop:`${IMAGE}/w1280/7RyHsO4yDXtBv1zUU3mTpHeQ0d5.jpg`,overview:'After the devastating events of Infinity War, the Avengers assemble once more to reverse the damage.',tagline:'Part of the journey is the end.'},
  {tmdbId:94605,name:'Arcane',year:2021,type:'Anime',mediaType:'tv',genres:['Animation','Drama','Fantasy'],rating:'9.0',runtime:'2 Seasons',poster:`${IMAGE}/w500/fqldf2t8ztc9aiwn3k6mlX3tvRT.jpg`,backdrop:`${IMAGE}/w1280/5cvnxEHT3e39DvT6ARw4GNCFrB0.jpg`,overview:'Set in utopian Piltover and the oppressed underground of Zaun, two sisters fight on opposing sides of a conflict.',tagline:'Every legend has a price.'},
  {tmdbId:100088,name:'The Last of Us',year:2023,type:'TV Show',mediaType:'tv',genres:['Drama','Action'],rating:'8.6',runtime:'2 Seasons',poster:`${IMAGE}/w500/dmo6TYuuJgaYinXBPjrgG9mB5od.jpg`,backdrop:`${IMAGE}/w1280/lY2DhbA7Hy44fAKddr06UrXWWaQ.jpg`,overview:'Joel and Ellie traverse a post-apocalyptic world and form an unlikely bond.',tagline:'When you are lost in the darkness, look for the light.'},
  {tmdbId:372058,name:'Your Name.',year:2016,type:'Anime',mediaType:'movie',genres:['Animation','Romance'],rating:'8.5',runtime:'1h 46m',poster:`${IMAGE}/w500/q719jXXEzOoYaps6babgKnONONX.jpg`,backdrop:`${IMAGE}/w1280/mMtUybQ6hL24FXo0F3Z4j2KG7kZ.jpg`,overview:'Two teenagers share a profound, magical connection upon discovering they are swapping bodies.',tagline:'A story that transcends time.'},
  {tmdbId:916224,name:'Suzume',year:2022,type:'Anime',mediaType:'movie',genres:['Animation','Adventure'],rating:'7.7',runtime:'2h 2m',poster:`${IMAGE}/w500/zBGngvb9PbdR1BlE2dnCZbT0sVC.jpg`,backdrop:`${IMAGE}/w1280/4tdV5AeojEdbvn6VpeQrbuDlmzs.jpg`,overview:'A young woman travels across Japan closing mysterious doors that unleash disasters.',tagline:'Doors are closing. Time to say goodbye.'},
];

const navItems = [
  {label:'Home',path:'/',icon:Home},
  {label:'Movies',path:'/movies',icon:Film},
  {label:'TV Shows',path:'/tv',icon:Tv},
  {label:'Anime',path:'/anime',icon:Clapperboard},
  {label:'Watchlist',path:'/watchlist',icon:Bookmark},
  {label:'Explore',path:'/explore',icon:Compass},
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
    country: (Array.isArray(meta.origin_country)?meta.origin_country:Array.isArray(meta.production_countries)?meta.production_countries.map(c=>c.iso_3166_1):[]).join(',').toLowerCase(), certification: String(meta.certification || meta.content_rating || (mediaType==='tv' ? meta.content_ratings?.results?.find(x=>x.iso_3166_1==='US')?.rating : meta.release_dates?.results?.find(x=>x.iso_3166_1==='US')?.release_dates?.find(x=>x.certification)?.certification) || '').toUpperCase(), rating: meta.vote_average ? Number(meta.vote_average).toFixed(1) : '—',
    runtime: meta.runtime ? `${meta.runtime} min` : mediaType === 'tv' ? 'Series' : 'Feature film',
    poster, backdrop, overview: meta.overview || 'Discover this title and explore its details.',
    tagline: meta.tagline || 'DISCOVER YOUR NEXT FAVOURITE'
  };
}

const SEASONAL_COLLECTIONS = {
  halloween: {
    label: 'HALLOWEEN EDITION',
    description: 'A little fright, a lot of movie night.',
    ids: ['424139','9487','1091','419430','493922','346364','474350','694','348','23827','4232','138843','91586','882598'],
    genres: ['horror','thriller','mystery']
  },
  winter: {
    label: 'WINTER WATCHLIST',
    description: 'Big adventures and cosy nights in.',
    ids: ['106','107','1585','508943','329865'],
    genres: ['fantasy','adventure','family']
  },
  spring: {
    label: 'SPRING PICKS',
    description: 'Fresh starts, bright stories and new adventures.',
    ids: [],
    genres: ['comedy','romance','adventure']
  },
  summer: {
    label: 'SUMMER EDITION',
    description: 'Sunny escapes, road trips and blockbuster nights.',
    ids: [],
    genres: ['adventure','comedy','action']
  },
  monsoon: {
    label: 'MONSOON EDITION',
    description: 'Rainy-day comfort, big adventures and stories worth staying in for.',
    ids: [],
    genres: ['drama','thriller','romance']
  },
  autumn: {
    label: 'AUTUMN EDITION',
    description: 'Golden evenings, fresh discoveries and unforgettable movie nights.',
    ids: [],
    genres: ['drama','adventure','mystery']
  },
  valentine: {
    label: 'VALENTINE EDITION',
    description: 'For the hopeless romantics and happy endings.',
    ids: [],
    genres: ['romance']
  }
};

function getCurrentSeasonalCollection(date = new Date()) {
  // Use India Standard Time so every visitor sees the same edition, regardless of device timezone.
  const parts = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    month: 'numeric',
    day: 'numeric'
  }).formatToParts(date);
  const month = Number(parts.find(part => part.type === 'month')?.value);
  const day = Number(parts.find(part => part.type === 'day')?.value);

  // Short event windows take priority over the broader Indian seasonal calendar.
  if ((month === 10 && day >= 20) || (month === 11 && day <= 5)) return SEASONAL_COLLECTIONS.halloween;
  if (month === 2 && day >= 7 && day <= 14) return SEASONAL_COLLECTIONS.valentine;
  if (month === 12 || month <= 2) return SEASONAL_COLLECTIONS.winter;
  if (month === 3) return SEASONAL_COLLECTIONS.spring;
  if (month >= 4 && month <= 5) return SEASONAL_COLLECTIONS.summer;
  if (month >= 6 && month <= 9) return SEASONAL_COLLECTIONS.monsoon;
  return SEASONAL_COLLECTIONS.autumn;
}

const INITIAL_CATALOG_PROGRESS = readJsonStorage('qwerty-catalog-progress-v1', {});
const INITIAL_MOVIES = readArrayStorage('qwerty-catalog-movies-v2').filter(item => item && typeof item === 'object' && item.mediaType === 'movie' && typeof item.name === 'string' && titleIdentity(item));
const INITIAL_SHOWS = readArrayStorage('qwerty-catalog-series-v2').filter(item => item && typeof item === 'object' && item.mediaType === 'tv' && typeof item.name === 'string' && titleIdentity(item));
const STORED_WATCHLIST_V4 = readJsonStorage('qwerty-watchlist-v4', null);
const INITIAL_WATCHLIST = Array.isArray(STORED_WATCHLIST_V4)
  ? { keys: STORED_WATCHLIST_V4.filter(value => typeof value === 'string'), snapshots: readArrayStorage('qwerty-watchlist-snapshots-v1').filter(entry => entry && typeof entry.key === 'string' && entry.title && typeof entry.title === 'object') }
  : migrateWatchlist(readArrayStorage('qwerty-watchlist-v3'), [...SEED, ...INITIAL_MOVIES, ...INITIAL_SHOWS]);

function QwertyApp({user,profile,onSwitchProfile,onLogout,onManageAccess,onCloseAdmin,adminOpen,sessionNotice,adminPanel,announcements=[]}){
  const [permissions,setPermissions]=useState(user.role==='admin'?{unrestricted:true,rules:[]}:{unrestricted:false,rules:[]});
  const [permissionsReady,setPermissionsReady]=useState(user.role==='admin');
  const [permissionError,setPermissionError]=useState('');
  const [permissionRetry,setPermissionRetry]=useState(0);
  useEffect(()=>{
    if(user.role==='admin'){setPermissions({unrestricted:true,rules:[]});setPermissionsReady(true);return;}
    let cancelled=false, pending=false;
    const load=async()=>{
      if(pending)return;
      pending=true;
      try{
        const response=await fetch('/api/auth/permissions',{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(12000)});
        const data=await response.json();
        if(!response.ok)throw new Error();
        if(!cancelled){setPermissions(data);setPermissionsReady(true);setPermissionError('');}
      }catch{if(!cancelled){setPermissions({unrestricted:false,rules:[]});setPermissionsReady(true);setPermissionError('Could not verify your title access. Retry to reload your library.');}}
      finally{pending=false;}
    };
    const visible=()=>{if(document.visibilityState==='visible')load();};
    load();const timer=setInterval(visible,30000);window.addEventListener('focus',visible);
    return ()=>{cancelled=true;clearInterval(timer);window.removeEventListener('focus',visible);};
  },[user,permissionRetry]);
  const [route,setRoute] = useState(()=>parseRoute(window.location.pathname, window.location.search));
  const [movies,setMovies] = useState(INITIAL_MOVIES);
  const [shows,setShows] = useState(INITIAL_SHOWS);
  const [catalogState,setCatalogState] = useState('loading');
  const [movieOffset,setMovieOffset] = useState(()=>Math.max(CATALOGUE_PAGE_SIZE, Number(INITIAL_CATALOG_PROGRESS.movies)||0));
  const [seriesOffset,setSeriesOffset] = useState(()=>Math.max(CATALOGUE_PAGE_SIZE, Number(INITIAL_CATALOG_PROGRESS.series)||0));
  const [movieHasMore,setMovieHasMore] = useState(()=>INITIAL_CATALOG_PROGRESS.moviesDone!==true);
  const [seriesHasMore,setSeriesHasMore] = useState(()=>INITIAL_CATALOG_PROGRESS.seriesDone!==true);
  const [loadingMore,setLoadingMore] = useState({movie:false,series:false});
  const [catalogNotice,setCatalogNotice] = useState('');
  const [searchFilters,setSearchFilters] = useState(DEFAULT_SEARCH_FILTERS);
  const titleSearch = useTitleSearch({ active: route.kind === 'search', query: route.query || '', mediaType: searchFilters.mediaType, normalize: normaliseTmdb });
  const tmdbResults = titleSearch.items;
  const [tmdbDetail,setTmdbDetail] = useState(null);
  const [tmdbDetailState,setTmdbDetailState] = useState('idle');
  const [detailRetry,setDetailRetry] = useState(0);
  const [tmdbShowInfo,setTmdbShowInfo] = useState(null);
  const [tmdbSeasonInfo,setTmdbSeasonInfo] = useState(null);
  const [tmdbSeasonState,setTmdbSeasonState] = useState('idle');
  const pageRequests = useRef(new Set());
  const [query,setQuery] = useState('');
  const watchlist = useWatchlist(user.userId, profile.id, profile.accessToken, INITIAL_WATCHLIST, onSwitchProfile);
  const profileTaste = useProfilePreferences({profileId:profile.id,profileAccessToken:profile.accessToken,onProfileLocked:onSwitchProfile});
  const recommendationState = useRecommendations({active:route.kind==='home',profileId:profile.id,profileAccessToken:profile.accessToken,onProfileLocked:onSwitchProfile});
  const [resumeRequest,setResumeRequest] = useState(null),[reportNotice,setReportNotice] = useState(''),[reporting,setReporting] = useState(false);
  const [continuingKey,setContinuingKey] = useState(''),[continuationError,setContinuationError] = useState('');
  const continuationRevision = useRef(0);
  const playerFrame = useRef(null);
  const saveTaste=async value=>{if(await profileTaste.savePreferences(value))recommendationState.refresh();};
  const activity=async(type,title=null)=>{
    try{
      const response=await fetch('/api/activity',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','X-Profile-Access':profile.accessToken},signal:AbortSignal.timeout(10000),body:JSON.stringify({profileId:profile.id,type,...(title?{titleKey:titleIdentity(title),mediaType:title.mediaType,server:playbackServer||'Auto'}:{})})});
      return response.ok;
    }catch{return false;}
  };
  useEffect(()=>{activity('page_view');},[route.kind,route.id,route.query]);
  const { saved, savedSnapshots, toggleSaved } = watchlist;
  const [recentTitles,setRecentTitles] = useState(()=>readArrayStorage(`grand-line-recent:${profile.id}`).filter(entry=>entry&&entry.title&&typeof entry.title.name==='string'&&titleIdentity(entry.title)===entry.key));
  const [confirmHistoryDelete,setConfirmHistoryDelete] = useState(false);
  const [historyError,setHistoryError] = useState('');
  const [deletingHistory,setDeletingHistory] = useState(false);
  const historyRevision = useRef(0), historyWrites = useRef(new Set()), historyDeleting = useRef(false), historyCurrent = useRef(true);
  useEffect(()=>{historyCurrent.current=true;return()=>{historyCurrent.current=false;};},[]);
  const requestHistory=async(url,options={})=>{
    const response=await fetch(url,{...options,credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json','X-Profile-Access':profile.accessToken},signal:AbortSignal.timeout(15000)});
    const data=await response.json();
    if(response.status===423&&historyCurrent.current)onSwitchProfile();
    if(!response.ok)throw new Error(data.error||'Could not sync watch history. Try again.');
    return data;
  };
  const recordRecent=(title,resumeSeason=1,resumeEpisode=1)=>{
    const key=titleIdentity(title);if(!key||historyDeleting.current)return;
    historyRevision.current++;
    const snapshot=makeTitleSnapshot(title);
    setRecentTitles(previous=>[{key,title:snapshot,watchedAt:Date.now(),season:resumeSeason,episode:resumeEpisode},...previous.filter(entry=>entry.key!==key)].slice(0,30));
    const pending=requestHistory('/api/watch-history',{method:'POST',body:JSON.stringify({profileId:profile.id,key,title:snapshot,season:resumeSeason,episode:resumeEpisode})})
      .catch(error=>{if(historyCurrent.current)setHistoryError(error.message);}).finally(()=>historyWrites.current.delete(pending));
    historyWrites.current.add(pending);
  };
  const clearWatchHistory=async()=>{
    if(historyDeleting.current)return;
    historyDeleting.current=true;historyRevision.current++;setDeletingHistory(true);setHistoryError('');
    try{
      await watching.clearWith(async()=>{
        await Promise.all([...historyWrites.current]);
        await requestHistory('/api/watch-history',{method:'DELETE',body:JSON.stringify({profileId:profile.id})});
      });
      if(!historyCurrent.current)return;
      writeJsonStorage(`grand-line-recent:${profile.id}`,[]);setRecentTitles([]);setConfirmHistoryDelete(false);setHistoryError('');recommendationState.refresh();watching.refresh();
    }catch(error){if(historyCurrent.current)setHistoryError(error.message);}
    finally{historyDeleting.current=false;if(historyCurrent.current)setDeletingHistory(false);}
  };
  const [menuOpen,setMenuOpen] = useState(false);
  useEffect(()=>{
    if(!menuOpen)return;
    const frame=requestAnimationFrame(()=>document.querySelector('#main-navigation button')?.focus());
    const dismiss=event=>{if(event.key==='Escape'){setMenuOpen(false);document.querySelector('.q-mobile-toggle')?.focus();}};
    document.addEventListener('keydown',dismiss);
    return ()=>{cancelAnimationFrame(frame);document.removeEventListener('keydown',dismiss);};
  },[menuOpen]);
  const [season,setSeason] = useState(route.season||1);
  const [episode,setEpisode] = useState(route.episode||1);
  const [playbackServer,setPlaybackServer] = useState(()=>{try{return localStorage.getItem('grand-line-server:'+profile.id)??'Nitro - [Multi-Lang]';}catch{return 'Nitro - [Multi-Lang]';}});
  const [systemReducedMotion,setSystemReducedMotion] = useState(()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(()=>{const media=window.matchMedia('(prefers-reduced-motion: reduce)');const update=()=>setSystemReducedMotion(media.matches);media.addEventListener('change',update);return ()=>media.removeEventListener('change',update);},[]);
  const [preferences,setPreferences]=useState(()=>{
    const legacy=readJsonStorage('grand-line-preferences-v1',{});
    const stored=readJsonStorage('grand-line-preferences-v2',{...legacy,theme:legacy?.theme==='contrast'?'contrast':'violet'});
    return {theme:'violet',autoRotate:true,reduceMotion:false,compactCards:false,showRatings:true,...stored};
  });
  const [settingsSaved,setSettingsSaved]=useState(false);
  const updatePreference=(key,value)=>setPreferences(previous=>({...previous,[key]:value}));
  useEffect(()=>{const stored=writeJsonStorage('grand-line-preferences-v2',preferences);setSettingsSaved(stored?true:null);if(!stored)return;const timer=setTimeout(()=>setSettingsSaved(false),1600);return ()=>clearTimeout(timer);},[preferences]);

  const allTitles = useMemo(()=>{
    const map = new Map();
    [...SEED,...movies,...shows].forEach(t=>map.set(titleIdentity(t) || `${t.mediaType||'movie'}-${t.tmdbId||t.imdbId||t.id}`,t));
    const catalogue=[...map.values()];
    if(!permissionsReady)return [];
    if(permissions.unrestricted)return catalogue;
    return catalogue.filter(title=>canViewTitle(title,permissions));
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
  const heroFallback={name:catalogState==='loading'?'Finding your next watch…':'Your next story starts here',year:new Date().getFullYear(),mediaType:'movie',rating:'—',genres:[],overview:catalogState==='loading'?'We’re opening the catalogue. Your next favourite is on its way.':'Explore the catalogue to find a title included in your access.',backdrop:'',poster:''};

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

  useEffect(()=>{if(writeJsonStorage('qwerty-catalog-movies-v2',movies))writeJsonStorage('qwerty-catalog-progress-v1',{...readJsonStorage('qwerty-catalog-progress-v1',{}),movies:movieOffset,moviesDone:!movieHasMore});},[movies,movieOffset,movieHasMore]);
  useEffect(()=>{if(writeJsonStorage('qwerty-catalog-series-v2',shows))writeJsonStorage('qwerty-catalog-progress-v1',{...readJsonStorage('qwerty-catalog-progress-v1',{}),series:seriesOffset,seriesDone:!seriesHasMore});},[shows,seriesOffset,seriesHasMore]);

  useEffect(()=>{writeJsonStorage(`grand-line-recent:${profile.id}`,recentTitles.slice(0,30));},[recentTitles,profile.id]);
  useEffect(()=>{
    let cancelled=false;
    const revision=historyRevision.current;
    requestHistory(`/api/watch-history?profileId=${encodeURIComponent(profile.id)}`).then(data=>{if(cancelled||revision!==historyRevision.current||!Array.isArray(data.entries))return;const remote=data.entries.map(row=>({key:row.title_key,title:row.title,watchedAt:new Date(row.last_watched_at).getTime(),season:row.season||1,episode:row.episode||1}));setRecentTitles(previous=>{const merged=new Map(remote.map(entry=>[entry.key,entry]));previous.forEach(entry=>{if(!merged.has(entry.key))merged.set(entry.key,entry);});return [...merged.values()].sort((a,b)=>(b.watchedAt||0)-(a.watchedAt||0)).slice(0,30);});}).catch(error=>{if(!cancelled&&revision===historyRevision.current)setHistoryError(error.message);});
    return()=>{cancelled=true;};
  },[profile.id]);

  useEffect(()=>{
    const onPop=()=>{continuationRevision.current++;setContinuingKey('');setRoute(parseRoute(window.location.pathname, window.location.search));setMenuOpen(false);};
    window.addEventListener('popstate',onPop);
    return ()=>window.removeEventListener('popstate',onPop);
  },[]);
  useEffect(()=>{
    if(route.kind==='search') setQuery(route.query||'');
    if(route.kind==='detail'){setSeason(route.season||1);setEpisode(route.episode||1);}
  },[route]);

  useEffect(()=>{
    let cancelled=false;
    const controller=new AbortController();
    const fetchPage=(url,options={})=>fetch(url,{...options,signal:AbortSignal.any([controller.signal,AbortSignal.timeout(12000)])});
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
        return fetchPage(`/api/tmdb?${params.toString()}`,{credentials:'same-origin'})
          .then(r=>r.json().then(data=>{if(!r.ok)throw new Error(data.error||`TMDb ${label} discovery failed`);return data;}))
          .then(data=>({source:'tmdb',kind,data,anime}));
      };
      try{
        const requests=[];
        // Broad fallback catalogue.
        for(const kind of ['movie','series'])for(const skip of [0]){
          const suffix=skip?`/skip=${skip}`:'';
          requests.push(()=>fetchPage(`https://v3-cinemeta.strem.io/catalog/${kind}/top${suffix}.json`)
            .then(r=>{if(!r.ok)throw new Error(`Catalog ${r.status}`);return r.json();})
            .then(data=>({source:'cinemeta',kind,data})));
        }
        for(const kind of ['movie','tv'])for(const page of [1])requests.push(()=>discover(kind,page));
        // Recent and all-time high-rated releases power the daily home hero rotation.
        const today=new Date().toISOString().slice(0,10);
        const recentStart=new Date();recentStart.setDate(recentStart.getDate()-365);
        const recentStartKey=recentStart.toISOString().slice(0,10);
        for(const page of [1,2,3])requests.push(()=>discover('movie',page,{'primary_release_date.gte':recentStartKey,'primary_release_date.lte':today,'vote_average.gte':'8','vote_count.gte':'50'},'highly-rated-recent',false,'primary_release_date.desc'));
        for(const page of [1,2])requests.push(()=>discover('movie',page,{'vote_average.gte':'8','vote_count.gte':'100'},'highly-rated',false,'vote_average.desc'));
        // Region-specific shelves: do not infer country from the global top charts.
        // India spans several original languages, so query each language rather
        // than treating the global charts as an Indian catalogue.
        for(const language of ['hi','ta','te','ml','bn','mr','kn'])for(const page of [1])
          requests.push(()=>discover('movie',page,{with_original_language:language,region:'IN'},'Indian'));
        for(const page of [1])
          requests.push(()=>discover('tv',page,{with_origin_country:'IN'},'Indian'));
        // Korean titles are reliably identified by their original language.
        for(const kind of ['movie','tv'])for(const page of [1])
          requests.push(()=>discover(kind,page,{with_original_language:'ko'},'Korean'));
        // Targeted genre discovery keeps specialist shelves populated even when
        // the global popular pages happen not to contain enough matching titles.
        const genreFeeds=[
          {movie:'28|12',tv:'10759'},
          {movie:'878|14',tv:'10765'},
          {movie:'27|53',tv:'27|53'},
          {movie:'80|9648',tv:'80|9648'}
        ];
        for(const feed of genreFeeds)for(const kind of ['movie','tv'])for(const page of [1])
          requests.push(()=>discover(kind,page,{with_genres:feed[kind]},'genre'));
        // Japanese animation remains its own dedicated collection.
        for(const kind of ['movie','tv'])for(const page of [1])
          requests.push(()=>discover(kind,page,{with_genres:'16',with_original_language:'ja'},'anime',true));

        await loadCatalogPages(requests,({source,kind,data,anime})=>{
          const mediaType=kind==='series'?'series':kind;
          const rawItems=Array.isArray(data.results)?data.results:(Array.isArray(data.metas)?data.metas:[]);
          const incoming=rawItems.map(raw=>source==='tmdb'?normaliseTmdb(raw,kind,anime):normalise(raw,mediaType)).filter(Boolean);
          incoming.forEach(item=>add(kind==='tv'||kind==='series'?'series':'movie',item));
          if(incoming.length){
            const update=kind==='movie'?setMovies:setShows;
            update(previous=>mergeCatalogPage(previous,incoming,CATALOGUE_TARGET));
            setCatalogState('ready');
          }
        },controller.signal);
        if(cancelled)return;
        if(nextMovies.size)setMovies(previous=>mergeCatalogPage(previous,[...nextMovies.values()],CATALOGUE_TARGET));
        if(nextShows.size)setShows(previous=>mergeCatalogPage(previous,[...nextShows.values()],CATALOGUE_TARGET));
        setCatalogState(nextMovies.size||nextShows.size||cachedMovies.length||cachedShows.length?'ready':'offline');
      }catch(err){
        console.warn('Catalogue enrichment failed',err);
        if(!cancelled)setCatalogState(nextMovies.size||nextShows.size||cachedMovies.length||cachedShows.length?'ready':'offline');
      }
    };
    load();return()=>{cancelled=true;controller.abort();};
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
      if(isMovie)setMovies(previous=>mergeCatalogPage(previous,incoming,CATALOGUE_TARGET));
      else setShows(previous=>mergeCatalogPage(previous,incoming,CATALOGUE_TARGET));
      const nextOffset=nextCatalogOffset(currentOffset,metas.length);
      if(isMovie){
        setMovieOffset(nextOffset);
        setMovieHasMore(metas.length===CATALOGUE_PAGE_SIZE && nextOffset<CATALOGUE_TARGET);
      }else{
        setSeriesOffset(nextOffset);
        setSeriesHasMore(metas.length===CATALOGUE_PAGE_SIZE && nextOffset<CATALOGUE_TARGET);
      }
      if(metas.length===0)setCatalogNotice(`The source returned no more ${isMovie?'movies':'series'}.`);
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
    continuationRevision.current++;setContinuingKey('');
    onCloseAdmin?.();
    if(path === -1){
      if(window.history.length > 1) window.history.back();
      else { window.history.replaceState({},'', '/'); setRoute(parseRoute('/', '')); }
      return;
    }
    window.history.pushState({},'',path);
    setRoute(parseRoute(window.location.pathname, window.location.search)); setMenuOpen(false); window.scrollTo({top:0,behavior:'auto'});
  },[onCloseAdmin]);

  useEffect(()=>{document.getElementById('main-content')?.focus({preventScroll:true});},[route,adminOpen]);

  const availableTitles=useMemo(()=>[...allTitles,...savedSnapshots.filter(entry=>entry.title&&canViewTitle(entry.title,permissions)).map(entry=>entry.title)],[allTitles,savedSnapshots,permissions]);
  const resolveTitle = useCallback((r)=>{
    if(!r || r.kind!=='detail') return null;
    const found=availableTitles.find(t=>titleMatchesRoute(t,r));
    if(found) return found;
    const parsedId=parseMediaId(r.id);
    return {id:r.id,tmdbId:parsedId?.kind==='tmdb'?parsedId.value:null,imdbId:parsedId?.kind==='imdb'?parsedId.value:null,name:`${r.mediaType==='tv'?'Series':'Movie'} ${r.id}`,year:'—',type:r.mediaType==='tv'?'TV Show':'Movie',mediaType:r.mediaType,genres:['Explore'],genre:'Explore',rating:'—',runtime:'',poster:'',backdrop:'',overview:'This title was opened by its catalogue ID. Details may appear when metadata is available.',tagline:'NOW SHOWING'};
  },[availableTitles]);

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
  },[route.kind,route.id,route.mediaType,allTitles,detailRetry]);

  const requestedTitle=resolveTitle(route);
  const remoteDetailAllowed = Boolean(tmdbDetail && canViewTitle(tmdbDetail,permissions));
  const selected=requestedTitle&&availableTitles.some(t=>titleIdentity(t)===titleIdentity(requestedTitle))?requestedTitle:(remoteDetailAllowed?tmdbDetail:null);
  const selectedHistoryKey=selected?titleIdentity(selected):'';
  useEffect(()=>{
    if(route.kind!=='detail'||!selected||!selectedHistoryKey)return;
    // Keep the local Continue Watching list and the server-side profile history in sync.
    // Recommendations read only the server-side history, so this write is essential.
    recordRecent(selected,selected.mediaType==='tv'?season:1,selected.mediaType==='tv'?episode:1);
  },[route.kind,route.id,selectedHistoryKey,season,episode]);
  const listForRoute = useMemo(()=>{
    if(route.kind==='settings') return [];
    if(route.kind==='watchlist'){
      const live=allTitles.filter(t=>isTitleSaved(t,saved));
      const liveKeys=new Set(live.map(titleIdentity));
      const snapshots=savedSnapshots.filter(entry=>saved.includes(entry.key)&&!liveKeys.has(entry.key)&&entry.title&&canViewTitle(entry.title,permissions)).map(entry=>entry.title);
      return [...live,...snapshots];
    }
    if(route.kind==='search'){
      const term = (route.query || '').trim().toLowerCase();
      if (!term) return [];
      const local=allTitles.filter(t=>`${t.name} ${(t.genres||[]).join(' ')} ${t.year} ${t.language||''} ${t.country||''}`.toLowerCase().includes(term));
      const remoteAllowed = tmdbResults.filter(title=>canViewTitle(title,permissions));
      const seen=new Set(remoteAllowed.map(titleIdentity));
      return filterSearchTitles([...remoteAllowed, ...local.filter(t=>!seen.has(titleIdentity(t)))], searchFilters);
    }
    if(route.kind==='catalog')return allTitles.filter(t=>route.section==='Anime'?t.type==='Anime':route.section==='TV Show'?t.mediaType==='tv'&&t.type!=='Anime':t.mediaType==='movie'&&t.type!=='Anime');
    return allTitles;
  },[allTitles,route,saved,savedSnapshots,tmdbResults,permissions,searchFilters]);

  const openTitle=(t,restore=null)=>{
    setResumeRequest(restore);setReportNotice('');
    const id=t.tmdbId||t.imdbId||t.id;
    const type=t.mediaType==='tv'?'tv':'movie';
    const resumeSeason=t._resumeSeason||1,resumeEpisode=t._resumeEpisode||1;
    const path=routeToPath(type,id,resumeSeason,resumeEpisode);
    if(!path) return;
    setSeason(resumeSeason);setEpisode(resumeEpisode);
    navigate(path);
  };
  const playerId=selected?(selected.tmdbId||selected.imdbId||route.id):'';
  // Provider selection is passed to Nxsha; an empty selection lets its automatic choice run.
  const playerParameters=new URLSearchParams({disable_dl_button:'true',disable_app_ad:'true',color:'#e5bb62',autoplayNext:String(profileTaste.preferences.autoplayNext)});
  if(playbackServer)playerParameters.set('server',playbackServer);
  if(profileTaste.preferences.subtitleLanguage)playerParameters.set('sub',profileTaste.preferences.subtitleLanguage);
  if(profileTaste.preferences.audioLanguage)playerParameters.set('lang',profileTaste.preferences.audioLanguage);
  if(resumeRequest?.guideOnly&&resumeRequest.key===selectedHistoryKey)playerParameters.set('autoplay','false');
  const playerUrl=selected? (selected.mediaType==='tv'
    ?`https://nxsha.space/embed/tv/${encodeURIComponent(playerId)}/${season}/${episode}?${playerParameters}`
    :`https://nxsha.space/embed/movie/${encodeURIComponent(playerId)}?${playerParameters}`):'';
  const nextEpisode=selected?.mediaType==='tv'?followingEpisode(season,episode,tmdbShowInfo?.seasons||[],tmdbSeasonInfo?.episodes||[]):null;
  const playNext=()=>{if(nextEpisode&&selected)openTitle({...selected,_resumeSeason:nextEpisode.season,_resumeEpisode:nextEpisode.episode});};
  const watching=useWatching({profile,title:route.kind==='detail'?selected:null,season:selected?.mediaType==='tv'?season:0,episode:selected?.mediaType==='tv'?episode:0,iframeRef:playerFrame,playerUrl,
    resumeSeconds:resumeRequest?.key===selectedHistoryKey&&(selected?.mediaType!=='tv'||(resumeRequest.season===season&&resumeRequest.episode===episode))?resumeRequest.seconds:null,
    onProfileLocked:onSwitchProfile,onEnded:()=>{if(profileTaste.preferences.autoplayNext)playNext();recommendationState.refresh();},onProviderEvent:event=>{if(event.event==='play')activity('provider_play',selected);}});
  const trackedPlayerUrl=watching.trackedPlayerUrl(playerUrl);
  const openWatching=async row=>{
    if(continuingKey)return;
    setContinuationError('');
    if(row.title.mediaType==='tv'&&row.completed&&row.title.tmdbId){
      setContinuingKey(row.title_key);
      const revision=continuationRevision.current;
      const current=()=>historyCurrent.current&&revision===continuationRevision.current;
      try{
        const [show,guide]=await Promise.all([`tv/${row.title.tmdbId}`,`tv/${row.title.tmdbId}/season/${row.season}`].map(async path=>{
          const response=await fetch('/api/tmdb?'+new URLSearchParams({path}),{credentials:'same-origin',signal:AbortSignal.timeout(12000)});
          if(!response.ok)throw new Error('Could not find the next episode. Try this title again shortly.');
          return response.json();
        }));
        if(!current())return;
        const next=followingEpisode(row.season,row.episode,show.seasons||[],guide.episodes||[]);
        if(next)openTitle({...row.title,_resumeSeason:next.season,_resumeEpisode:next.episode});
        else{openTitle({...row.title,_resumeSeason:row.season,_resumeEpisode:row.episode},{key:row.title_key,guideOnly:true});setReportNotice(`You’re caught up with ${row.title.name}. Choose an episode from the guide.`);}
      }catch(error){if(current())setContinuationError(error.message);}
      finally{if(current())setContinuingKey('');}
      return;
    }
    openTitle({...row.title,_resumeSeason:row.season||1,_resumeEpisode:row.episode||1},{key:row.title_key,season:row.season,episode:row.episode,seconds:row.completed?null:row.progress_seconds});
  };

  const submitSearch=(e)=>{e?.preventDefault();navigate(`/search?q=${encodeURIComponent(query.trim())}`);};
  const updateEpisode=(which,value)=>{
    const nextSeason=which==='season'?Math.max(1,Math.min(99,Number(value)||1)):season;
    const nextEpisode=which==='season'?1:which==='episode'?Math.max(1,Math.min(999,Number(value)||1)):episode;
    setSeason(nextSeason);setEpisode(nextEpisode);
    if(selected){
      const id=selected.tmdbId||selected.imdbId||route.id;const path=routeToPath('tv',id,nextSeason,nextEpisode);if(path){window.history.replaceState({},'',path);setRoute(parseRoute(window.location.pathname,window.location.search));}}
  };
  const rows=useMemo(()=>{
    const movieList=allTitles.filter(t=>t.mediaType==='movie'&&t.type!=='Anime');
    const showList=allTitles.filter(t=>t.mediaType==='tv'&&t.type!=='Anime');
    const animeList=allTitles.filter(t=>t.type==='Anime');
    const high=allTitles.filter(t=>Number(t.rating)>=8).sort((a,b)=>Number(b.rating)-Number(a.rating));
    const byGenre=(name)=>allTitles.filter(t=>(t.genres||[]).some(g=>g.toLowerCase()===name.toLowerCase()));
    const india = allTitles.filter(t=>['hi','ta','te','ml','bn','mr','kn'].includes(t.language) || /india|in/.test(t.country));
    const korean = allTitles.filter(t=>t.language==='ko' || /korea|kr/.test(t.country));
    const continueItems=recentTitles.filter(entry=>entry.title&&canViewTitle(entry.title,permissions)).map(entry=>({...entry.title,_resumeSeason:entry.season||1,_resumeEpisode:entry.episode||1}));
    const seasonal = getCurrentSeasonalCollection();
    const seasonalMovies = movieList.filter(title => {
      const id = String(title.tmdbId || title.id || '');
      return seasonal.ids.includes(id) || (title.genres||[]).some(genre => seasonal.genres.includes(String(genre).toLowerCase()));
    }).sort((a,b) => {
      const aId=String(a.tmdbId||a.id||''), bId=String(b.tmdbId||b.id||'');
      const aRank=seasonal.ids.indexOf(aId), bRank=seasonal.ids.indexOf(bId);
      if(aRank>=0||bRank>=0)return (aRank<0?999:aRank)-(bRank<0?999:bRank);
      return Number(b.rating||0)-Number(a.rating||0);
    });
    const recommendationRows=(recommendationState.sections||[]).map(section=>({...section,items:section.items.filter(item=>canViewTitle(item,permissions)),recommended:true})).filter(section=>section.items.length);
    const rows = [
      ...(continueItems.length?[{title:'Recently opened',items:continueItems.slice(0,12)}]:[]),
      ...recommendationRows,
      {title:'Seasonal discoveries',subtitle:seasonal.label,description:seasonal.description,items:seasonalMovies.slice(0,24)},
      {title:'Popular movies',items:movieList.slice(0,24)},
      {title:'Worth staying in for',items:showList.slice(0,24)},
      {title:'The anime collection',items:animeList.slice(0,24)},
      {title:'Fan favourites',items:movieList.filter(t=>Number(t.rating)>=7.5).slice(0,24)},
      {title:'Highly rated',items:high.slice(0,24)},
      {title:'A different kind of reality',items:byGenre('Science Fiction').concat(byGenre('Mystery')).slice(0,24)},
      {title:'All-out action',items:byGenre('Action').concat(byGenre('Adventure')).slice(0,24)},
      {title:'Beyond the ordinary',items:byGenre('Science Fiction').concat(byGenre('Fantasy')).slice(0,24)},
      {title:'After dark',items:byGenre('Horror').concat(byGenre('Thriller')).slice(0,24)},
      {title:'A little romance',items:byGenre('Romance').slice(0,24)},
      {title:'Something lighter',items:byGenre('Comedy').slice(0,24)},
      {title:'Follow the clues',items:byGenre('Crime').concat(byGenre('Mystery')).slice(0,24)},
      {title:'Made in India',items:india.slice(0,24)},
      {title:'From Korea',items:korean.slice(0,24)},
      {title:'Worlds of animation',items:byGenre('Animation').slice(0,24)}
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
  },[allTitles,recentTitles,permissions,recommendationState.sections]);

  if(!permissionsReady)return <div className="q-auth-screen q-auth-checking"><div className="q-auth-loading"><LoaderCircle className="spin" size={24}/><p>Opening your library…</p></div></div>;
  return <div className="q-app" data-theme={preferences.theme} data-motion={preferences.reduceMotion?'reduced':'full'} data-card-density={preferences.compactCards?'compact':'comfortable'} data-show-ratings={preferences.showRatings?'yes':'no'}>
    <a className="q-skip-link" href="#main-content">Skip to content</a>
    {permissionError&&<div className="q-watchlist-status q-global-notice" role="alert"><p>{permissionError}</p><button onClick={()=>setPermissionRetry(value=>value+1)}>Retry access</button></div>}
    {watchlist.error&&<div className="q-watchlist-status q-global-notice" role="alert"><p>{watchlist.error}</p><button onClick={watchlist.retry}>Retry sync</button></div>}
    {historyError&&<div className="q-watchlist-status q-global-notice" role="alert"><p>{historyError}</p></div>}
    <aside className={menuOpen?'q-nav open':'q-nav'}>
      <button className="q-brand" onClick={()=>navigate('/')} aria-label="GRAND LINE home"><span className="q-mark"><Skull size={20} aria-hidden="true"/></span><span className="q-brand-label">grand line<span>Your next voyage awaits.</span></span></button>
      <nav id="main-navigation" className="q-links" aria-label="Main navigation">
        <span className="q-nav-label">Explore</span>
        {navItems.map(({label,path,icon:Icon},index)=>{
          const active=!adminOpen&&(path==='/'?route.kind==='home':path==='/movies'?route.section==='Movie'&&route.kind==='catalog':path==='/tv'?route.section==='TV Show'&&route.kind==='catalog':path==='/anime'?route.section==='Anime'&&route.kind==='catalog':path==='/settings'?route.kind==='settings':path==='/explore'?route.kind==='explore':route.kind==='watchlist');
          return <React.Fragment key={path}>{index===4&&<span className="q-nav-label">Your space</span>}<button aria-label={label} title={label} aria-current={active?'page':undefined} className={active?'active':''} onClick={()=>navigate(path)}><Icon size={19}/><span className="q-link-label">{label}</span>{path==='/watchlist'&&saved.length>0&&<span className="q-nav-count" aria-hidden="true">{saved.length}</span>}</button></React.Fragment>;
        })}
        {onManageAccess&&<button className={adminOpen?'active':''} aria-label="Manage access" title="Manage access" aria-current={adminOpen?'page':undefined} onClick={()=>{continuationRevision.current++;setContinuingKey('');onManageAccess();setMenuOpen(false);}}><ShieldCheck size={19}/><span className="q-link-label">Manage access</span></button>}
      </nav>
      <div className="q-sidebar-account"><span className="q-avatar" aria-hidden="true">{user.id.slice(0,1).toUpperCase()}</span><span><b>{user.id}</b><small>{user.role==='admin'?'Owner workspace':'Private workspace'}</small></span><span className="q-online-dot" title="Signed in"/></div>
    </aside>
    {menuOpen&&<button className="q-menu-scrim" aria-label="Close navigation" onClick={()=>{setMenuOpen(false);document.querySelector('.q-mobile-toggle')?.focus();}}/>}
    <div className="q-workspace">
      <header className="q-topbar">
        <button className="q-mobile-toggle" onClick={()=>setMenuOpen(v=>!v)} aria-label="Toggle menu" aria-expanded={menuOpen} aria-controls="main-navigation">{menuOpen?<X size={21}/>:<Menu size={21}/>}</button>
        <span className="q-breadcrumb">Workspace <ChevronRight size={14}/><b>{adminOpen?'Access management':route.kind==='home'?'Discover':route.kind==='search'?'Search':route.kind==='watchlist'?'Watchlist':route.kind==='settings'?'Settings':route.kind==='detail'?'Title details':route.section==='TV Show'?'TV Shows':route.section||'Explore'}</b></span>
        <form className="q-search" role="search" onSubmit={submitSearch}><Search size={18}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search movies, shows, anime…" aria-label="Search catalogue" maxLength={200}/><button type="submit" aria-label="Go" title="Search"><ArrowRight size={17}/></button></form>
        <div className="q-topbar-account"><button type="button" className="q-logout" onClick={onSwitchProfile} aria-label="Switch profile" title={`${profile.name} · Switch profile (${user.id})`}>{profile.name.slice(0,1).toUpperCase()}</button><button className="q-logout" onClick={onLogout} aria-label="Log out" title="Log out"><LogOut size={18}/></button></div>
      </header>
      {sessionNotice}
      {adminOpen?<main id="main-content" tabIndex={-1}>{adminPanel}</main>:<>
    {route.kind==='detail'&&!selected&&/^\d+$/.test(String(route.id||''))&&!allTitles.some(t=>titleMatchesRoute(t,route))&&tmdbDetailState!=='error'&&tmdbDetailState!=='ready' ? <main id="main-content" tabIndex={-1} className="q-results-page"><div className="q-empty"><Compass size={30}/><h1>Loading title…</h1><p>Fetching title details and checking your Grand Line access.</p></div></main> : route.kind==='detail'&&!selected ? <main id="main-content" tabIndex={-1} className="q-results-page"><div className="q-empty"><Compass size={30}/><h1>{tmdbDetailState==='error'?'Could not load this title':'Title not available'}</h1><p>{tmdbDetailState==='error'?'The catalogue could not be reached. Try loading the details again.':"This title isn't included in your Grand Line access permissions."}</p>{tmdbDetailState==='error'&&<button className="q-primary" onClick={()=>setDetailRetry(value=>value+1)}>Retry title</button>}<button className="q-secondary" onClick={()=>navigate('/')}>Back to your library</button></div></main> : selected ? <main id="main-content" tabIndex={-1} className="q-detail">
      <ShipBroadcasts announcements={announcements} scope={profile.id}/>
      <button className="q-back" onClick={()=>navigate(-1)}><ArrowLeft size={16}/> Back to browse</button>
      <section className="q-detail-hero" style={{'--detail-backdrop':`url(${selected.backdrop||selected.poster||''})`}}>
        <div className="q-detail-content">
          <span className="q-eyebrow">About this title</span>
          <h1>{selected.name}</h1>
          <div className="q-meta"><span><Star size={14} fill="currentColor"/> {selected.rating}</span><i/>{selected.year}<i/>{selected.mediaType==='tv'?'TV Series':'Movie'}<i/>{(selected.genres||[]).slice(0,2).join(' · ')}</div>
          <p>{selected.overview}</p><div className="q-detail-actions"><a className="q-primary" href="#q-player"><Play size={16} fill="currentColor"/> Watch now</a><button className="q-secondary" disabled={!watchlist.ready} aria-pressed={isTitleSaved(selected,saved)} aria-label={(isTitleSaved(selected,saved)?'Remove ':'Save ')+selected.name+(isTitleSaved(selected,saved)?' from':' to')+' watchlist'} onClick={()=>toggleSaved(selected)}>{isTitleSaved(selected,saved)?<Check size={16}/>:<Plus size={16}/>} {isTitleSaved(selected,saved)?'In your watchlist':'Save to watchlist'}</button><TitleTrailer mediaType={selected.mediaType} tmdbId={selected.tmdbId} title={selected.name}/></div>
        </div>
        {selected.poster&&<div className="q-detail-poster"><img src={selected.poster} alt={`${selected.name} poster`} onError={e=>{if(!e.currentTarget.src.endsWith('/poster-placeholder.svg'))e.currentTarget.src='/poster-placeholder.svg';}}/></div>}
      </section>
      <section className="q-player-area" id="q-player" style={{'--detail-backdrop':`url(${selected.backdrop||selected.poster||''})`}}>
        <div className="q-section-head"><div><h2>Set sail.</h2><p>{selected.mediaType==='tv'?'Season '+season+', episode '+episode:selected.name}</p></div><span className="q-provider"><Play size={13}/> Nxsha player</span></div>

        <div className="q-server-picker"><label htmlFor="q-playback-server">Playback server</label><select id="q-playback-server" value={playbackServer} onChange={event=>{const value=event.target.value;setPlaybackServer(value);activity('server_change',selected);try{localStorage.setItem('grand-line-server:'+profile.id,value);}catch{}}}><option value="">Auto · Best available</option><option value="Nitro - [Multi-Lang]">Nitro · Multi-language (recommended)</option><option value="ShowNitro">ShowNitro</option><option value="Mahalala">Mahalala</option><option value="Multi-bill">Multi-bill</option><option value="AwsPly">AwsPly</option><option value="Citadel">Citadel</option></select><span>Choose a provider; Auto lets the player decide.</span></div>
        <div className="q-iframe-wrap"><iframe ref={playerFrame} key={trackedPlayerUrl} src={trackedPlayerUrl} title={`Watch ${selected.name}`} onLoad={()=>activity('player_open',selected)} sandbox="allow-scripts allow-same-origin allow-forms allow-presentation allow-orientation-lock" allow="autoplay; fullscreen; picture-in-picture" allowFullScreen referrerPolicy="no-referrer"/></div>
        <WatchingControls watching={watching} title={selected} season={season} episode={episode} hasNext={Boolean(nextEpisode)} nextLabel="Play next episode" onNextEpisode={playNext}/>
        <div className="q-watching-actions"><button type="button" className="q-secondary" disabled={reporting} onClick={async()=>{setReporting(true);const recorded=await activity('playback_error',selected);setReportNotice(recorded?'Playback issue recorded for the captain. Try another server while we review the reports.':'Could not record the report. Try again shortly.');setReporting(false);}}>{reporting?'Recording…':'Report playback issue'}</button>{reportNotice&&<p role="status">{reportNotice}</p>}</div>
        {selected.mediaType==='tv'&&<div className="q-tv-browser"><div className="q-tv-toolbar"><div className="q-tv-count"><strong>{tmdbShowInfo?.number_of_seasons ?? '—'}</strong><span>Seasons</span><i>·</i><strong>{tmdbSeasonInfo?.episodes?.length ?? '—'}</strong><span>Selected season</span><i>·</i><strong>{(tmdbShowInfo?.seasons||[]).reduce((total,item)=>total+(Number(item.episode_count)||0),0)||'—'}</strong><span>Total episodes</span></div><label>Season <select value={season} onChange={e=>updateEpisode('season',e.target.value)}>{(tmdbShowInfo?.seasons||[]).filter(item=>item.season_number>0).map(item=><option key={item.id||item.season_number} value={item.season_number}>Season {item.season_number} · {item.episode_count} episodes</option>)}</select></label><label>Episode <input type="number" min="1" max={tmdbSeasonInfo?.episodes?.length||999} value={episode} onChange={e=>updateEpisode('episode',e.target.value)}/></label><button type="button" className="q-episode-step" onClick={()=>updateEpisode('episode',episode-1)} disabled={episode<=1}>Previous</button><button type="button" className="q-episode-step" onClick={playNext} disabled={!nextEpisode}>Next episode <ChevronRight size={14}/></button></div><div className="q-tv-episode-list"><div className="q-tv-list-heading"><strong>Season {season} episodes</strong><span>{tmdbSeasonState==='loading'?'Loading episodes…':tmdbSeasonInfo?.episodes?.length?tmdbSeasonInfo.episodes.length+' episodes':'Episode guide unavailable'}</span></div>{(tmdbSeasonInfo?.episodes||[]).map(item=><button type="button" key={item.id||item.episode_number} className={Number(episode)===item.episode_number?'q-tv-episode active':'q-tv-episode'} onClick={()=>updateEpisode('episode',item.episode_number)}><span className="q-tv-episode-number">{item.episode_number}</span>{item.still_path?<img src={'https://image.tmdb.org/t/p/w300'+item.still_path} alt=""/>:<span className="q-tv-no-still">GRAND LINE</span>}<span className="q-tv-episode-copy"><strong>{item.name||'Episode '+item.episode_number}</strong>{watching.details.some(row=>row.season===season&&row.episode===item.episode_number&&row.completed)&&<small className="q-episode-watched">Watched</small>}<small>{item.air_date||'Release date unavailable'}{item.runtime?' · '+item.runtime+' min':''}</small><span>{item.overview||'No episode description available.'}</span></span><span className="q-tv-play"><Play size={15} fill="currentColor"/></span></button>)}</div></div>}
        <p className="q-fineprint"><Info size={13}/> Playback availability depends on Nxsha and its third-party providers. Only embed content you are authorized to access or make available.</p>
      </section>
    </main> : <main id="main-content" tabIndex={-1}>
      <ShipBroadcasts announcements={announcements} scope={profile.id}/>
      {route.kind==='home'&&<>
        <div className="q-home-heading"><div><h1>Your next voyage starts here.</h1><p>Gather your crew. Find a story worth sailing into.</p></div><button className="q-text-button" onClick={()=>navigate('/explore')}>Explore the seas <ArrowRight size={16}/></button></div><HeroCarousel slides={heroSlides} fallback={heroFallback} onOpen={openTitle} onSave={toggleSaved} saved={saved} saveReady={watchlist.ready} onExplore={()=>navigate('/explore')} autoRotate={preferences.autoRotate} reduceMotion={preferences.reduceMotion||systemReducedMotion}/>
        {rows.filter(row=>row.title==='Recently opened').map(row=><Shelf key={row.title} row={row} onOpen={openTitle} saved={saved} onSave={toggleSaved} saveReady={watchlist.ready}/>)}
        {!profileTaste.loading&&!profileTaste.preferences.onboarded&&<TastePreferences preferences={profileTaste.preferences} loading={profileTaste.loading} saving={profileTaste.saving} error={profileTaste.error} onRetry={profileTaste.retry} onSave={saveTaste} onSkip={()=>saveTaste({...profileTaste.preferences,onboarded:true})} onboarding supportsAutoplay/>}
        <ContinueWatching entries={watching.entries.filter(row=>canViewTitle(row.title,permissions))} loading={watching.loading} busyKey={continuingKey} error={watching.error||continuationError} onRetry={()=>{setContinuationError('');watching.refresh();}} onOpen={openWatching} onDismiss={watching.dismiss}/>
        <div className="q-catalog-shell">
          <div className="q-statusline">{catalogState==='loading'?<><LoaderCircle className="spin" size={14}/> Loading movie and series catalogues…</>:catalogState==='offline'?'Showing saved titles. Catalogue source unavailable.':catalogState==='cached'?'Showing cached catalogue while refreshing…':`Catalogue updated · ${allTitles.filter(t=>t.mediaType==='movie').length.toLocaleString()} movies · ${allTitles.filter(t=>t.mediaType==='tv').length.toLocaleString()} series`}</div>
          {recommendationState.loading&&!recommendationState.sections.length&&<div className="q-recommendation-status"><LoaderCircle className="spin" size={15}/> Building recommendations for this profile…</div>}{recommendationState.error&&<div className="q-recommendation-status" role="status"><span>{recommendationState.error}</span><button type="button" onClick={recommendationState.refresh}>Retry</button></div>}{rows.filter(row=>row.title!=='Recently opened').map((row,i)=><Shelf key={row.title} row={row} onOpen={openTitle} saved={saved} onSave={toggleSaved} saveReady={watchlist.ready} onFeedback={recommendationState.feedback} index={i}/>) }
        </div>
      </>}
      {route.kind==='explore'&&<ExploreSeas normalize={normaliseTmdb} permissions={permissions} renderCard={item=><PosterCard item={item} onOpen={openTitle} saved={saved} onSave={toggleSaved} saveReady={watchlist.ready}/>}/>}
      {route.kind==='settings'&&<section className="q-results-page q-settings-page">
        <div className="q-results-heading"><div><h1>Settings</h1><p>Tune your ship. Viewing taste syncs with this profile; appearance stays on this device.</p></div><span className="q-settings-saved" role="status">{settingsSaved===null?'Could not save on this device':settingsSaved?'Changes saved':'Saved on this device'}</span></div>
        <div className="q-settings-layout">
          <TastePreferences preferences={profileTaste.preferences} loading={profileTaste.loading} saving={profileTaste.saving} error={profileTaste.error} onRetry={profileTaste.retry} onSave={saveTaste} supportsAutoplay/>
          <section className="q-settings-section"><div className="q-settings-section-head"><span className="q-settings-icon"><Palette size={20}/></span><div><h2>Appearance</h2><p>A lighter workspace or a darker cinema.</p></div></div>
            <div className="q-theme-options">
              <button type="button" aria-pressed={preferences.theme==='ocean'} className={preferences.theme==='ocean'?'selected':''} onClick={()=>updatePreference('theme','ocean')}><span className="q-theme-swatch ocean"/><b>Daylight</b><small>Clean & bright</small></button>
              <button type="button" aria-pressed={preferences.theme==='violet'} className={preferences.theme==='violet'?'selected':''} onClick={()=>updatePreference('theme','violet')}><span className="q-theme-swatch violet"/><b>Midnight</b><small>Easy on the eyes</small></button>
              <button type="button" aria-pressed={preferences.theme==='contrast'} className={preferences.theme==='contrast'?'selected':''} onClick={()=>updatePreference('theme','contrast')}><span className="q-theme-swatch contrast"/><b>High contrast</b><small>Sharper definition</small></button>
            </div>
          </section>
          <section className="q-settings-section"><div className="q-settings-section-head"><span className="q-settings-icon"><SlidersHorizontal size={20}/></span><div><h2>Experience</h2><p>Control motion and browsing behaviour.</p></div></div>
            <div className="q-setting-list">
              <div className="q-setting-row"><div><b>Auto-rotate featured movies</b><small>Automatically advance the home hero carousel.</small></div><button type="button" role="switch" aria-label="Auto-rotate featured movies" aria-checked={preferences.autoRotate} className={preferences.autoRotate?'q-switch on':'q-switch'} onClick={()=>updatePreference('autoRotate',!preferences.autoRotate)}><span/></button></div>
              <div className="q-setting-row"><div><b>Reduce motion</b><small>Disable automatic movement and minimise transitions.</small></div><button type="button" role="switch" aria-label="Reduce motion" aria-checked={preferences.reduceMotion} className={preferences.reduceMotion?'q-switch on':'q-switch'} onClick={()=>updatePreference('reduceMotion',!preferences.reduceMotion)}><span/></button></div>
            </div>
          </section>
          <section className="q-settings-section"><div className="q-settings-section-head"><span className="q-settings-icon"><Clapperboard size={20}/></span><div><h2>Catalogue</h2><p>Adjust how titles appear while browsing.</p></div></div>
            <div className="q-setting-list">
              <div className="q-setting-row"><div><b>Compact poster cards</b><small>Fit more titles across each shelf.</small></div><button type="button" role="switch" aria-label="Compact poster cards" aria-checked={preferences.compactCards} className={preferences.compactCards?'q-switch on':'q-switch'} onClick={()=>updatePreference('compactCards',!preferences.compactCards)}><span/></button></div>
              <div className="q-setting-row"><div><b>Show ratings</b><small>Display catalogue ratings on poster cards.</small></div><button type="button" role="switch" aria-label="Show ratings" aria-checked={preferences.showRatings} className={preferences.showRatings?'q-switch on':'q-switch'} onClick={()=>updatePreference('showRatings',!preferences.showRatings)}><span/></button></div>
            </div>
          </section>
          <section className="q-settings-section"><div className="q-settings-section-head"><span className="q-settings-icon"><RotateCcw size={20}/></span><div><h2>Watch history</h2><p>Manage this profile’s opened titles and saved playback positions.</p></div></div>
            <div className="q-setting-row"><div><b>Delete watch history</b><small>Remove your {recentTitles.length} recently opened {recentTitles.length===1?'title':'titles'} and all saved playback bookmarks and episode progress for this profile. This cannot be undone.</small></div><div className="q-history-actions">{confirmHistoryDelete&&<button type="button" className="q-history-cancel" disabled={deletingHistory} onClick={()=>setConfirmHistoryDelete(false)}>Cancel</button>}<button type="button" className="q-danger-button" disabled={deletingHistory} onClick={()=>confirmHistoryDelete?clearWatchHistory():setConfirmHistoryDelete(true)}>{deletingHistory?'Deleting…':confirmHistoryDelete?'Confirm delete':'Delete history'}</button></div></div>
          </section>
          <div className="q-settings-footer"><span><b>Appearance and browsing settings stay on this device</b><small>Viewing taste, language defaults, and watch logs sync with your profile.</small></span><button type="button" className="q-settings-reset" onClick={()=>setPreferences({theme:'violet',autoRotate:true,reduceMotion:false,compactCards:false,showRatings:true})}><RotateCcw size={14}/> Reset to defaults</button></div>
        </div>
      </section>}
      {route.kind==='notFound'&&<section className="q-results-page q-not-found"><div className="q-empty"><Compass size={30}/><h1>This page wandered off.</h1><p>Check the URL or head back to the GRAND LINE homepage.</p><button className="q-primary" onClick={()=>navigate('/')}>Back to Home</button></div></section>}
      {(route.kind==='catalog'||route.kind==='watchlist'||route.kind==='search')&&<section className="q-results-page">
        <div className="q-results-heading"><div><h1>{route.kind==='watchlist'?'My Watchlist':route.kind==='search'?'Search results':route.section==='TV Show'?'TV Shows':route.section==='Anime'?'Anime':'Movies'}</h1><p>{route.kind==='search'?(route.query?.trim()?`Results for “${route.query.trim()}”`:'Find a movie or series for your next watch.'):route.kind==='watchlist'?'Good finds, saved for later. Pick up wherever you are.':'A whole world of stories. Find something that stays with you.'}</p></div><span>{listForRoute.length} titles</span></div>
        {route.kind==='search'&&<>
          <div className="q-discovery-filters" role="group" aria-label="Filter search results" aria-describedby="search-filter-note">
            <label>Type<select aria-label="Type" value={searchFilters.mediaType} onChange={e=>setSearchFilters(previous=>({...previous,mediaType:e.target.value}))}><option value="all">Movies &amp; TV</option><option value="movie">Movies</option><option value="tv">TV shows</option></select></label>
            <label>Genre<select aria-label="Genre" value={searchFilters.genre} onChange={e=>setSearchFilters(previous=>({...previous,genre:e.target.value}))}><option value="">All genres</option>{SEARCH_GENRES.map(genre=><option key={genre} value={genre}>{genre}</option>)}</select></label>
            <label>Original language<select aria-label="Original language" value={searchFilters.language} onChange={e=>setSearchFilters(previous=>({...previous,language:e.target.value}))}><option value="">All languages</option>{SEARCH_LANGUAGES.map(([code,label])=><option key={code} value={code}>{label}</option>)}</select></label>
            <label>Release / first air year<input inputMode="numeric" maxLength={4} placeholder="Any year" value={searchFilters.year} onChange={e=>setSearchFilters(previous=>({...previous,year:e.target.value.replace(/\D/g,'').slice(0,4)}))}/></label>
            <label>Sort loaded titles<select aria-label="Sort loaded titles" value={searchFilters.sort} onChange={e=>setSearchFilters(previous=>({...previous,sort:e.target.value}))}><option value="popular">Popularity</option><option value="rating">Highest rated</option><option value="newest">Newest first</option><option value="title">Title A–Z</option></select></label>
            <button type="button" className="q-discovery-reset" onClick={()=>setSearchFilters(DEFAULT_SEARCH_FILTERS)}>Reset filters</button>
          </div>
          <p className="q-discovery-note" id="search-filter-note">Genre, language, year and sorting apply to loaded titles. Load more results to broaden the selection. Some cached titles may have incomplete metadata.</p>
          <p className="q-search-summary" role="status" aria-live="polite">{titleSearch.loading?'Searching… ':''}{listForRoute.length} matching {listForRoute.length===1?'title':'titles'} loaded.</p>
        </>}
        {route.kind==='watchlist'&&<div className="q-watchlist-status"><p role="status">{watchlist.status==='loading'?'Loading your watchlist…':watchlist.status==='saving'?'Saving your changes…':watchlist.status==='error'?'Some changes have not synced yet.':'Your watchlist syncs across your devices.'}</p>{watchlist.legacyCount>0&&<><p>{watchlist.legacyCount} saved titles from this browser can be added to your account.</p><button onClick={watchlist.importLegacy} disabled={!watchlist.ready||watchlist.importing}>{watchlist.importing?'Importing…':'Import browser list'}</button><button onClick={watchlist.dismissLegacy} disabled={watchlist.importing}>Skip import</button></>}</div>}
        <div className="q-results-grid" aria-busy={route.kind==='search'&&titleSearch.loading}>{listForRoute.map(item=><PosterCard key={`${item.mediaType}-${item.tmdbId||item.imdbId||item.id}`} item={item} onOpen={openTitle} saved={saved} onSave={toggleSaved} saveReady={watchlist.ready}/>)}</div>
        {!listForRoute.length&&<div className="q-empty">{route.kind==='search'?<><Compass size={28}/><h2>{titleSearch.loading?'Looking for titles…':route.query?.trim()?'No matching titles loaded':'What will you watch next?'}</h2><p>{route.query?.trim()?'Try another title, reset your filters, or load more search results below.':'Use the search field above to find movies and TV shows.'}</p></>:route.kind==='watchlist'?<><Bookmark size={30}/><h2>{watchlist.status==='loading'?'Gathering your watchlist…':'Make room for a good story.'}</h2><p>{watchlist.status==='loading'?'Your saved titles are on their way.':'Save a title while browsing and it will be waiting for you here.'}</p>{watchlist.status!=='loading'&&<button className="q-primary" onClick={()=>navigate('/movies')}>Discover movies <ArrowRight size={16}/></button>}</>:catalogState==='loading'?<><LoaderCircle className="spin"/><h2>Loading catalogue…</h2></>:<><Compass size={28}/><h2>No titles found</h2><p>Try another search or visit another section.</p></>}</div>}
        {route.kind==='search'&&route.query?.trim()&&<div className="q-search-pages">
          {titleSearch.kinds.map(kind=>{const stream=titleSearch.streams[kind];const label=kind==='movie'?'movies':'TV shows';return <div className="q-search-page" key={kind}>
            {stream.error&&<p role="alert">{kind==='movie'?'Movies':'TV shows'}: {stream.error}</p>}
            {stream.nextPage!==null?<button type="button" className="q-load-more" disabled={stream.status==='loading'||stream.status==='idle'} onClick={()=>titleSearch.loadMore(kind)}>{stream.status==='loading'||stream.status==='idle'?<><LoaderCircle className="spin" size={15}/> Searching {label}…</>:stream.status==='error'?`Retry ${label}`:`Load more ${label}`}</button>:<p>All available {label} results loaded.</p>}
          </div>;})}
        </div>}
        {route.kind==='catalog'&&<div className="q-load-more-wrap">
          {catalogNotice&&<p className="q-load-more-note" role="status">{catalogNotice}</p>}
          {(route.section==='Movie'||route.section==='Anime')&&<button className="q-load-more" onClick={()=>loadMore('movie')} disabled={loadingMore.movie||!movieHasMore||!hasCatalogueCapacity(movies.length)}>{loadingMore.movie?<><LoaderCircle className="spin" size={15}/> Loading movies…</>:movieHasMore?`Load more movies · ${allTitles.filter(t=>t.mediaType==='movie').length.toLocaleString()} loaded`:'No more movies from this source'}</button>}
          {(route.section==='TV Show'||route.section==='Anime')&&<button className="q-load-more secondary" onClick={()=>loadMore('series')} disabled={loadingMore.series||!seriesHasMore||!hasCatalogueCapacity(shows.length)}>{loadingMore.series?<><LoaderCircle className="spin" size={15}/> Loading series…</>:seriesHasMore?`Load more series · ${allTitles.filter(t=>t.mediaType==='tv').length.toLocaleString()} loaded`:'No more series from this source'}</button>}
        </div>}
      </section>}
    </main>}
    <footer className="q-footer"><span>grand line <span>Every voyage deserves a good story.</span></span><small>Metadata by TMDb &amp; Cinemeta</small></footer>
      </>}
    </div>
  </div>;
}

function Shelf({row,onOpen,saved,onSave,saveReady,onFeedback}){
  const viewport=useRef(null);
  return <section className={row.subtitle?'q-shelf q-seasonal-shelf':'q-shelf'}>
    <div className="q-shelf-head"><div className="q-shelf-title-wrap">{row.subtitle&&<span className="q-shelf-kicker">{row.subtitle}</span>}<h2>{row.title}</h2>{row.description&&<p className="q-shelf-description">{row.description}</p>}</div><div className="q-shelf-actions"><button onClick={()=>viewport.current?.scrollBy({left:-650,behavior:'smooth'})} aria-label="Scroll left"><ChevronLeft size={17}/></button><button onClick={()=>viewport.current?.scrollBy({left:650,behavior:'smooth'})} aria-label="Scroll right"><ChevronRight size={17}/></button></div></div>
    <div className="q-row-viewport" ref={viewport}><div className="q-row-track">{row.items.map(item=><PosterCard key={`${item.mediaType}-${item.tmdbId||item.imdbId||item.id}`} item={item} onOpen={onOpen} saved={saved} onSave={onSave} saveReady={saveReady} onFeedback={row.recommended?onFeedback:null}/>)}</div></div>
  </section>;
}

function PosterCard({item,onOpen,saved,onSave,saveReady=true,onFeedback}){
  const savedItem=isTitleSaved(item,saved);
  return <article className="q-card"><button className="q-card-poster" onKeyDown={focusPoster} onClick={()=>onOpen(item)} title={`Open ${item.name}`} aria-label={`Open ${item.name}`}><img width="400" height="600" src={item.poster||item.art||'/poster-placeholder.svg'} alt={`${item.name} poster`} loading="lazy" onError={e=>{if(!e.currentTarget.src.endsWith('/poster-placeholder.svg'))e.currentTarget.src='/poster-placeholder.svg';}}/><span className="q-card-hover"><span className="q-card-play"><Play size={19} fill="currentColor"/></span><b>{item.name}</b><small>{item.year} · {(item.genres||[]).slice(0,1).join('')}</small></span><span className="q-card-rating"><Star size={11} fill="currentColor"/> {item.rating}</span></button><div className="q-card-info"><span><b>{item.name}</b><small>{item.year}<span aria-hidden="true"> / </span>{item.type==='TV Show'?'Series':item.type}</small></span><button className={savedItem?'q-save saved':'q-save'} onClick={()=>onSave(item)} disabled={!saveReady} aria-pressed={savedItem} aria-label={`${savedItem?'Remove':'Save'} ${item.name}${savedItem?' from':' to'} watchlist`} title={saveReady?(savedItem?'Remove from watchlist':'Add to watchlist'):'Loading your watchlist'}>{savedItem?<Check size={15}/>:<Plus size={15}/>} </button></div>{item.recommendationReason&&<small className="q-card-reason">{item.recommendationReason}</small>}{onFeedback&&<div className="q-card-feedback"><button type="button" title="I like this recommendation" aria-label={'Like '+item.name} onClick={()=>onFeedback(item,'like').catch(error=>console.warn('Recommendation feedback failed',error))}><ThumbsUp size={13}/></button><button type="button" title="Not interested" aria-label={'Not interested in '+item.name} onClick={()=>onFeedback(item,'not_interested').catch(error=>console.warn('Recommendation feedback failed',error))}><ThumbsDown size={13}/></button></div>}</article>;
}


createRoot(document.getElementById('root')).render(<AuthGate App={QwertyApp}/>);

