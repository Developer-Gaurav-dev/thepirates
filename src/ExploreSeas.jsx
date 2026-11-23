import React, { useState } from 'react';
import { Compass, LoaderCircle } from 'lucide-react';
import { canViewTitle } from './lib/permissions.js';
import { SEARCH_LANGUAGES } from './lib/discovery.js';
import { DEFAULT_DISCOVERY_FILTERS, DISCOVERY_GENRES, useDiscovery } from './lib/useDiscovery.js';
import { titleIdentity } from './lib/identity.js';

export default function ExploreSeas({ normalize, permissions, renderCard }) {
  const [filters, setFilters] = useState(DEFAULT_DISCOVERY_FILTERS);
  const discovery = useDiscovery({ filters, normalize });
  const titles = discovery.items.filter(item => canViewTitle(item, permissions));
  const update = (name, value) => setFilters(previous => ({ ...previous, [name]: value }));
  return <section className="q-explore-seas" aria-labelledby="explore-heading">
    <div className="q-page-heading"><div><h1 id="explore-heading">Explore the seas</h1><p>Chart a course through movies and series with catalogue-wide filters.</p></div><Compass size={30} aria-hidden="true"/></div>
    <div className="q-discovery-controls">
      <label>Title type<select value={filters.mediaType} onChange={event => update('mediaType', event.target.value)}><option value="all">Movies and TV</option><option value="movie">Movies</option><option value="tv">TV shows</option></select></label>
      <label>Genre<select value={filters.genre} onChange={event => update('genre', event.target.value)}><option value="">All genres</option>{DISCOVERY_GENRES.map(genre => <option key={genre.label} value={genre.label}>{genre.label}{!genre.tv ? ' (movies)' : ''}</option>)}</select></label>
      <label>Original language<select value={filters.language} onChange={event => update('language', event.target.value)}><option value="">All languages</option>{SEARCH_LANGUAGES.map(([code, label]) => <option key={code} value={code}>{label}</option>)}</select></label>
      <label>Release / first air year<input inputMode="numeric" maxLength={4} placeholder="Any year" value={filters.year} onChange={event => update('year', event.target.value.replace(/\D/g, '').slice(0, 4))}/></label>
      <label>Catalogue order<select value={filters.sort} onChange={event => update('sort', event.target.value)}><option value="popular">Popular first</option><option value="rating">Highest rated</option><option value="newest">Newest released</option><option value="title">Original title A–Z</option></select></label>
      <button type="button" className="q-discovery-reset" onClick={() => setFilters(DEFAULT_DISCOVERY_FILTERS)}>Clear filters</button>
    </div>
    <p className="q-search-summary" role="status" aria-live="polite">{discovery.loading ? 'Scouting titles… ' : ''}{titles.length} {titles.length === 1 ? 'title' : 'titles'} shown for your profile.</p>
    <div className="q-results-grid" aria-busy={discovery.loading}>{titles.map(item => <React.Fragment key={titleIdentity(item)}>{renderCard(item)}</React.Fragment>)}</div>
    {!titles.length && !discovery.loading && <div className="q-empty"><Compass size={28}/><h2>No titles on this course</h2><p>Clear a filter, choose another title type, or load another page. Your profile’s content rules still apply.</p></div>}
    {!discovery.kinds.length && <p role="status">Choose Movies to explore this genre.</p>}
    <div className="q-search-pages">{discovery.kinds.map(kind => {
      const stream = discovery.streams[kind], label = kind === 'movie' ? 'movies' : 'TV shows';
      return <div className="q-search-page" key={kind}><b>{kind === 'movie' ? 'Movies' : 'TV shows'}</b>{stream.error && <p role="alert">{stream.error}</p>}
        {stream.nextPage ? <button type="button" className="q-secondary" disabled={stream.status === 'loading'} onClick={() => discovery.loadMore(kind)}>{stream.status === 'loading' ? <><LoaderCircle size={15} className="spin"/> Loading {label}…</> : stream.error ? `Retry ${label}` : `More ${label}`}</button> : <small>All matching pages explored.</small>}
      </div>;
    })}</div>
  </section>;
}
