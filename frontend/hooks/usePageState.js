// Page-state persistence (CLAUDE.md "Page state persistence"): every tab,
// selection, filter, sort, expanded section and unsaved draft in this module
// goes through this one hook, so it survives leaving the page and a browser
// reload, per user.
//
//   const [value, setValue, reset] = usePageState(coreApi, key, initial, validate);
//
// - key: 'crystaleye.<page>.<what>' (core's naming rule: module id first,
//   A-Za-z0-9 _ . : - only, max 120 chars).
// - validate (optional): array of allowed values, or (value) => boolean, so a
//   saved value that no longer makes sense falls back to `initial` silently.
// - setValue takes a value or an updater, like useState. reset() forgets the
//   saved value (use it after a successful save or a cancel).
//
// This is core's coreApi.usePageState (per user, saved in the browser and on
// the server, survives reload and logout). Only if the running core is older
// and does not provide it, a localStorage copy keyed by user id is used
// instead, so the module still behaves the same.
import { useCallback, useEffect, useRef, useState } from 'react';

function isValid(value, validate) {
  if (validate === undefined) return true;
  try {
    if (Array.isArray(validate)) return validate.includes(value);
    if (typeof validate === 'function') return !!validate(value);
    if (validate && typeof validate.validate === 'function') return !!validate.validate(value);
  } catch (err) {
    return false;
  }
  return true;
}

function storageKeyFor(userId, key) {
  return userId == null ? null : `mff:${userId}:${key}`;
}

function load(storageKey, initial, validate) {
  if (storageKey == null) return initial;
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (raw == null) return initial;
    const value = JSON.parse(raw);
    return isValid(value, validate) ? value : initial;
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

// Fallback for a core without usePageState. Same [value, set, reset] shape.
function useLocalPageState(coreApi, key, initial, validate) {
  const { userData } = coreApi.useAuth();
  const userId = userData && userData.user ? userData.user.id : null;
  const storageKey = storageKeyFor(userId, key);

  const [value, setValue] = useState(() => load(storageKey, initial, validate));

  // The user id is not known until login finishes: when the key changes,
  // load what was saved under the new one.
  const loadedKey = useRef(storageKey);
  useEffect(() => {
    if (loadedKey.current === storageKey) return;
    loadedKey.current = storageKey;
    setValue(load(storageKey, initial, validate));
    // `initial` and `validate` only seed a missing/invalid value.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey]);

  const set = useCallback(next => {
    setValue(prev => {
      const resolved = typeof next === 'function' ? next(prev) : next;
      save(storageKey, resolved);
      return resolved;
    });
  }, [storageKey]);

  const reset = useCallback(() => {
    save(storageKey, null);
    setValue(initial);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey]);

  return [value, set, reset];
}

function useCorePageState(coreApi, key, initial, validate) {
  return coreApi.usePageState(key, initial, validate);
}

export default function usePageState(coreApi, key, initial, validate) {
  // Whether core provides the helper is fixed for the life of the app, so the
  // same hook runs on every render.
  const usePageStateImpl = typeof coreApi.usePageState === 'function' ? useCorePageState : useLocalPageState;
  return usePageStateImpl(coreApi, key, initial, validate);
}
