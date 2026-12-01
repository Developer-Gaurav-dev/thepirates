import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowRight, Check, ChevronLeft, ChevronRight, Flame, Pause, Play, Plus, Star, ThumbsDown, ThumbsUp, X, Clapperboard } from 'lucide-react';
import { isTitleSaved, titleIdentity } from './lib/identity.js';
import { SPOTLIGHT_MOODS } from './lib/spotlight.js';
import './hero-carousel.css';

const slideKey = title => titleIdentity(title) || `${title.mediaType || 'movie'}:${title.id || title.name}`;

export default function HeroCarousel({
  slides = [], fallback, onOpen, onSave, saved = [], saveReady, onExplore,
  autoRotate, reduceMotion, mood = 'all', onMoodChange, onFeedback,
  communityCount = 0
}) {
  const keys = slides.map(slideKey);
  const signature = JSON.stringify(keys);
  const current = useRef(keys[0] || null);
  const moving = useRef(false);
  const queued = useRef(null);
  const touchStart = useRef(null);
  const [paused, setPaused] = useState(false);
  const [view, setView] = useState({ activeKey: current.current, outgoing: null, direction: 1, sequence: 0 });
  const [trailerOpen, setTrailerOpen] = useState(false);
  const [trailerLoading, setTrailerLoading] = useState(false);
  const [trailerUrl, setTrailerUrl] = useState('');
  const [trailerError, setTrailerError] = useState('');
  const [feedbackBusy, setFeedbackBusy] = useState(false);
  const activeIndex = Math.max(0, keys.indexOf(view.activeKey));
  const active = slides[activeIndex] || fallback;

  function start(targetKey, direction) {
    const from = slides.find(title => slideKey(title) === current.current);
    if (!keys.includes(targetKey) || targetKey === current.current) return;
    current.current = targetKey;
    moving.current = !reduceMotion && Boolean(from);
    setTrailerOpen(false);
    setView(previous => ({ activeKey: targetKey, outgoing: moving.current ? from : null, direction, sequence: previous.sequence + 1 }));
  }
  function select(targetKey, direction) {
    if (moving.current) { queued.current = { key: targetKey, direction }; return; }
    start(targetKey, direction);
  }
  function step(direction) {
    if (keys.length < 2) return;
    const position = Math.max(0, keys.indexOf(queued.current?.key || current.current));
    select(keys[(position + direction + keys.length) % keys.length], direction);
  }
  function jump(index) {
    const position = Math.max(0, keys.indexOf(current.current));
    select(keys[index], index >= position ? 1 : -1);
  }
  function finish() {
    if (!moving.current) return;
    moving.current = false;
    setView(previous => ({ ...previous, outgoing: null }));
    const pending = queued.current;
    queued.current = null;
    if (pending) start(pending.key, pending.direction);
  }

  useLayoutEffect(() => {
    const preferred = current.current;
    current.current = keys.includes(preferred) ? preferred : keys[0] || null;
    moving.current = false;
    queued.current = null;
    setView(previous => ({ activeKey: current.current, outgoing: null, direction: 1, sequence: previous.sequence + 1 }));
  }, [signature, reduceMotion]);

  useEffect(() => {
    if (!view.outgoing) return;
    const timer = setTimeout(finish, 560);
    return () => clearTimeout(timer);
  }, [view.sequence, Boolean(view.outgoing)]);

  useEffect(() => {
    if (autoRotate === false || paused || reduceMotion || keys.length < 2 || trailerOpen) return;
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') step(1);
    }, 7000);
    return () => clearInterval(timer);
  }, [autoRotate, paused, reduceMotion, signature, view.activeKey, trailerOpen]);

  useEffect(() => {
    setTrailerUrl('');
    setTrailerError('');
  }, [view.activeKey]);

  async function openTrailer() {
    if (!active?.tmdbId && !active?.id) {
      setTrailerError('Trailer is not available for this title.');
      setTrailerOpen(true);
      return;
    }
    setTrailerOpen(true);
    setTrailerLoading(true);
    setTrailerError('');
    try {
      const kind = active.mediaType === 'tv' ? 'tv' : 'movie';
      const id = active.tmdbId || active.id;
      const response = await fetch('/api/tmdb?' + new URLSearchParams({ path: kind + '/' + id + '/videos' }), { credentials: 'same-origin', cache: 'force-cache' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Trailer could not be loaded.');
      const videos = Array.isArray(data.results) ? data.results : [];
      const video = videos.find(item => item.site === 'YouTube' && item.type === 'Trailer' && item.key && item.official)
        || videos.find(item => item.site === 'YouTube' && item.type === 'Trailer' && item.key)
        || videos.find(item => item.site === 'YouTube' && item.key);
      if (!video) throw new Error('No trailer is available for this title.');
      setTrailerUrl('https://www.youtube-nocookie.com/embed/' + encodeURIComponent(video.key) + '?autoplay=1&mute=1&playsinline=1&rel=0');
    } catch (error) {
      setTrailerError(error.message || 'Trailer could not be loaded.');
    } finally {
      setTrailerLoading(false);
    }
  }

  function onKeyDown(event) {
    if (event.target !== event.currentTarget && /^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(event.target.tagName)) return;
    if (event.key === 'ArrowRight') { event.preventDefault(); step(1); }
    else if (event.key === 'ArrowLeft') { event.preventDefault(); step(-1); }
    else if (event.key === ' ' && event.target === event.currentTarget) { event.preventDefault(); setPaused(value => !value); }
    else if (event.key === 'Escape' && trailerOpen) setTrailerOpen(false);
  }

  async function sendFeedback(value) {
    if (!onFeedback || !active || feedbackBusy) return;
    setFeedbackBusy(true);
    try { await onFeedback(active, value); }
    finally { setFeedbackBusy(false); }
  }

  function renderSlide(title, isActive) {
    if (!title) return null;
    const inWatchlist = isTitleSaved(title, saved);
    const className = `q-hero-slide${view.outgoing ? isActive ? ' q-hero-slide-in' : ' q-hero-slide-out' : ''}`;
    return <div key={`${isActive ? 'in' : 'out'}:${slideKey(title)}`} className={className} data-active={isActive ? 'true' : 'false'} aria-hidden={!isActive} inert={!isActive} role="group" aria-roledescription="slide" aria-label={title.name}
      onAnimationEnd={isActive ? event => { if (event.target === event.currentTarget) finish(); } : undefined}>
      <div className="q-hero-art" style={{ backgroundImage: `url("${title.backdrop || title.poster || ''}")` }} />
      <div className="q-hero-shade" />
      <div className="q-hero-copy">
        <span className="q-feature-label"><Flame size={14} aria-hidden="true"/> In the spotlight</span>
        {title.communityUsers > 1 && <span className="q-hero-community-tag">TRENDING IN GRAND LINE</span>}
        <h2>{title.name}</h2>
        <div className="q-meta"><span><Star size={14} fill="currentColor" aria-hidden="true"/> {title.rating}</span><i/>{title.year}<i/>{title.mediaType === 'tv' ? 'TV Show' : 'Movie'}<i/>{(title.genres || []).slice(0, 2).join(' · ')}</div>
        <p className="q-hero-desc">{title.overview}</p>
        <div className="q-detail-actions">
          {slides.length ? <>
            <button className="q-primary" onClick={() => onOpen(title)}><Play size={17} fill="currentColor" aria-hidden="true"/> Watch now</button>
            <button className="q-secondary" disabled={!saveReady} aria-pressed={inWatchlist} aria-label={(inWatchlist ? 'Remove ' : 'Save ') + title.name + (inWatchlist ? ' from' : ' to') + ' watchlist'} onClick={() => onSave(title)}>{inWatchlist ? <Check size={16} aria-hidden="true"/> : <Plus size={16} aria-hidden="true"/>} {inWatchlist ? 'In watchlist' : 'Watchlist'}</button>
            <button className="q-secondary q-hero-trailer-button" onClick={openTrailer}><Clapperboard size={16}/> Trailer</button>
            {onFeedback && <div className="q-hero-feedback"><button type="button" disabled={feedbackBusy} onClick={() => sendFeedback('like')} aria-label="Recommend more like this" title="More like this"><ThumbsUp size={16}/></button><button type="button" disabled={feedbackBusy} onClick={() => sendFeedback('not_interested')} aria-label="Show me less like this" title="Show me less"><ThumbsDown size={16}/></button></div>}
          </> : <button className="q-primary" onClick={onExplore}>Explore movies <ArrowRight size={16} aria-hidden="true"/></button>}
        </div>
      </div>
    </div>;
  }

  return <section className="q-hero q-hero-carousel" aria-label="Featured movies and TV shows" aria-roledescription="carousel" tabIndex={0}
    data-transitioning={view.outgoing ? 'true' : 'false'} data-direction={view.direction === 1 ? 'next' : 'previous'} style={{ '--hero-direction': view.direction }}
    onKeyDown={onKeyDown}
    onTouchStart={event => { touchStart.current = event.changedTouches[0]?.clientX ?? null; }}
    onTouchEnd={event => { const end = event.changedTouches[0]?.clientX; if (touchStart.current !== null && Number.isFinite(end)) { const delta=end-touchStart.current; if(Math.abs(delta)>48)step(delta<0?1:-1); } touchStart.current=null; }}>
    {view.outgoing && renderSlide(view.outgoing, false)}
    {renderSlide(active, true)}
    <div className="q-hero-bottom">
      <span>Featured <b>{activeIndex + 1} / {Math.max(1, slides.length)}</b>{communityCount>0&&<small className="q-hero-community-count"> · {communityCount} community picks</small>}</span>
      <div className="q-hero-controls">
        <label className="q-hero-mood"><span className="sr-only">Spotlight mood</span><select value={mood} onChange={event=>onMoodChange?.(event.target.value)} aria-label="Filter Spotlight by mood">{SPOTLIGHT_MOODS.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
        {slides.length > 1 && <>
          <button className="q-hero-pause" aria-pressed={paused} onClick={() => setPaused(value => !value)} aria-label={paused ? 'Resume featured titles' : 'Pause featured titles'}>{paused ? <Play size={14}/> : <Pause size={14}/>}</button>
          <button className="q-hero-arrow" aria-label="Previous featured title" onClick={() => step(-1)}><ChevronLeft size={16}/></button>
          <div className="q-hero-dots">{slides.map((title, index) => <button key={keys[index]} className={index === activeIndex ? 'active' : ''} aria-label={`Show ${title.name}`} aria-current={index === activeIndex ? 'true' : undefined} onClick={() => jump(index)}/>)}</div>
          <button className="q-hero-arrow" aria-label="Next featured title" onClick={() => step(1)}><ChevronRight size={16}/></button>
        </>}
      </div>
    </div>
    {trailerOpen && <div className="q-hero-trailer" role="dialog" aria-modal="true" aria-label={active?.name + ' trailer'} onClick={event=>{if(event.target===event.currentTarget)setTrailerOpen(false);}}>
      <button type="button" className="q-hero-trailer-close" onClick={()=>setTrailerOpen(false)} aria-label="Close trailer"><X size={20}/></button>
      {trailerLoading ? <p>Loading trailer…</p> : trailerUrl ? <iframe src={trailerUrl} title={active?.name + ' trailer'} allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen/> : <p>{trailerError}</p>}
    </div>}
  </section>;
}
