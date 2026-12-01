import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowRight, Check, ChevronLeft, ChevronRight, Flame, Pause, Play, Plus, Star } from 'lucide-react';
import { isTitleSaved, titleIdentity } from './lib/identity.js';
import './hero-carousel.css';

const slideKey = title => titleIdentity(title) || `${title.mediaType || 'movie'}:${title.id || title.name}`;

export default function HeroCarousel({ slides = [], fallback, onOpen, onSave, saved = [], saveReady, onExplore, autoRotate, reduceMotion }) {
  const keys = slides.map(slideKey);
  const signature = JSON.stringify(keys);
  const current = useRef(keys[0] || null);
  const moving = useRef(false);
  const queued = useRef(null);
  const [paused, setPaused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [view, setView] = useState({ activeKey: current.current, outgoing: null, direction: 1, sequence: 0 });
  const activeIndex = Math.max(0, keys.indexOf(view.activeKey));
  const active = slides[activeIndex] || fallback;

  function start(targetKey, direction) {
    const from = slides.find(title => slideKey(title) === current.current);
    if (!keys.includes(targetKey) || targetKey === current.current) return;
    current.current = targetKey;
    moving.current = !reduceMotion && Boolean(from);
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
    // Catalogue enrichment can reorder slides; preserve the selected title, not its old index.
    const preferred = reduceMotion ? queued.current?.key || current.current : current.current;
    current.current = keys.includes(preferred) ? preferred : keys[0] || null;
    moving.current = false;
    queued.current = null;
    setView(previous => ({ activeKey: current.current, outgoing: null, direction: 1, sequence: previous.sequence + 1 }));
  }, [signature, reduceMotion]);

  useEffect(() => {
    if (!view.outgoing) return;
    // Covers hidden tabs or cancelled CSS animations that do not dispatch animationend.
    const timer = setTimeout(finish, 560);
    return () => clearTimeout(timer);
  }, [view.sequence, Boolean(view.outgoing)]);

  useEffect(() => {
    if (autoRotate === false || paused || reduceMotion || keys.length < 2) return;
    // Keep checking while the page is open; background tabs resume on the next tick.
    // Hover and keyboard focus must not silently disable automatic rotation.
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') step(1);
    }, 7000);
    return () => clearInterval(timer);
  }, [autoRotate, paused, reduceMotion, signature, view.activeKey]);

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
        <h2>{title.name}</h2>
        <div className="q-meta"><span><Star size={14} fill="currentColor" aria-hidden="true"/> {title.rating}</span><i/>{title.year}<i/>Movie<i/>{(title.genres || []).slice(0, 2).join(' · ')}</div>
        <p className="q-hero-desc">{title.overview}</p>
        <div className="q-detail-actions">{slides.length ? <>
          <button className="q-primary" onClick={() => onOpen(title)}><Play size={17} fill="currentColor" aria-hidden="true"/> Watch now</button>
          <button className="q-secondary" disabled={!saveReady} aria-pressed={inWatchlist} aria-label={(inWatchlist ? 'Remove ' : 'Save ') + title.name + (inWatchlist ? ' from' : ' to') + ' watchlist'} onClick={() => onSave(title)}>{inWatchlist ? <Check size={16} aria-hidden="true"/> : <Plus size={16} aria-hidden="true"/>} {inWatchlist ? 'In watchlist' : 'Watchlist'}</button>
        </> : <button className="q-primary" onClick={onExplore}>Explore movies <ArrowRight size={16} aria-hidden="true"/></button>}</div>
      </div>
    </div>;
  }

  return <section className="q-hero q-hero-carousel" aria-label="Featured movies" aria-roledescription="carousel" data-transitioning={view.outgoing ? 'true' : 'false'} data-direction={view.direction === 1 ? 'next' : 'previous'} style={{ '--hero-direction': view.direction }}
    onPointerEnter={() => setHovered(true)} onPointerLeave={() => setHovered(false)} onFocusCapture={() => setFocused(true)} onBlurCapture={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}>
    {view.outgoing && renderSlide(view.outgoing, false)}
    {renderSlide(active, true)}
    <div className="q-hero-bottom"><span>Featured films <b>{activeIndex + 1} / {Math.max(1, slides.length)}</b></span>{slides.length > 1 && <div className="q-hero-controls">
      <button className="q-hero-pause" aria-pressed={paused} onClick={() => setPaused(value => !value)} aria-label={paused ? 'Resume featured movies' : 'Pause featured movies'}>{paused ? <Play size={14}/> : <Pause size={14}/>}</button>
      <button className="q-hero-arrow" aria-label="Previous featured movie" onClick={() => step(-1)}><ChevronLeft size={16}/></button>
      <div className="q-hero-dots">{slides.map((title, index) => <button key={keys[index]} className={index === activeIndex ? 'active' : ''} aria-label={`Show ${title.name}`} aria-current={index === activeIndex ? 'true' : undefined} onClick={() => jump(index)}/>)}</div>
      <button className="q-hero-arrow" aria-label="Next featured movie" onClick={() => step(1)}><ChevronRight size={16}/></button>
    </div>}</div>
  </section>;
}
