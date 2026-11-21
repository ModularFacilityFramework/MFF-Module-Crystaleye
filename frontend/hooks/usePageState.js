// Page-state persistence (CLAUDE.md "Page state persistence"): every tab,
// selection, filter, sort, expanded section and unsaved draft in this module
// goes through this one hook, so it survives leaving the page and a browser
// reload, per user. It is the ONLY place that knows how state is stored.
//
// INTERIM: mff-core is providing a shared page-state helper. Until it is
// published, state is kept in this browser's localStorage, keyed by module +
// user id + `key` (so one user's state never shows for another, and it is
// not cleared on logout). When core's helper arrives, replace the body of
// this file with a call to it - every caller keeps the same
// `[value, setValue] = usePageState(coreApi, key, initial)` signature.
//
// setValue accepts a value or an updater function, like useState's. Setting
// null/undefined clears the saved value, so the next load uses `initial`.
import { useCallback, useEffect, useRef, useState } from 'react';

function storageKeyFor(userId, key) {
  return userId == null ? null : `mff:crystaleye:${userId}:${key}`;
}

function load(storageKey, initial) {
  if (storageKey == null) return initial;
  try {
    const raw = window.localStorage.getItem(storageKey);
    return raw == null ? initial : JSON.parse(raw);
  } catch (err) {
    return initial;
  }
}

function save(storageKey, value) {
  if (storageKey == null) return;
  try {
    if (value === null || value === undefined) window.localStorage.removeItem(storageKey);
    else window.localStorage.setItem(storageKey, JSON.stringify(value));
  } catch (err) {
    // Storage full or blocked: state just stops persisting, the page still works.
  }
}

export default function usePageState(coreApi, key, initial) {
  const { userData } = coreApi.useAuth();
  const userId = userData && userData.user ? userData.user.id : null;
  const storageKey = storageKeyFor(userId, key);

  const [value, setValue] = useState(() => load(storageKey, initial));

  // The user id is not known until login finishes: when the key changes,
  // load what was saved under the new one.
  const loadedKey = useRef(storageKey);
  useEffect(() => {
    if (loadedKey.current === storageKey) return;
    loadedKey.current = storageKey;
    setValue(load(storageKey, initial));
    // `initial` is deliberately not a dependency: it only seeds a missing value.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey]);

  const set = useCallback(next => {
    setValue(prev => {
      const resolved = typeof next === 'function' ? next(prev) : next;
      save(storageKey, resolved);
      return resolved === undefined ? initial : resolved;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey]);

  return [value, set];
}
