import React, { useEffect, useState } from 'react';
import { SEARCH_GENRES, SEARCH_LANGUAGES } from './lib/discovery.js';
import { DEFAULT_PROFILE_PREFERENCES } from './lib/profile-preferences.js';

export default function TastePreferences({ preferences = DEFAULT_PROFILE_PREFERENCES, loading, saving, error, onSave, onSkip, onClose, onRetry, onboarding = false, supportsAutoplay = false }) {
  const [draft, setDraft] = useState(preferences);
  useEffect(() => { setDraft(preferences); }, [preferences]);
  const toggle = (field, value) => setDraft(previous => ({ ...previous, [field]: previous[field].includes(value) ? previous[field].filter(item => item !== value) : [...previous[field], value] }));
  return <section className={'q-taste' + (onboarding ? ' q-taste-onboarding' : '')} aria-label="Profile taste preferences">
    <div className="q-taste-heading"><div><h2>{onboarding ? 'Chart your next adventure' : 'Your viewing taste'}</h2><p>Choose the genres and languages you enjoy. Your picks shape this profile’s recommendations.</p></div>{onClose && <button type="button" className="q-secondary" onClick={onClose} disabled={saving}>Close</button>}</div>
    {error && <p className="q-taste-error" role="alert">{error}{onRetry && <button type="button" className="q-secondary" onClick={onRetry} disabled={loading || saving}>Retry</button>}</p>}
    {loading ? <p role="status">Loading your taste…</p> : <form onSubmit={event => { event.preventDefault(); onSave({ ...draft, onboarded: true }); }}>
      <fieldset className="q-taste-group" disabled={saving}><legend>Favorite genres · choose up to 8</legend><div className="q-taste-options">{SEARCH_GENRES.map(genre => <label className={'q-taste-choice' + (draft.genres.includes(genre) ? ' is-selected' : '')} key={genre}><input type="checkbox" checked={draft.genres.includes(genre)} disabled={!draft.genres.includes(genre) && draft.genres.length >= 8} onChange={() => toggle('genres', genre)}/><span>{genre}</span></label>)}</div></fieldset>
      <fieldset className="q-taste-group" disabled={saving}><legend>Preferred languages · choose up to 6</legend><div className="q-taste-options">{SEARCH_LANGUAGES.map(([code, label]) => <label className={'q-taste-choice' + (draft.languages.includes(code) ? ' is-selected' : '')} key={code}><input type="checkbox" checked={draft.languages.includes(code)} disabled={!draft.languages.includes(code) && draft.languages.length >= 6} onChange={() => toggle('languages', code)}/><span>{label}</span></label>)}</div></fieldset>
      <fieldset className="q-taste-group" disabled={saving}><legend>Player language defaults</legend><p>Applied when opening the player. Availability depends on the source.</p><div className="q-taste-options">{[['subtitleLanguage', 'Preferred subtitles'], ['audioLanguage', 'Preferred audio']].map(([field, label]) => <label key={field}>{label}<select aria-label={label} value={draft[field]} onChange={event => setDraft(previous => ({ ...previous, [field]: event.target.value }))}><option value="">Player default</option>{SEARCH_LANGUAGES.map(([code, name]) => <option key={code} value={code}>{name}</option>)}</select></label>)}</div></fieldset>
      {supportsAutoplay && <label className="q-taste-choice"><input type="checkbox" checked={draft.autoplayNext} disabled={saving} onChange={event => setDraft(previous => ({ ...previous, autoplayNext: event.target.checked }))}/><span>Play the next episode automatically</span></label>}
      <div className="q-taste-actions"><button type="submit" className="q-primary" disabled={saving}>{saving ? 'Saving…' : 'Save my taste'}</button>{onboarding && onSkip && <button type="button" className="q-secondary" disabled={saving} onClick={onSkip}>Skip for now</button>}</div>
    </form>}
  </section>;
}
