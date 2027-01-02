// Shared helpers for the core tests: isolated per-device storage, the offline
// network, and a waiting helper.
import { createStore } from '../src/core/ids.js';
import { deviceKeys } from '../src/core/seal.js';
import { openBus, createDb } from '../src/core/net/local.js';
import { makeRegistry } from '../src/core/registry.js';
import durak from '../src/games/durak/rules.js';
import bigtwo from '../src/games/bigtwo/rules.js';
import threerows from '../src/games/threerows/rules.js';
import scopa from '../src/games/scopa/rules.js';
import scala40 from '../src/games/scala40/rules.js';
import mahjong from '../src/games/mahjong/rules.js';
import tessera from '../src/games/tessera/rules.js';
import kozel from '../src/games/kozel/rules.js';
import whiskers from '../src/games/whiskers/rules.js';
import beadlock from '../src/games/beadlock/rules.js';
import talltails from '../src/games/talltails/rules.js';
import hairball from '../src/games/hairball/rules.js';
import aux from '../src/games/aux/rules.js';
import crosspatch from '../src/games/crosspatch/rules.js';
import litter from '../src/games/litter/rules.js';
import anagrams from '../src/games/anagrams/rules.js';

// The pure side of every game (the views need a browser).
export const registry = makeRegistry([durak, bigtwo, threerows, scopa, scala40, mahjong, tessera, kozel, whiskers, beadlock, talltails, hairball, aux, crosspatch, litter, anagrams]);

export function memBacking() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}

/** A fake device: its own storage, id and keys. */
export async function device(name, backing = memBacking()) {
  const store = createStore(backing);
  const keys = await deviceKeys(store);
  return { store, keys, backing, me: { dev: `dev-${name}-${Math.random().toString(36).slice(2, 7)}`, name } };
}

const sharedDb = memBacking();
export const net = () => ({ openBus, db: createDb(sharedDb) });

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function until(pred, { timeout = 8000, every = 20, what = 'condition' } = {}) {
  const t0 = Date.now();
  for (;;) {
    const v = await pred();
    if (v) return v;
    if (Date.now() - t0 > timeout) throw new Error(`Timed out waiting for ${what}`);
    await sleep(every);
  }
}

let n = 0;
export const freshCode = () => `T${'ABCDEFGHJKLMNPQRSTUVWXYZ'[n++ % 24]}${'ABCDEFGHJKLMNPQRSTUVWXYZ'[Math.floor(Math.random() * 24)]}${'ABCDEFGHJKLMNPQRSTUVWXYZ'[Math.floor(Math.random() * 24)]}`;

/** Pick a move for a phone from what it can see (public table + own hand + legal moves). */
export function phonePolicy(v) {
  const L = v.legal;
  if (!L || v.phase !== 'playing') return null;
  const p = v.pending;
  if (!p || !p.actors.includes(v.you)) return null;
  if (p.kind === 'lead') return { type: 'attack', card: L.attack[0] };
  if (p.kind === 'defend') {
    const [card, targets] = Object.entries(L.defend)[0] || [];
    return card ? { type: 'defend', card, target: targets[0] } : { type: 'take' };
  }
  if (L.attack.length && Math.random() < 0.5) return { type: 'attack', card: L.attack[0] };
  return { type: 'done' };
}
