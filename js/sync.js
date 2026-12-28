// Talks to the Google Sheet. One request both uploads anything waiting on this
// phone and downloads whatever changed in the Sheet since the last time.

import { S, applyPull, persist } from './store.js';

export const net = { state: 'idle', error: '' }; // idle | syncing | offline | auth | error
const listeners = new Set();
export const onNet = (fn) => listeners.add(fn);
const setState = (state, error = '') => {
  if (net.state === state && net.error === error) return;
  net.state = state;
  net.error = error;
  listeners.forEach((fn) => fn());
};

let busy = false;
let again = false;

export async function syncNow() {
  if (!S.conn) return false;
  if (busy) { again = true; return false; }
  busy = true;
  setState('syncing');
  const sent = S.outbox.length;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 45000);
  try {
    const res = await fetch(S.conn.url, {
      method: 'POST',
      // text/plain keeps this a "simple" request, which Apps Script web apps need.
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ k: S.conn.key, since: S.since, ops: S.outbox.slice(0, sent) }),
      redirect: 'follow',
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    if (!data.ok) {
      setState(data.error === 'auth' ? 'auth' : 'error', data.error || 'error');
      return false;
    }
    S.outbox.splice(0, sent);
    applyPull(data);
    setState('idle');
    return true;
  } catch (e) {
    setState(navigator.onLine === false ? 'offline' : 'error', String(e.message || e));
    persist();
    return false;
  } finally {
    clearTimeout(timer);
    busy = false;
    if (again) { again = false; setTimeout(syncNow, 50); }
  }
}

let started = false;
export function startSync() {
  if (started) return;
  started = true;
  const tick = () => { if (document.visibilityState === 'visible') syncNow(); };
  setInterval(tick, 20000);
  document.addEventListener('visibilitychange', tick);
  addEventListener('online', tick);
  addEventListener('focus', tick);
  tick();
}

/** Called after every local change so uploads go out within a moment. */
let soon = 0;
export function syncSoon() {
  clearTimeout(soon);
  soon = setTimeout(syncNow, 400);
}
