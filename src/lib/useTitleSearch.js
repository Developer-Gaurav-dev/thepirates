import { useCallback, useEffect, useReducer, useRef } from 'react';
import { createSearchState, fetchSearchPage, searchReducer } from './discovery.js';

export function useTitleSearch({ active, query, mediaType, normalize }) {
  const term = active ? query.trim().slice(0, 200) : '';
  const key = JSON.stringify([term, mediaType]);
  const [state, dispatch] = useReducer(searchReducer, key, createSearchState);
  const requests = useRef(new Map());
  const requestPage = useCallback(async (requestKey, requestTerm, kind, page) => {
    const id = `${requestKey}:${kind}`;
    if (requests.current.has(id)) return;
    const controller = new AbortController();
    requests.current.set(id, controller);
    dispatch({ type: 'start', key: requestKey, mediaType: kind });
    try {
      const result = await fetchSearchPage(requestTerm, kind, page, controller.signal);
      if (!controller.signal.aborted) dispatch({
        type: 'success', key: requestKey, mediaType: kind,
        items: result.results.map(item => normalize(item, kind)).filter(Boolean), nextPage: result.nextPage
      });
    } catch (error) {
      if (!controller.signal.aborted) dispatch({ type: 'error', key: requestKey, mediaType: kind, error: error.message });
    } finally {
      if (requests.current.get(id) === controller) requests.current.delete(id);
    }
  }, [normalize]);

  useEffect(() => {
    dispatch({ type: 'reset', key });
    if (term) (mediaType === 'all' ? ['movie', 'tv'] : [mediaType]).forEach(kind => requestPage(key, term, kind, 1));
    const activeRequests = requests.current;
    return () => {
      activeRequests.forEach(controller => controller.abort());
      activeRequests.clear();
    };
  }, [key, term, mediaType, requestPage]);

  const current = state.key === key ? state : createSearchState(key);
  const kinds = mediaType === 'all' ? ['movie', 'tv'] : [mediaType];
  return {
    streams: current.streams,
    kinds,
    items: kinds.flatMap(kind => current.streams[kind].items),
    loading: Boolean(term && kinds.some(kind => ['loading', 'idle'].includes(current.streams[kind].status))),
    loadMore(kind) {
      const stream = current.streams[kind];
      if (term && stream?.nextPage && stream.status !== 'loading') requestPage(key, term, kind, stream.nextPage);
    }
  };
}
