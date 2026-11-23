import React, { useEffect, useRef, useState } from 'react';
import { Play, X } from 'lucide-react';
import { trailerEmbed } from './lib/trailer.js';

export default function TitleTrailer({ mediaType, tmdbId, title }) {
  const [open, setOpen] = useState(false), [url, setUrl] = useState(''), [error, setError] = useState(''), [loading, setLoading] = useState(false);
  const dialog = useRef(null), trigger = useRef(null), closeButton = useRef(null);
  const supported = ['movie', 'tv'].includes(mediaType) && /^[1-9]\d{0,11}$/.test(String(tmdbId || ''));
  useEffect(() => { setOpen(false); setUrl(''); setError(''); }, [mediaType, tmdbId]);
  useEffect(() => {
    if (!open) return;
    const modal = dialog.current;
    modal.showModal(); closeButton.current?.focus();
    return () => { modal.close(); trigger.current?.focus(); };
  }, [open]);
  useEffect(() => {
    if (!open || !supported) return;
    const controller = new AbortController();
    setLoading(true); setUrl(''); setError('');
    fetch(`/api/tmdb?${new URLSearchParams({ path: `${mediaType}/${tmdbId}/videos` })}`, { credentials: 'same-origin', signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]) })
      .then(async response => { const data = await response.json(); if (!response.ok || !Array.isArray(data.results)) throw new Error('The trailer could not load. Close and try again.'); return data; })
      .then(data => { if (controller.signal.aborted) return; const videos = data.results.filter(video => trailerEmbed(video)).sort((a, b) => Number(Boolean(b.official)) - Number(Boolean(a.official))); const trailer = videos.map(trailerEmbed).find(Boolean); if (!trailer) throw new Error('No trailer is available for this title.'); setUrl(trailer); })
      .catch(cause => { if (!controller.signal.aborted) setError(cause.message); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [open, mediaType, tmdbId, supported]);
  if (!supported) return null;
  return <>
    <button ref={trigger} type="button" className="q-secondary q-trailer-button" onClick={() => setOpen(true)}><Play size={16}/> Watch trailer</button>
    {open && <dialog ref={dialog} className="q-trailer-dialog" aria-labelledby="trailer-heading" onCancel={() => setOpen(false)} onClose={() => setOpen(false)}>
      <div className="q-trailer-heading"><h2 id="trailer-heading">{title} trailer</h2><button ref={closeButton} type="button" className="q-secondary" aria-label="Close trailer" onClick={() => setOpen(false)}><X size={18}/></button></div>
      {loading && <p role="status">Loading trailer…</p>}{error && <p role="alert">{error}</p>}
      {url && <iframe src={url} title={`${title} trailer`} allow="encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin"/>}
      <p className="q-trailer-note">Trailer playback opens only when you choose it. Video controls are provided by YouTube.</p>
    </dialog>}
  </>;
}
