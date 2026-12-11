// Device identity, room codes and names. Pure apart from storage access.

import { APP_ID, CODE_LENGTH, MAX_NAME, SLOT } from './config.js';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // no I or O

export function randomToken(len = 20) {
  const bytes = crypto.getRandomValues(new Uint8Array(len));
  return Array.from(bytes, (b) => (b % 36).toString(36)).join('');
}

export function randomCode(length = CODE_LENGTH) {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
}

export const normalizeCode = (code) => String(code || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, CODE_LENGTH);
export const isCode = (code) => new RegExp(`^[A-Z]{${CODE_LENGTH}}$`).test(code || '');

/** Player characters: the cat faces in public/cats, numbered 1..CAT_COUNT. 0 = none. */
export const CAT_COUNT = 24;
export function cleanCat(c) {
  const n = Number(c);
  return Number.isInteger(n) && n >= 1 && n <= CAT_COUNT ? n : 0;
}
/** A random cat, preferring ones nobody in `taken` has yet. */
export function randomCat(taken = [], rng = Math.random) {
  const used = new Set(taken);
  const free = [];
  for (let i = 1; i <= CAT_COUNT; i++) if (!used.has(i)) free.push(i);
  const pool = free.length ? free : Array.from({ length: CAT_COUNT }, (_, i) => i + 1);
  return pool[Math.floor(rng() * pool.length)];
}

export function cleanName(n, fallback = 'Player') {
  return String(n || '').replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME) || fallback;
}

/** Namespaced key; ?slot=N gives each test tab its own identity. */
export const key = (k) => `${APP_ID}${SLOT ? ':' + SLOT : ''}:${k}`;

/** JSON storage that never throws (private mode, quota, Node). */
export function createStore(backing = safeLocalStorage()) {
  return {
    get(k, fallback = null) {
      try {
        const v = backing.getItem(key(k));
        return v == null ? fallback : JSON.parse(v);
      } catch {
        return fallback;
      }
    },
    set(k, v) {
      try { backing.setItem(key(k), JSON.stringify(v)); } catch {}
    },
    del(k) {
      try { backing.removeItem(key(k)); } catch {}
    },
  };
}

const mem = new Map();
const memoryStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => mem.set(k, String(v)),
  removeItem: (k) => mem.delete(k),
};
export function safeLocalStorage() {
  try {
    const s = globalThis.localStorage;
    s.getItem('x');
    return s;
  } catch {
    return memoryStorage;
  }
}

/** Stable id for this device (per slot). */
export function deviceId(store = createStore()) {
  let id = store.get('device');
  if (!id) {
    id = randomToken(16);
    store.set('device', id);
  }
  return id;
}
