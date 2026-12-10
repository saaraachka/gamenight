// Offline transport for the dev bench and tests: BroadcastChannel between tabs
// (or between objects in one Node process) and localStorage as the "database".
// Same surface as supabase.js.

import { emitter } from './emitter.js';
import { safeLocalStorage } from '../ids.js';

const BEAT_MS = 700;
const EXPIRE_MS = 2500;

export function openBus({ code, meta }) {
  const ev = emitter();
  const bc = new BroadcastChannel(`gn-local-${code}`);
  const self = Math.random().toString(36).slice(2);
  const peers = new Map(); // instance id -> {meta, at}
  let mine = { ...meta };
  let status = 'connecting';
  let closed = false;
  let paused = false; // tests can simulate a dropped connection

  const list = () => [...peers.values()].map((p) => p.meta).concat(mine ? [mine] : []);
  const announce = () => !paused && bc.postMessage({ k: 'p', id: self, meta: mine });
  const emitPresence = () => ev.emit('presence', list());

  bc.onmessage = (e) => {
    if (closed || paused) return;
    const m = e.data;
    if (m.k === 'm') ev.emit('message', structuredClone(m.msg));
    else if (m.k === 'p') {
      const had = peers.get(m.id);
      peers.set(m.id, { meta: m.meta, at: Date.now() });
      if (!had || JSON.stringify(had.meta) !== JSON.stringify(m.meta)) emitPresence();
    } else if (m.k === 'hi') announce();
    else if (m.k === 'bye') {
      if (peers.delete(m.id)) emitPresence();
    }
  };

  const beat = setInterval(() => {
    if (closed || paused) return;
    announce();
    const now = Date.now();
    let changed = false;
    for (const [id, p] of peers) if (now - p.at > EXPIRE_MS) { peers.delete(id); changed = true; }
    if (changed) emitPresence();
  }, BEAT_MS);
  beat.unref?.();

  setTimeout(() => {
    if (closed) return;
    bc.postMessage({ k: 'hi' });
    announce();
    status = 'connected';
    ev.emit('status', status);
    emitPresence();
  }, 10);

  return {
    kind: 'local',
    on: ev.on,
    get status() { return status; },
    presence: list,
    send(msg) {
      if (closed || paused) return false;
      bc.postMessage({ k: 'm', msg });
      return true;
    },
    track(meta) {
      mine = { ...meta };
      announce();
      emitPresence();
    },
    /** Test hook: pretend the network dropped (true) or came back (false). */
    simulateOffline(off) {
      paused = off;
      if (off) {
        peers.clear();
        status = 'reconnecting';
        ev.emit('status', status);
      } else {
        bc.postMessage({ k: 'hi' });
        announce();
        status = 'connected';
        ev.emit('status', status);
      }
      emitPresence();
    },
    close() {
      if (closed) return;
      bc.postMessage({ k: 'bye', id: self });
      closed = true;
      clearInterval(beat);
      bc.close();
    },
  };
}

const LS_PREFIX = 'gn-localdb:';

export function createDb(storage = safeLocalStorage()) {
  const read = (code) => {
    try { return JSON.parse(storage.getItem(LS_PREFIX + code) || 'null'); } catch { return null; }
  };
  const write = (code, row) => storage.setItem(LS_PREFIX + code, JSON.stringify(row));
  const hash = async (t) => {
    const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t));
    return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, '0')).join('');
  };
  return {
    kind: 'local',
    missing: false,
    async getRoom(code) {
      const r = read(code);
      if (!r) return null;
      const { token_hash, ...row } = r;
      return row;
    },
    async createRoom({ code, game, token, hostKey, hostName }) {
      const r = read(code);
      if (r && Date.now() - Date.parse(r.updated_at) < 12 * 3600e3) return 'taken';
      const now = new Date().toISOString();
      write(code, { code, game, status: 'lobby', host_name: hostName, host_key: hostKey, public_state: null, sealed: null, private: null, seq: 0, created_at: now, updated_at: now, token_hash: await hash(token) });
      return 'ok';
    },
    async saveRoom({ code, token, ...fields }) {
      const r = read(code);
      if (!r || r.token_hash !== (await hash(token))) return false;
      write(code, { ...r, ...fields, updated_at: new Date().toISOString() });
      return true;
    },
  };
}
