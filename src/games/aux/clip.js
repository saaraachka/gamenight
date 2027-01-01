// One audio element per screen. Browsers only let a page play sound after a
// tap, and iPhones remember that per element, so the first tap primes this one
// and every later clip reuses it.
import { freshUrl } from './songs.js';

const SILENCE = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';

export function createClip(onChange = () => {}) {
  const el = new Audio();
  el.preload = 'auto';
  let song = null;
  let state = 'idle'; // idle | loading | playing | paused | ended | blocked | error
  let retried = false;
  let run = 0;
  const set = (s) => { if (s !== state) { state = s; onChange(); } };

  const prime = () => {
    if (song) return;
    el.src = SILENCE;
    el.play().catch(() => {});
  };
  for (const e of ['pointerdown', 'keydown']) window.addEventListener(e, prime, { once: true, capture: true });

  async function start(url) {
    const mine = ++run;
    el.src = url;
    set('loading');
    try { await el.play(); } catch (e) {
      if (mine !== run) return;
      if (e.name === 'NotAllowedError') return set('blocked');
      if (e.name !== 'AbortError') broken();
    }
  }
  async function broken() {
    if (!song || state === 'error') return;
    const mine = run;
    if (!retried) {
      retried = true;
      const url = await freshUrl(song).catch(() => null);
      if (mine !== run || !song) return;
      if (url) return start(url);
    }
    set('error');
  }
  el.addEventListener('playing', () => song && set('playing'));
  el.addEventListener('pause', () => song && !el.ended && state === 'playing' && set('paused'));
  el.addEventListener('ended', () => song && set('ended'));
  el.addEventListener('error', () => song && broken());

  const api = {
    get song() { return song; },
    get state() { return state; },
    get progress() { return song && el.duration > 0 ? Math.min(1, el.currentTime / el.duration) : 0; },
    play(s) { song = s; retried = false; return start(s.url); },
    resume() { return song && (state === 'error' ? api.play(song) : el.play().catch(() => set('blocked'))); },
    /** The button on a song: play it, or pause if it's the one playing. */
    toggle(s) {
      if (song?.id !== s.id) return api.play(s);
      if (state === 'playing' || state === 'loading') return el.pause(), set('paused');
      return api.resume();
    },
    stop() { run++; song = null; el.pause(); set('idle'); },
    mute(on) { if (el.muted !== on) el.muted = on; },
    destroy() {
      for (const e of ['pointerdown', 'keydown']) window.removeEventListener(e, prime, { capture: true });
      onChange = () => {};
      api.stop();
      el.removeAttribute('src');
    },
  };
  return api;
}
