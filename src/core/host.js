// The host: the room creator's device. It owns the authoritative room and game
// state, runs every move through the game's pure rules, runs the clock and the
// bots, and broadcasts a new state after every change. Other phones and TVs
// only render what it sends and send actions back.
//
// DOM-free: everything environmental (network, storage, timers, randomness) is
// injected, so whole games run in Node tests.

import { addGame, movePerson, newNight, nightView } from './night.js';
import { createKeyring, seal, open, isPublicJwk, keyId } from './seal.js';
import { cleanName, cleanCat, randomCat } from './ids.js';
import { OFFLINE_GRACE_MS, SAVE_EVERY_MS } from './config.js';
import { emitter } from './net/emitter.js';

export const ROOM_VERSION = 1;

/**
 * @param {object} o
 * @param {string} o.code        room code
 * @param {string} o.token       host token (proves we own the room row)
 * @param {object} o.registry    {get(id) -> plugin}
 * @param {object} o.net         {openBus, db}
 * @param {object} o.store       createStore()
 * @param {{dev:string,name:string}} o.me
 * @param {{publicJwk:object, privateKey:CryptoKey}} o.keys
 * @param {string} [o.gameId]    game for a brand-new room
 * @param {object} [o.timers]    {setTimeout, clearTimeout, setInterval, clearInterval}
 * @param {() => number} [o.rng]
 */
export async function createHost({ code, token, registry, net, store, me, keys, gameId, timers = globalThis, rng = Math.random }) {
  const ev = emitter();
  const shared = createKeyring(keys.privateKey);
  const selfKey = await shared(keys.publicJwk);
  const STORE_KEY = `host:${code}`;
  const bootId = Math.random().toString(36).slice(2, 10);

  // ---------------------------------------------------------------- restore

  let R = store.get(STORE_KEY)?.room || null;
  if (!R && net.db) {
    try {
      const row = await net.db.getRoom(code);
      if (row?.sealed) R = await open(selfKey, row.sealed);
    } catch {
      // no saved copy we can read; start fresh
    }
  }
  if (!R || R.v !== ROOM_VERSION) R = newRoom();
  R.hostDev = me.dev;
  R.hostName = cleanName(me.name);
  // Cats are unique in a room: a cat someone else has is refused.
  const catTaken = (cat, except) => R.players.some((p) => p !== except && p.cat === cat);
  const freeCat = (want, seat) => (want && !catTaken(want, seat) ? want : randomCat(R.players.filter((p) => p !== seat).map((p) => p.cat).filter(Boolean), rng));
  const hostSeat = R.players.find((p) => p.dev === me.dev);
  if (hostSeat) {
    hostSeat.name = R.hostName;
    const want = cleanCat(me.cat);
    if (want && !catTaken(want, hostSeat)) hostSeat.cat = want;
  } else {
    const seat = { id: `p${++R.nextPid}`, name: R.hostName, dev: me.dev, bot: null };
    R.players.unshift(seat);
    seat.cat = freeCat(cleanCat(me.cat), seat);
  }
  R.keys[me.dev] = keys.publicJwk;
  if (!R.settings[R.gameId]) R.settings[R.gameId] = defaultSettings(plugin());
  // Some games have something to load first (the word games' dictionary). A game
  // that's already running can't carry on without it; otherwise get a head start.
  const warmUp = () => Promise.resolve(plugin().prepare?.()).catch((e) => console.warn('could not prepare the game', e));
  if (R.phase === 'playing') await warmUp();
  else if (R.chosen) warmUp();

  function newRoom() {
    const g = registry.get(gameId) ? gameId : registry.list()[0].id;
    return {
      v: ROOM_VERSION,
      code,
      gameId: g,
      chosen: registry.get(gameId) ? g : null, // null: the room is open, no game picked yet
      phase: 'lobby', // lobby | playing | over
      hostDev: me.dev,
      hostName: cleanName(me.name),
      players: [], // {id, name, dev|null, bot: null|'normal', cat: 1..24, standIn?: true}
      nextPid: 0,
      settings: {}, // gameId -> {key: value}
      keys: {}, // dev -> public JWK
      nonces: {}, // dev -> last action nonce
      gs: null, // the game's own state
      seq: 0,
      closed: false,
    };
  }

  function plugin() {
    return registry.get(R.gameId);
  }
  function settings() {
    return { ...defaultSettings(plugin()), ...(R.settings[R.gameId] || {}) };
  }

  // ---------------------------------------------------------------- network

  const bus = net.openBus({ code, meta: { pk: `host:${me.dev}`, role: 'host', dev: me.dev, name: R.hostName } });
  let online = new Set(); // devices present on the channel
  let sawPresence = false; // until then nobody can be called away
  const heldTold = new Set(); // devices the host was told are waiting to get in
  let tvCount = 0;
  let netStatus = 'connecting';

  bus.on('status', (s) => {
    netStatus = s;
    if (s === 'connected') broadcastSoon(0);
    emitChange();
  });
  bus.on('presence', (list) => {
    online = new Set(list.filter((m) => m.role === 'player' || m.role === 'host').map((m) => m.dev));
    sawPresence = true;
    tvCount = list.filter((m) => m.role === 'tv').length;
    emitChange();
    tick();
  });
  bus.on('message', (m) => {
    if (!m || typeof m !== 'object' || R.closed) return;
    if (m.t === 'hello') onHello(m);
    else if (m.t === 'act') onAct(m);
    else if (m.t === 'sync') broadcastSoon(120);
    else if (m.t === 'leave') onLeave(m);
  });

  /** Some games have no bots at all: nobody can add one, and none stands in. */
  const noBots = (P = plugin()) => P.players.bots === false;
  const seatOf = (dev) => R.players.find((p) => p.dev && p.dev === dev);
  const playerById = (pid) => R.players.find((p) => p.id === pid);
  const isBotPid = (pid) => {
    const p = playerById(pid);
    return !!(p && (p.bot || p.standIn));
  };
  const isOnlinePid = (pid) => {
    const p = playerById(pid);
    if (!p) return false;
    if (p.bot || (p.standIn && !noBots())) return true;
    return p.dev === me.dev || online.has(p.dev);
  };

  function reject(dev, reason) {
    bus.send({ t: 'reject', to: dev, reason });
  }

  // -- coming back. A phone that reopens the room is the same device and just
  // gets its seat. But a phone can lose its identity (cleared browser, private
  // tab, Safari vs. the Home Screen app, a borrowed phone): it may take over a
  // seat whose own phone is gone, by name or by picking itself from a list.

  const sameName = (a, b) => cleanName(a).toLowerCase() === cleanName(b).toLowerCase();
  const awaySeats = () => (sawPresence ? R.players.filter((p) => p.dev && !p.bot && p.dev !== me.dev && !online.has(p.dev)) : []);

  function takeSeat(seat, dev, m) {
    const old = seat.dev;
    delete R.keys[old];
    delete R.nonces[old];
    seat.dev = dev;
    R.keys[dev] = m.key;
    R.night = movePerson(R.night, old, dev);
    welcomeBack(seat);
    ev.emit('back', seat.name);
    commit();
  }
  function welcomeBack(seat) {
    delete seat.standIn;
    if (R.gs && plugin().back) R.gs = plugin().back(R.gs, seat.id);
  }
  function addSeat(dev, name, m) {
    R.keys[dev] = m.key;
    const seat = { id: `p${++R.nextPid}`, name, dev, bot: null };
    seat.cat = freeCat(cleanCat(m.cat), seat);
    R.players.push(seat);
    // Their seat is long gone, but tonight's points are still under their name.
    const was = Object.entries(R.night?.people || {}).find(([d, p]) => d !== dev && sameName(p.name, name) && !R.players.some((x) => x.dev === d));
    if (was) R.night = movePerson(R.night, was[0], dev);
    return seat;
  }
  /** Not in yet, but not turned away either: the phone keeps asking. */
  function hold(dev, name, reason, { seats = [], fresh = false } = {}) {
    bus.send({ t: 'hold', to: dev, reason, fresh, seats: seats.map((p) => ({ id: p.id, name: p.name, cat: cleanCat(p.cat) })) });
    if (!seats.length && !heldTold.has(dev)) {
      heldTold.add(dev);
      ev.emit('held', name);
    }
  }

  function onHello(m) {
    const dev = typeof m.dev === 'string' ? m.dev.slice(0, 40) : '';
    if (!dev || dev === me.dev || !isPublicJwk(m.key)) return;
    const name = cleanName(m.name);
    const seat = seatOf(dev);
    if (seat) {
      if (R.keys[dev] && keyId(R.keys[dev]) !== keyId(m.key)) return reject(dev, 'Another device already holds this seat.');
      R.keys[dev] = m.key;
      let changed = false;
      if (seat.name !== name) {
        seat.name = name;
        if (R.gs && plugin().rename) R.gs = plugin().rename(R.gs, seat.id, name);
        changed = true;
      }
      const cat = cleanCat(m.cat);
      if (cat && seat.cat !== cat && !catTaken(cat, seat)) {
        seat.cat = cat;
        changed = true;
      }
      if (seat.standIn) {
        welcomeBack(seat); // hand the seat back from the bot
        changed = true;
      }
      return changed ? commit() : broadcastSoon(0);
    }
    const away = awaySeats();
    const back = away.find((p) => p.id === m.claim) || (m.fresh ? null : away.find((p) => sameName(p.name, name)));
    if (back) return takeSeat(back, dev, m);
    if (R.phase !== 'lobby') {
      const P = plugin();
      const room = !!P.join && !!R.gs && R.players.length < P.players.max;
      if (away.length && !(room && m.fresh)) return hold(dev, name, 'Were you already playing? Tap your name to get your seat back.', { seats: away, fresh: room });
      if (!room) {
        const mine = R.players.some((p) => sameName(p.name, name));
        return hold(dev, name, mine
          ? `${name} still looks connected on another phone or tab. Close it there, and you’ll get the seat back here in a minute.`
          : 'This game has already started. Stay on this page and you’ll be let in as soon as it’s back at the lobby.');
      }
      const seat = addSeat(dev, name, m); // some games take people at any point
      R.gs = P.join(R.gs, { id: seat.id, name });
      ev.emit('joined', name);
      return commit();
    }
    // Until a game is picked, the room takes as many as the biggest game does.
    const cap = R.chosen === null ? Math.max(...registry.list().map((g) => g.players.max)) : plugin().players.max;
    if (R.players.length >= cap && away.length) return hold(dev, name, 'The room is full. If you were in it, tap your name to get your seat back.', { seats: away });
    if (R.players.length >= cap) return reject(dev, R.chosen === null ? `The room is full (${cap} players).` : `The room is full (${cap} players for ${plugin().name}).`);
    addSeat(dev, name, m);
    ev.emit('joined', name);
    commit();
  }

  async function verify(m) {
    const dev = typeof m.dev === 'string' ? m.dev : '';
    const seat = seatOf(dev);
    if (!seat || !R.keys[dev]) return drop('unknown device', dev);
    let body;
    try {
      body = await open(await shared(R.keys[dev]), m.box);
    } catch {
      return drop('not sealed by this seat', dev); // someone else, or a stale key
    }
    if (typeof body?.n !== 'number' || body.n <= (R.nonces[dev] || 0)) return drop('replayed', dev, body?.n, R.nonces[dev]);
    R.nonces[dev] = body.n;
    return { seat, body };
  }
  function drop(why, ...info) {
    console.debug('[host] ignored a message:', why, ...info);
    return null;
  }

  async function onAct(m) {
    const v = await verify(m);
    if (!v) return;
    const err = applyAction(v.seat.id, v.body.a);
    if (err) {
      bus.send({ t: 'err', to: v.seat.dev, message: err });
      broadcastSoon(0);
    }
  }

  async function onLeave(m) {
    const v = await verify(m);
    if (!v || !v.body.leave) return;
    if (R.phase === 'lobby') {
      R.players = R.players.filter((p) => p !== v.seat);
      delete R.keys[v.seat.dev];
      commit();
    } else {
      // Mid-game the seat stays; a bot plays it until they come back.
      // Without bots, the game carries on without them.
      const P = plugin();
      if (noBots(P) && R.phase === 'playing' && R.gs && P.leave) {
        R.gs = P.leave(R.gs, v.seat.id);
        if (P.isOver(R.gs)) R.phase = 'over';
      }
      v.seat.standIn = true;
      commit();
    }
  }

  // ---------------------------------------------------------------- game flow

  /** Returns an error string, or null when the action was applied. */
  function applyAction(pid, raw) {
    if (R.phase !== 'playing' || !R.gs) return 'The game is not running.';
    const P = plugin();
    const a = P.sanitize(raw);
    if (!a) return 'That move was not understood.';
    const r = P.act(R.gs, pid, a);
    if (!r.ok) return r.error || 'Not allowed.';
    R.gs = r.state;
    if (P.isOver(R.gs)) R.phase = 'over';
    commit();
    return null;
  }

  const takenCats = () => R.players.map((p) => p.cat).filter(Boolean);

  function pushBot(P) {
    const used = new Set(R.players.map((p) => p.name));
    const name = (P.botNames || []).find((n) => !used.has(n)) || `Bot ${R.players.length + 1}`;
    R.players.push({ id: `p${++R.nextPid}`, name, dev: null, bot: 'normal', cat: randomCat(takenCats(), rng) });
  }

  function start() {
    const P = plugin();
    if (R.chosen === null) return 'Pick a game first.';
    // No bots here, and nobody to play for the people who left.
    if (noBots(P)) R.players = R.players.filter((p) => !p.bot && !p.standIn);
    // Games with fixed seats (Mahjong) fill the empty ones with bots.
    if (P.players.fillWithBots && R.phase === 'lobby') while (R.players.length < P.players.min) pushBot(P);
    if (R.players.length < P.players.min) return `${P.name} needs at least ${P.players.min} players.`;
    if (R.players.length > P.players.max) return `${P.name} takes at most ${P.players.max} players.`;
    const r = P.start({ players: R.players.map(({ id, name, bot }) => ({ id, name, bot })), settings: settings(), prev: R.gs, rng });
    if (!r.ok) return r.error;
    R.gs = r.state;
    R.phase = P.isOver(R.gs) ? 'over' : 'playing';
    commit();
    return null;
  }

  // ---------------------------------------------------------------- commit

  let deadline = 0;
  let deadlineTotal = 0;
  let deadlineSeq = -1;
  let deadlineKey = null;

  /** Tonight's points, once per finished game. */
  function countGame() {
    if (R.phase !== 'over') return void (R.counted = false);
    if (R.counted || !R.gs) return;
    R.counted = true;
    const P = plugin();
    R.night = addGame(R.night || newNight(), { gameId: P.id, places: P.places?.(P.publicView(R.gs)), seats: R.players });
  }

  function commit() {
    R.seq++;
    countGame();
    updateDeadline();
    saveLocal();
    saveRemoteSoon();
    broadcastSoon(0);
    emitChange();
    scheduleBots();
  }

  function saveLocal() {
    store.set(STORE_KEY, { room: R, token });
  }

  // -- broadcast (coalesced: many quick changes become one message)
  let bTimer = null;
  let lastPriv = {};
  function broadcastSoon(ms) {
    if (bTimer) return;
    bTimer = timers.setTimeout(() => {
      bTimer = null;
      broadcast().catch((e) => console.error('broadcast failed', e));
    }, ms);
  }

  async function broadcast() {
    const seq = R.seq;
    const P = plugin();
    const priv = {};
    if (R.gs && R.phase !== 'lobby') {
      await Promise.all(R.players.filter((p) => p.dev && p.dev !== me.dev && R.keys[p.dev]).map(async (p) => {
        priv[p.dev] = await seal(await shared(R.keys[p.dev]), P.privateView(R.gs, p.id));
      }));
    }
    if (seq !== R.seq) return broadcastSoon(0); // something changed while sealing
    lastPriv = priv;
    bus.send({ t: 'state', boot: bootId, seq, room: roomView(), priv, hostKey: keys.publicJwk, clock: clockInfo() });
  }

  function clockInfo() {
    return deadline ? { left: Math.max(0, deadline - Date.now()), total: deadlineTotal } : null;
  }

  /** What everyone in the room may see. */
  function roomView() {
    const P = plugin();
    return {
      code,
      gameId: R.gameId,
      chosen: R.chosen === undefined ? R.gameId : R.chosen, // rooms saved before this field had a game
      phase: R.phase,
      hostDev: R.hostDev,
      hostName: R.hostName,
      players: R.players.map((p) => ({ id: p.id, name: p.name, dev: p.dev, bot: p.bot, cat: cleanCat(p.cat), standIn: !!p.standIn })),
      settings: settings(),
      game: R.gs ? P.publicView(R.gs) : null,
      night: nightView(R.night, R.players), // standings over all the games played in this room
      seq: R.seq,
    };
  }

  // -- persistence in Supabase (throttled)
  let sTimer = null;
  let lastSave = 0;
  let saving = false;
  let dbError = null;
  function saveRemoteSoon() {
    if (!net.db || sTimer) return;
    const wait = Math.max(0, SAVE_EVERY_MS - (Date.now() - lastSave));
    sTimer = timers.setTimeout(saveRemote, wait);
  }
  async function saveRemote() {
    sTimer = null;
    if (saving) return saveRemoteSoon();
    saving = true;
    lastSave = Date.now();
    try {
      const ok = await net.db.saveRoom({
        code, token, status: R.closed ? 'closed' : R.phase, game: R.gameId, host_name: R.hostName, host_key: keys.publicJwk,
        public_state: roomView(), sealed: await seal(selfKey, R), private: lastPriv, seq: R.seq,
      });
      dbError = ok || net.db.missing ? null : 'The room could not be saved online.';
    } catch (e) {
      dbError = 'The room could not be saved online.';
      console.warn('save_room failed', e);
    } finally {
      saving = false;
      emitChange();
    }
  }

  // ---------------------------------------------------------------- clock

  function stepSeconds() {
    const P = plugin();
    const p = P.pending(R.gs);
    if (!p) return 0;
    return P.stepSeconds ? P.stepSeconds(R.gs, p, settings()) : Number(settings().timer) || 0;
  }

  function updateDeadline() {
    if (R.seq === deadlineSeq) return;
    deadlineSeq = R.seq;
    const P = plugin();
    const p = R.phase === 'playing' && R.gs ? P.pending(R.gs) : null;
    if (!p || !p.actors.length) { deadline = 0; deadlineTotal = 0; deadlineKey = null; return; }
    // A game can keep one clock across several moves (Mahjong's claim window:
    // each "pass" must not restart it) by naming the wait with clockKey.
    const key = P.clockKey ? P.clockKey(R.gs, p) : null;
    if (key != null && key === deadlineKey && deadline) return;
    deadlineKey = key;
    const t = stepSeconds();
    if (t) {
      deadlineTotal = t * 1000;
      deadline = Date.now() + deadlineTotal;
    } else if (p.actors.every((a) => !isOnlinePid(a))) {
      // No timer, but everyone we're waiting on is offline: don't stall forever.
      deadlineTotal = OFFLINE_GRACE_MS;
      deadline = Date.now() + OFFLINE_GRACE_MS;
    } else {
      deadline = 0;
      deadlineTotal = 0;
    }
  }

  function tick() {
    if (R.phase !== 'playing' || !R.gs) return;
    const p = plugin().pending(R.gs);
    // Someone we're waiting on dropped offline (or came back) with the timer off.
    if (p && !stepSeconds()) {
      const allOff = p.actors.length && p.actors.every((a) => !isOnlinePid(a));
      if (allOff !== (deadlineTotal === OFFLINE_GRACE_MS)) {
        deadlineSeq = -1;
        deadlineKey = null;
        updateDeadline();
        broadcastSoon(0);
        emitChange();
      }
    }
    if (deadline && Date.now() >= deadline) {
      deadline = 0;
      R.gs = plugin().timeout(R.gs);
      if (plugin().isOver(R.gs)) R.phase = 'over';
      commit();
    }
  }
  const ticker = timers.setInterval(tick, 250);
  ticker?.unref?.();

  // ---------------------------------------------------------------- bots

  let botTimer = null;
  let botSeq = -1;
  let botKey = null; // the turn a bot is thinking about, in games that name it (botKey)
  function scheduleBots() {
    if (R.phase !== 'playing' || !R.gs) return;
    const P = plugin();
    const p = P.pending(R.gs);
    const bot = p?.actors.find(isBotPid);
    if (!bot || !P.bot || botSeq === R.seq) return;
    // When everyone plays at once, other people's moves mustn't keep starting
    // the bots over: while the key stays the same, the one thinking carries on.
    const key = P.botKey ? P.botKey(R.gs) : null;
    if (key != null && key === botKey) return;
    botKey = key;
    botSeq = R.seq;
    timers.clearTimeout(botTimer);
    const delay = (P.botDelay ? P.botDelay(R.gs, p) : 2000) * speed + rng() * 900 * speed;
    botTimer = timers.setTimeout(() => {
      if (key != null) {
        botKey = null;
        if (plugin() !== P || R.phase !== 'playing' || P.botKey(R.gs) !== key || !isBotPid(bot)) return scheduleBots();
      } else if (R.seq !== botSeq || R.phase !== 'playing') return;
      const seq = R.seq;
      const apply = (a) => {
        // An async bot (Tessera thinks in a Web Worker) may answer after the game moved on.
        if (!a || R.seq !== seq || R.phase !== 'playing' || plugin() !== P) return;
        const r = P.act(R.gs, bot, a);
        if (r.ok) {
          R.gs = r.state;
          if (P.isOver(R.gs)) R.phase = 'over';
        }
        commit();
      };
      const out = P.bot(R.gs, bot);
      if (out && typeof out.then === 'function') out.then(apply, () => {});
      else apply(out);
    }, delay);
  }
  let speed = 1; // tests run bots faster

  // ---------------------------------------------------------------- view for the host's own screen

  let changeTimer = null;
  let shut = false; // close() was called: this screen has moved on
  function emitChange() {
    if (changeTimer || shut) return;
    changeTimer = timers.setTimeout(() => {
      changeTimer = null;
      ev.emit('update', view());
    }, 0);
  }

  function view() {
    const room = roomView();
    const P = plugin();
    const meSeat = seatOf(me.dev);
    const mine = R.gs && meSeat ? { ...room.game, ...P.privateView(R.gs, meSeat.id) } : null;
    return {
      role: 'host',
      isHost: true,
      code,
      status: R.closed ? 'closed' : 'joined',
      net: netStatus,
      room,
      you: meSeat?.id ?? null,
      mine,
      clock: clockInfo() ? { ...clockInfo(), at: Date.now() } : null,
      online: new Set([...online, me.dev]),
      hostOnline: true,
      paused: false,
      tvCount,
      dbMissing: !!net.db?.missing,
      dbError,
    };
  }

  // ---------------------------------------------------------------- public API

  let nonce = 0;
  const api = {
    code,
    on: ev.on,
    view,
    get room() { return R; },
    /** The host's own move. Returns an error string or null. */
    act(action) {
      const seat = seatOf(me.dev);
      if (!seat) return 'You are not seated.';
      nonce++;
      return applyAction(seat.id, action);
    },
    setGame(id) {
      if (R.phase !== 'lobby' || !registry.get(id)) return;
      R.chosen = id;
      if (R.gameId === id) return commit();
      R.gameId = id;
      R.gs = null; // each game keeps its own scores; tonight's points carry on
      if (noBots()) R.players = R.players.filter((p) => !p.bot);
      R.settings[id] ||= defaultSettings(plugin());
      warmUp();
      commit();
    },
    /** Back from a game's page to the room's game list (lobby only). */
    unchooseGame() {
      if (R.phase !== 'lobby' || R.chosen === null) return;
      R.chosen = null;
      commit();
    },
    setOption(key, value) {
      const P = plugin();
      const opt = P.options.find((o) => o.key === key);
      if (!opt || !opt.choices.some(([v]) => v === value)) return;
      if (R.phase !== 'lobby' && !opt.live) return;
      R.settings[R.gameId] = { ...settings(), [key]: value };
      if (R.gs && P.setLive && opt.live) R.gs = P.setLive(R.gs, key, value);
      deadlineSeq = -1;
      deadlineKey = null;
      commit();
    },
    addBot() {
      const P = plugin();
      if (R.phase !== 'lobby' || noBots(P) || R.players.length >= P.players.max) return;
      pushBot(P);
      commit();
    },
    removePlayer(pid) {
      if (R.phase !== 'lobby') return;
      const p = playerById(pid);
      if (!p || p.dev === me.dev) return;
      if (p.dev) {
        reject(p.dev, 'The host removed you from the room.');
        delete R.keys[p.dev];
      }
      R.players = R.players.filter((x) => x !== p);
      commit();
    },
    /** Mid-game: let a bot play a seat whose phone is gone (or hand it back). */
    setStandIn(pid, on) {
      const p = playerById(pid);
      if (!p || p.bot || p.dev === me.dev || noBots()) return;
      if (on) p.standIn = true;
      else delete p.standIn;
      commit();
    },
    start,
    dealAgain() {
      if (R.phase !== 'over') return 'The game is still running.';
      return start();
    },
    /** Games played over several rounds (a Scopa match) pause between them
     *  until the host moves on: the plugin's `interlude`. */
    nextRound() {
      const P = plugin();
      if (R.phase !== 'playing' || !R.gs || !P.interlude?.is(P.publicView(R.gs))) return 'Not between rounds.';
      const r = P.interlude.next(R.gs, rng);
      if (!r.ok) return r.error || 'Not allowed.';
      R.gs = r.state;
      if (P.isOver(R.gs)) R.phase = 'over';
      commit();
      return null;
    },
    toLobby() {
      R.phase = 'lobby';
      heldTold.clear();
      // Drop seats of people who left mid-game.
      R.players = R.players.filter((p) => !p.standIn);
      commit();
    },
    async endRoom() {
      R.closed = true;
      R.phase = 'lobby';
      bus.send({ t: 'closed' });
      timers.clearTimeout(sTimer);
      sTimer = null;
      await saveRemote();
      store.del(STORE_KEY);
      api.close();
    },
    /** Push the current state out again (after the app comes back to the foreground). */
    resync() {
      deadlineSeq = -1;
      deadlineKey = null;
      updateDeadline();
      broadcastSoon(0);
      emitChange();
    },
    /** The host picked a different cat for themselves. */
    setCat(c) {
      const cat = cleanCat(c);
      const seat = seatOf(me.dev);
      if (!cat || !seat || seat.cat === cat || catTaken(cat, seat)) return;
      seat.cat = cat;
      commit();
    },
    setBotSpeed(f) { speed = f; },
    close() {
      shut = true;
      timers.clearTimeout(changeTimer);
      changeTimer = null;
      timers.clearInterval(ticker);
      timers.clearTimeout(botTimer);
      timers.clearTimeout(bTimer);
      bus.close();
    },
  };

  // A restored game: the clock restarts for whoever is up.
  deadlineSeq = -1;
  deadlineKey = null;
  updateDeadline();
  saveLocal();
  saveRemoteSoon();
  broadcastSoon(0);
  emitChange();
  scheduleBots();
  return api;
}

export function defaultSettings(P) {
  return Object.fromEntries((P?.options || []).map((o) => [o.key, o.default]));
}
