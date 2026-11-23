import React from 'react';
import { Play, X, LoaderCircle } from 'lucide-react';
import { formatPosition } from './lib/playback.js';

export default function ContinueWatching({ entries, onOpen, onDismiss, loading, error, onRetry, busyKey='' }) {
  return <section className="q-watching" aria-label="Continue watching">
    <div className="q-watching-head"><div><h2>Continue your voyage</h2><p>Saved positions and episodes for this profile.</p></div>{loading && <span role="status">Syncing your watch log…</span>}</div>
    {error && <div className="q-watching-error" role="alert"><span>{error}</span><button type="button" onClick={onRetry}>Retry watch log</button></div>}
    {!loading && !entries.length && <p className="q-watching-status">Open a title and save your place. It will be waiting here.</p>}
    <div className="q-watching-list">{entries.map(row => <article className="q-watching-card" key={row.title_key}>
      <button type="button" className="q-watching-art" disabled={Boolean(busyKey)} onClick={() => onOpen(row)} aria-label={`Continue ${row.title.name}`}>
        <img src={row.title.backdrop || row.title.poster || '/poster-placeholder.svg'} alt="" loading="lazy" onError={event => { if (!event.currentTarget.src.endsWith('/poster-placeholder.svg')) event.currentTarget.src = '/poster-placeholder.svg'; }} />
        {busyKey===row.title_key?<LoaderCircle size={24} className="spin" aria-hidden="true"/>:<Play size={24} aria-hidden="true" />}
      </button>
      <button type="button" className="q-watching-dismiss" onClick={() => onDismiss(row).catch(() => {})} aria-label={`Remove ${row.title.name} from Continue watching`}><X size={17} /></button>
      <div className="q-watching-copy"><strong>{row.title.name}</strong><small>{row.title.mediaType === 'tv' ? `Season ${row.season}, episode ${row.episode}${row.completed ? ' completed' : ''}` : 'Movie'}{row.progress_seconds > 0 ? ` · ${formatPosition(row.progress_seconds)}` : ''}</small>{row.completed&&row.title.mediaType==='tv'&&<small>Find the next episode</small>}<small>{row.source === 'provider' ? 'Player-reported position' : 'Your manual bookmark'}</small></div>
      {row.duration_seconds > 0 && <progress className="q-watching-progress" max={row.duration_seconds} value={row.progress_seconds} aria-label={`Saved position for ${row.title.name}`} />}
    </article>)}</div>
  </section>;
}
