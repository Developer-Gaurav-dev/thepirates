import React, { useEffect, useState } from 'react';
import { Bookmark, Check, Play, SkipForward } from 'lucide-react';
import { formatPosition, parsePosition } from './lib/playback.js';

export default function WatchingControls({ watching, title, season, episode, onNextEpisode, nextLabel = 'Next episode', hasNext = false }) {
  const [position, setPosition] = useState(''), [inputError, setInputError] = useState('');
  useEffect(() => { setPosition(''); setInputError(''); }, [title?.tmdbId, title?.imdbId, season, episode]);
  const seconds = watching.nativePosition?.currentTime ?? watching.current?.progress_seconds ?? 0;
  const canResume = watching.canSeek && watching.current?.progress_seconds > 0 && !watching.current.completed && ['ready', 'seeking'].includes(watching.playerStatus);
  const saveBookmark = event => {
    event.preventDefault();
    const parsed = position.trim() ? parsePosition(position) : Math.floor(seconds);
    if (parsed === null) { setInputError('Use a time such as 12:30 or 1:12:30.'); return; }
    setInputError(''); watching.bookmark(parsed).catch(() => {});
  };
  return <section className="q-watching-controls" aria-label="Watch log controls">
    <div className="q-watching-head"><div><h3>Your place aboard</h3><p>{watching.playerStatus === 'unsupported' ? 'This source cannot report its timeline. Save a manual bookmark and set that time inside the player.' : watching.playerStatus === 'unmapped' ? 'This title has no verified player ID mapping. Manual bookmarks remain available.' : watching.playerStatus === 'seeking' ? 'Resume requested. Waiting for the player to confirm the position…' : watching.playerStatus === 'ready' ? 'This source can sync actual playback position to your profile.' : 'Waiting for the player’s tracking capabilities. Manual bookmarks are available.'}</p></div></div>
    {watching.resumeConfirmed !== null && <p className="q-watching-status" role="status">Player resumed at {formatPosition(watching.resumeConfirmed)}.</p>}
    {watching.conflicted && <p className="q-watching-status" role="alert">Another device changed this title. Resume the saved position or save a bookmark to continue syncing from here.</p>}
    <div className="q-watching-actions">
      {watching.playerStatus === 'seeking' && watching.nativePosition && <button type="button" className="q-secondary" onClick={watching.trackCurrentPosition}>Continue tracking current position</button>}
      {canResume && <button type="button" className="q-secondary" disabled={watching.playerStatus === 'seeking'} onClick={() => watching.resume()}><Play size={16} /> Resume at {formatPosition(watching.current.progress_seconds)}</button>}
      <button type="button" className="q-secondary" disabled={watching.saving} onClick={() => watching.markWatched(!watching.current?.completed).catch(() => {})}><Check size={16} />{watching.current?.completed ? 'Mark unwatched' : 'Mark watched'}</button>
      {title.mediaType === 'tv' && <button type="button" className="q-secondary" onClick={onNextEpisode} disabled={!hasNext}><SkipForward size={16} />{nextLabel}</button>}
    </div>
    {watching.playerStatus === 'ready' && watching.nativePosition ? <button type="button" className="q-secondary" disabled={watching.saving} onClick={() => watching.bookmark(Math.floor(seconds)).catch(() => {})}><Bookmark size={16} />Save current position</button> : <form className="q-watching-bookmark" onSubmit={saveBookmark}><label>Manual bookmark<input value={position} onChange={event => setPosition(event.target.value)} placeholder={formatPosition(seconds)} inputMode="text" maxLength={12} aria-describedby="q-bookmark-note" /></label><button type="submit" className="q-secondary" disabled={watching.saving}><Bookmark size={16} />Save bookmark</button><small id="q-bookmark-note">Enter minutes:seconds or hours:minutes:seconds. A bookmark is a position, not proof of viewing time.</small></form>}
    {watching.saving && <p className="q-watching-status" role="status">Saving your watch log…</p>}
    {(inputError || watching.error) && <div className="q-watching-error" role="alert"><span>{inputError || watching.error}</span>{watching.error && <button type="button" onClick={watching.refresh}>Reload watch log</button>}</div>}
  </section>;
}
