import { useCallback, useEffect, useRef, useState } from 'react';
import { cleanProfilePreferences, DEFAULT_PROFILE_PREFERENCES } from './profile-preferences.js';

export function useProfilePreferences({ profileId, profileAccessToken, onProfileLocked }) {
  const [state, setState] = useState({ profileId: '', preferences: DEFAULT_PROFILE_PREFERENCES, loading: true, saving: false, error: '' });
  const [revision, setRevision] = useState(0);
  const current = useRef(null), locked = useRef(onProfileLocked);
  locked.current = onProfileLocked;
  const request = useCallback(async (method, preferences, signal) => {
    const response = await fetch(method === 'GET' ? '/api/profile-preferences?profileId=' + encodeURIComponent(profileId) : '/api/profile-preferences', {
      method, credentials: 'same-origin', cache: 'no-store', signal,
      headers: { 'Content-Type': 'application/json', 'X-Profile-Access': profileAccessToken },
      ...(method === 'PUT' ? { body: JSON.stringify({ profileId, preferences }) } : {})
    });
    const data = await response.json().catch(() => ({}));
    if (response.status === 423 && !signal?.aborted) locked.current?.();
    if (!response.ok) throw new Error(data.error || 'Could not save your taste. Try again.');
    return cleanProfilePreferences(data.preferences);
  }, [profileId, profileAccessToken]);
  useEffect(() => {
    const controller = new AbortController(), identity = { controller, saving: false };
    current.current = identity;
    setState({ profileId, preferences: DEFAULT_PROFILE_PREFERENCES, loading: true, saving: false, error: '' });
    request('GET', null, AbortSignal.any([controller.signal, AbortSignal.timeout(15000)])).then(preferences => {
      if (!controller.signal.aborted && current.current === identity) setState({ profileId, preferences, loading: false, saving: false, error: '' });
    }).catch(error => {
      if (!controller.signal.aborted && current.current === identity) setState(previous => ({ ...previous, loading: false, error: error.message }));
    });
    return () => { controller.abort(); if (current.current === identity) current.current = null; };
  }, [profileId, request, revision]);
  const savePreferences = useCallback(async value => {
    const identity = current.current;
    if (!identity || identity.saving) return false;
    identity.saving = true;
    setState(previous => ({ ...previous, saving: true, error: '' }));
    try {
      const preferences = await request('PUT', cleanProfilePreferences(value), AbortSignal.any([identity.controller.signal, AbortSignal.timeout(15000)]));
      if (current.current !== identity) return false;
      setState({ profileId, preferences, loading: false, saving: false, error: '' });
      return true;
    } catch (error) {
      if (current.current === identity) setState(previous => ({ ...previous, saving: false, error: error.message }));
      return false;
    } finally { identity.saving = false; }
  }, [profileId, request]);
  return {
    ...(state.profileId === profileId ? state : { profileId, preferences: DEFAULT_PROFILE_PREFERENCES, loading: true, saving: false, error: '' }),
    savePreferences, retry: () => setRevision(value => value + 1)
  };
}
