// Supabase transport: one Realtime channel per room (broadcast + presence)
// and the `rooms` table, written only through the functions in
// supabase/schema.sql. Same surface as local.js.

import { createClient } from '@supabase/supabase-js';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../config.js';
import { emitter } from './emitter.js';

let client = null;
export function supabase() {
  client ||= createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    realtime: { params: { eventsPerSecond: 30 }, heartbeatIntervalMs: 15000 },
  });
  return client;
}

export function openBus({ code, meta }) {
  const sb = supabase();
  const ev = emitter();
  let mine = { ...meta };
  let status = 'connecting';
  let channel = null;
  let closed = false;
  let presence = [];
  let rejoinTimer = null;
  let lastJoinedAt = 0;

  const setStatus = (s) => {
    if (s === status) return;
    status = s;
    ev.emit('status', s);
  };

  function readPresence() {
    const state = channel?.presenceState() || {};
    const seen = new Map();
    for (const metas of Object.values(state)) {
      for (const m of metas) {
        const { presence_ref, ...rest } = m;
        if (rest.pk) seen.set(rest.pk, rest);
      }
    }
    presence = [...seen.values()];
    ev.emit('presence', presence);
  }

  function join() {
    if (closed) return;
    clearTimeout(rejoinTimer);
    if (channel) {
      const old = channel;
      channel = null;
      sb.removeChannel(old).catch(() => {});
    }
    const ch = sb.channel(`gn:${code}`, {
      config: { broadcast: { self: false, ack: false }, presence: { key: mine.pk } },
    });
    channel = ch;
    ch.on('broadcast', { event: 'm' }, ({ payload }) => {
      if (channel === ch && payload && typeof payload === 'object') ev.emit('message', payload);
    });
    ch.on('presence', { event: 'sync' }, () => channel === ch && readPresence());
    ch.subscribe((s) => {
      if (channel !== ch || closed) return;
      if (s === 'SUBSCRIBED') {
        lastJoinedAt = Date.now();
        ch.track(mine).catch(() => {});
        setStatus('connected');
      } else if (s === 'CHANNEL_ERROR' || s === 'TIMED_OUT' || s === 'CLOSED') {
        setStatus('reconnecting');
        // realtime-js retries on its own; if it stays down, start over.
        clearTimeout(rejoinTimer);
        rejoinTimer = setTimeout(() => status !== 'connected' && join(), 8000);
      }
    });
  }

  // Phones freeze background tabs. When we come back, make sure the socket is
  // really alive rather than waiting for a heartbeat to notice.
  const onWake = () => {
    if (closed || document.visibilityState !== 'visible') return;
    const joined = channel?.state === 'joined' && sb.realtime.isConnected();
    if (!joined || Date.now() - lastJoinedAt > 60000) {
      if (!joined) setStatus('reconnecting');
      if (!sb.realtime.isConnected()) sb.realtime.connect();
      if (!joined) join();
      else ch_track();
    }
  };
  const ch_track = () => channel?.track(mine).catch(() => {});
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onWake);
    window.addEventListener('online', onWake);
    window.addEventListener('pageshow', onWake);
  }

  join();

  return {
    kind: 'supabase',
    on: ev.on,
    get status() { return status; },
    presence: () => presence,
    send(msg) {
      if (!channel || status !== 'connected') return false;
      channel.send({ type: 'broadcast', event: 'm', payload: msg }).catch(() => {});
      return true;
    },
    track(meta) {
      mine = { ...meta };
      if (status === 'connected') ch_track();
    },
    close() {
      closed = true;
      clearTimeout(rejoinTimer);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onWake);
        window.removeEventListener('online', onWake);
        window.removeEventListener('pageshow', onWake);
      }
      if (channel) {
        channel.untrack().catch(() => {});
        sb.removeChannel(channel).catch(() => {});
      }
      channel = null;
    },
  };
}

// PostgREST answers these when the table or function doesn't exist yet,
// i.e. supabase/schema.sql hasn't been run.
const MISSING = new Set(['PGRST202', 'PGRST205', '42P01', '42883']);

export function createDb() {
  const sb = supabase();
  const db = {
    kind: 'supabase',
    missing: false,
    async getRoom(code) {
      const { data, error } = await sb.from('rooms').select('*').eq('code', code).maybeSingle();
      if (error) {
        if (MISSING.has(error.code)) { db.missing = true; return null; }
        throw error;
      }
      return data;
    },
    async createRoom({ code, game, token, hostKey, hostName }) {
      const { data, error } = await sb.rpc('create_room', { p_code: code, p_game: game, p_token: token, p_host_key: hostKey, p_host_name: hostName });
      if (error) {
        if (MISSING.has(error.code)) { db.missing = true; return 'ok'; }
        throw error;
      }
      return data ? 'ok' : 'taken';
    },
    async saveRoom({ code, token, status, game, host_name, host_key, public_state, sealed, private: priv, seq }) {
      if (db.missing) return false;
      const { data, error } = await sb.rpc('save_room', {
        p_code: code, p_token: token, p_status: status, p_game: game, p_host_name: host_name, p_host_key: host_key,
        p_public: public_state, p_sealed: sealed, p_private: priv, p_seq: seq,
      });
      if (error) {
        if (MISSING.has(error.code)) { db.missing = true; return false; }
        throw error;
      }
      return !!data;
    },
  };
  return db;
}
