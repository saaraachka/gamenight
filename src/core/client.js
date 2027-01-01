// A phone that joined someone else's room, or a TV. Renders what the host
// broadcasts, decrypts this player's private view, and sends sealed actions.
// DOM-free apart from what the bus does; testable in Node.

import { createKeyring, seal, open } from './seal.js';
import { cleanName } from './ids.js';
import { HELLO_RETRY_MS, HOST_GONE_AFTER_MS, ROOM_CHECK_MS } from './config.js';
import { emitter } from './net/emitter.js';

/**
 * @param {object} o
 * @param {string} o.code
 * @param {'player'|'tv'} o.role
 * @param {object} o.net      {openBus, db}
 * @param {{dev:string,name:string}} o.me
 * @param {{publicJwk:object, privateKey:CryptoKey}} [o.keys]  players only
 */
export async function createClient({ code, role = 'player', net, me, keys, timers = globalThis }) {
  const ev = emitter();
  const shared = keys ? createKeyring(keys.privateKey) : null;
  const name = cleanName(me.name);

  const S = {
    status: 'connecting', // connecting | waiting | joined | rejected | not-found | closed
    reason: '',
    hold: null, // {reason, seats, fresh}: the host can't seat us yet, or asks who we are
    room: null,
    priv: null,
    clock: null,
    hostKey: null,
    boot: null,
    seq: -1,
    online: new Set(),
    hostSeen: false,
    hostOnline: false,
    paused: false,
    tvCount: 0,
    net: 'connecting',
    dbMissing: false,
  };

  // ---------------------------------------------------------------- saved copy

  // The room row lets a refreshed phone show the table (and its own hand)
  // straight away, even while the host is away.
  try {
    const row = await net.db?.getRoom(code);
    if (row) {
      if (row.status === 'closed') S.status = 'closed';
      S.hostKey = row.host_key;
      if (row.public_state) {
        S.room = row.public_state;
        S.seq = row.seq ?? -1;
      }
      const box = row.private?.[me.dev];
      if (box && keys && S.hostKey) {
        try { S.priv = await open(await shared(S.hostKey), box); } catch {}
      }
    }
    S.dbMissing = !!net.db?.missing;
    S.rowFound = !!row;
  } catch (e) {
    console.warn('could not read the room', e);
  }

  // ---------------------------------------------------------------- live

  const bus = net.openBus({ code, meta: { pk: `${role}:${me.dev}`, role, dev: me.dev, name } });

  const seated = () => !!S.room?.players?.some((p) => p.dev === me.dev);

  let helloTimer = null;
  let claim = null; // {claim: pid} or {fresh: true}, once the player answered
  function hello() {
    timers.clearTimeout(helloTimer);
    if (role !== 'player' || S.status === 'rejected' || S.status === 'closed') return;
    bus.send({ t: 'hello', dev: me.dev, name, cat: me.cat || 0, key: keys.publicJwk, ...claim });
    // Repeat until the host has us (it may be reloading, or busy).
    helloTimer = timers.setTimeout(() => !seated() && hello(), HELLO_RETRY_MS);
  }

  let notFoundTimer = null;
  bus.on('status', (s) => {
    S.net = s;
    if (s === 'connected') {
      hello();
      bus.send({ t: 'sync' });
      if (!S.rowFound && !S.room && !S.dbMissing) {
        // No saved room and no host answering: wrong code.
        timers.clearTimeout(notFoundTimer);
        notFoundTimer = timers.setTimeout(() => {
          if (!S.room && !S.hostSeen && S.status === 'connecting') {
            S.status = 'not-found';
            emit();
          }
        }, 7000);
      }
    }
    emit();
  });

  let goneTimer = null;
  bus.on('presence', (list) => {
    S.online = new Set(list.filter((m) => m.role !== 'tv').map((m) => m.dev));
    S.tvCount = list.filter((m) => m.role === 'tv').length;
    const host = list.some((m) => m.role === 'host' && (!S.room || m.dev === S.room.hostDev));
    if (host) {
      S.hostSeen = true;
      S.hostOnline = true;
      S.paused = false;
      timers.clearTimeout(goneTimer);
      goneTimer = null;
    } else if (S.hostOnline && !goneTimer) {
      // Don't flash "paused" for a blip; give the host a few seconds.
      goneTimer = timers.setTimeout(() => {
        goneTimer = null;
        S.hostOnline = false;
        S.paused = true;
        emit();
        checkRoom();
      }, HOST_GONE_AFTER_MS);
    } else if (!S.hostOnline) {
      S.paused = !!S.room;
    }
    emit();
  });

  bus.on('message', async (m) => {
    if (!m || typeof m !== 'object') return;
    if (m.to && m.to !== me.dev) return;
    if (m.t === 'state') return onState(m);
    if (m.t === 'hold') {
      if (seated()) return;
      const seats = (Array.isArray(m.seats) ? m.seats : []).slice(0, 20);
      // The seat we asked for went to someone else: ask again.
      if (claim?.claim && !seats.some((p) => p.id === claim.claim)) claim = null;
      S.hold = { reason: String(m.reason || ''), seats, fresh: !!m.fresh };
      S.status = 'waiting';
      emit();
    } else if (m.t === 'reject') {
      S.status = 'rejected';
      S.reason = String(m.reason || 'The host turned you away.');
      emit();
    } else if (m.t === 'err') {
      pending = 0;
      ev.emit('error', String(m.message || 'Not allowed.'));
      emit();
    } else if (m.t === 'closed') {
      S.status = 'closed';
      emit();
    }
  });

  async function onState(m) {
    if (!m.room || typeof m.seq !== 'number') return;
    // A host that restarted (new boot) may legitimately go back in seq.
    if (m.boot === S.boot && m.seq < S.seq) return;
    let priv = null;
    const box = m.priv?.[me.dev];
    if (box && keys && m.hostKey) {
      try { priv = await open(await shared(m.hostKey), box); } catch { priv = null; }
    }
    if (m.boot === S.boot && m.seq < S.seq) return; // a newer one landed while decrypting
    const prev = S.room;
    S.boot = m.boot;
    S.seq = m.seq;
    S.room = m.room;
    S.hostKey = m.hostKey;
    S.priv = priv || (m.room.phase === 'lobby' ? null : S.priv);
    S.clock = m.clock ? { ...m.clock, at: Date.now() } : null;
    S.hostSeen = true;
    if (!S.hostOnline) {
      S.hostOnline = true;
      S.paused = false;
    }
    if (S.status === 'connecting' || S.status === 'not-found' || S.status === 'waiting') {
      S.status = role === 'tv' || seated() ? 'joined' : 'waiting';
    }
    if (role === 'player' && S.status === 'waiting' && seated()) S.status = 'joined';
    if (S.status === 'joined' && role === 'player' && !seated()) {
      // The host removed us (or the room was reset).
      S.status = 'waiting';
      hello();
    }
    if (seated()) { S.hold = null; claim = null; }
    pending = 0;
    emit(prev);
  }

  // ---------------------------------------------------------------- is the room still there?

  // The 'closed' broadcast is easy to miss (phone asleep, app in the
  // background, Home Screen app reopened later). While the host isn't
  // answering, look at the saved room row now and then: if it was closed or
  // cleaned up, say so instead of waiting forever.
  let checkTimer = null;
  let checking = false;
  async function checkRoom() {
    if (checking || !net.db || S.status === 'closed' || S.status === 'rejected') return;
    checking = true;
    try {
      const row = await net.db.getRoom(code);
      if (net.db.missing) return;
      if (row?.status === 'closed' || (!row && (S.rowFound || S.room))) {
        S.status = 'closed';
        emit();
      }
    } catch {
      // offline: try again next time
    } finally {
      checking = false;
    }
  }
  function scheduleCheck() {
    timers.clearTimeout(checkTimer);
    if (S.status === 'closed' || S.status === 'rejected') return;
    checkTimer = timers.setTimeout(async () => {
      if (!S.hostOnline) await checkRoom();
      scheduleCheck();
    }, ROOM_CHECK_MS);
  }
  scheduleCheck();

  // ---------------------------------------------------------------- view

  let pending = 0; // a move is on its way
  function view() {
    const room = S.room;
    const youSeat = room?.players?.find((p) => p.dev === me.dev) || null;
    const mine = room?.game && youSeat && S.priv ? { ...room.game, ...S.priv } : room?.game && youSeat ? { ...room.game, you: youSeat.id } : null;
    return {
      role,
      isHost: false,
      code,
      status: S.status,
      reason: S.reason,
      hold: S.hold,
      net: S.net,
      room,
      you: youSeat?.id ?? null,
      mine,
      clock: S.clock,
      online: S.online,
      hostOnline: S.hostOnline,
      paused: !!room && room.phase !== 'lobby' && S.paused,
      hostAway: !!room && S.paused,
      tvCount: S.tvCount,
      dbMissing: S.dbMissing,
      sending: !!pending && Date.now() - pending < 3000,
    };
  }

  let emitTimer = null;
  function emit() {
    if (emitTimer) return;
    emitTimer = timers.setTimeout(() => {
      emitTimer = null;
      ev.emit('update', view());
    }, 0);
  }

  let lastNonce = 0;
  const nextNonce = () => (lastNonce = Math.max(lastNonce + 1, Date.now() * 1000));

  const api = {
    code,
    on: ev.on,
    view,
    /** Send a move. Returns false if it can't be sent right now. */
    async act(action) {
      if (role !== 'player' || !S.hostKey || !seated()) return false;
      const box = await seal(await shared(S.hostKey), { n: nextNonce(), a: action });
      if (!bus.send({ t: 'act', dev: me.dev, box })) return false;
      pending = Date.now();
      emit();
      return true;
    },
    async leave() {
      if (role === 'player' && S.hostKey && seated()) {
        const box = await seal(await shared(S.hostKey), { n: nextNonce(), leave: true });
        bus.send({ t: 'leave', dev: me.dev, box });
        await new Promise((r) => timers.setTimeout(r, 250));
      }
      api.close();
    },
    /** "That's me": take over a seat whose phone is gone; no pid = join as someone new. */
    claimSeat(pid) {
      claim = pid ? { claim: pid } : { fresh: true };
      hello();
    },
    resync() {
      bus.send({ t: 'sync' });
      if (!seated()) hello();
      if (!S.hostOnline) checkRoom();
    },
    /** Tell the host about a new cat (me.cat has already changed). */
    setCat() {
      if (role === 'player' && S.status !== 'rejected' && S.status !== 'closed') bus.send({ t: 'hello', dev: me.dev, name, cat: me.cat || 0, key: keys.publicJwk });
    },
    close() {
      timers.clearTimeout(helloTimer);
      timers.clearTimeout(goneTimer);
      timers.clearTimeout(notFoundTimer);
      timers.clearTimeout(checkTimer);
      bus.close();
    },
  };
  emit();
  return api;
}
