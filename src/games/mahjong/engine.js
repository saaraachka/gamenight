// Mahjong (Hong Kong style) game state machine. Pure: every function takes a
// state and returns a new one (or {ok, state, error}); nothing here touches
// the DOM or network.
//
// A hand goes: deal → (draw → discard → others may claim)* → someone wins or
// the wall runs out. The table always has four seats; empty ones are bots.
//
// Stages while playing
//   discard  the player whose turn it is has 14 tiles (counting sets) and must
//            discard one. Right after drawing they may instead declare a
//            self-drawn win or a kong.
//   claim    a tile was just discarded. Anyone who can use it is asked: win,
//            pung, kong, or (the next player only) chow. Highest claim wins:
//            win > pung/kong > chow; between two wins, the player next in turn.
//
// Rules as implemented are listed in README.md.

import { makeWall, shuffle, isBonus, isSuited, numOf, suitOf, sortTiles, without, countOf, tileName, toCounts, kindIndex } from './tiles.js';
import { scoreHand, basePoints, rankDiscards } from './hand.js';

export const SEATS = 4;
export const TIMER_OPTIONS = [0, 15, 30, 60]; // seconds per discard; 0 = off
export const MIN_FAAN_OPTIONS = [0, 1, 3];
export const CLAIM_SECONDS = 12; // how long everyone gets to call a discard

export function timerLabel(t) {
  return t ? (t >= 60 ? `${t / 60} min` : `${t}s`) : 'Off';
}

const clone = (s) => JSON.parse(JSON.stringify(s));
const fail = (state, error) => ({ ok: false, state, error });
const PRIORITY = { win: 3, kong: 2, pung: 2, chow: 1 };

// ------------------------------------------------------------------ lobby

export function createGame() {
  return {
    phase: 'lobby', // lobby | playing | over
    players: [], // {id, name, bot}
    settings: { timer: 0, minFaan: 0 },
    points: {}, // pid -> running score (higher is better)
    wins: {}, // pid -> hands won
    gameNumber: 0, // hands dealt
    dealer: 0, // index into the seat order
    round: 1, // prevailing wind: 1 East, 2 South, 3 West, 4 North
    seq: 0,
    lastEvent: null,
  };
}

export function addPlayer(state, { id, name, bot = null }) {
  const s = clone(state);
  if (s.players.some((p) => p.id === id)) return s;
  s.players.push({ id, name: cleanName(name), bot });
  s.points[id] ??= 0;
  s.wins[id] ??= 0;
  return s;
}

export function renamePlayer(state, id, name) {
  const s = clone(state);
  const p = s.players.find((x) => x.id === id);
  if (p) p.name = cleanName(name);
  return s;
}

export function removePlayer(state, id) {
  if (state.phase === 'playing') return state;
  const s = clone(state);
  s.players = s.players.filter((p) => p.id !== id);
  delete s.points[id];
  delete s.wins[id];
  return s;
}

export function setSetting(state, key, value) {
  const s = clone(state);
  const v = Number(value);
  if (key === 'timer' && TIMER_OPTIONS.includes(v)) s.settings.timer = v;
  else if (key === 'minFaan' && MIN_FAAN_OPTIONS.includes(v)) s.settings.minFaan = v;
  else return state;
  s.seq++;
  return s;
}

export function resetScores(state) {
  const s = clone(state);
  for (const p of s.players) { s.points[p.id] = 0; s.wins[p.id] = 0; }
  s.dealer = 0;
  s.round = 1;
  s.seq++;
  return s;
}

function cleanName(n) {
  return String(n || 'Player').replace(/\s+/g, ' ').trim().slice(0, 16) || 'Player';
}

const HAND_KEYS = ['handDealer', 'order', 'seatWind', 'wall', 'hands', 'melds', 'discards', 'flowers', 'turn', 'stage', 'drew', 'lastDraw', 'kongDraw', 'claim', 'lastDiscard', 'winner', 'result'];

export function resetToLobby(state) {
  const s = clone(state);
  s.phase = 'lobby';
  for (const k of HAND_KEYS) delete s[k];
  s.lastEvent = { seq: ++s.seq, type: 'lobby' };
  return s;
}

// ------------------------------------------------------------------ deal

export function startGame(state, rng = Math.random) {
  if (state.players.length !== SEATS) return fail(state, `Mahjong needs ${SEATS} players. Add bots to fill the empty seats.`);
  const s = clone(state);
  for (const k of HAND_KEYS) delete s[k];
  s.phase = 'playing';
  s.gameNumber++;
  s.order = s.players.map((p) => p.id);
  s.dealer = (s.dealer || 0) % SEATS;
  s.round ||= 1;
  const dealerPid = s.order[s.dealer];
  s.handDealer = dealerPid;
  s.seatWind = {};
  for (let k = 0; k < SEATS; k++) s.seatWind[s.order[(s.dealer + k) % SEATS]] = k + 1;
  s.wall = shuffle(makeWall(), rng);
  s.hands = {};
  s.melds = {};
  s.discards = {};
  s.flowers = {};
  for (const p of s.order) { s.hands[p] = []; s.melds[p] = []; s.discards[p] = []; s.flowers[p] = []; }

  // 13 each, starting with the dealer; the dealer takes a 14th and discards first.
  const seats = seatsFrom(s, dealerPid);
  for (let i = 0; i < 13; i++) for (const p of seats) s.hands[p].push(s.wall.shift());
  s.hands[dealerPid].push(s.wall.shift());
  // Bonus tiles are set aside and replaced from the back of the wall.
  let dealerLast = s.hands[dealerPid][13];
  for (const p of seats) {
    while (s.hands[p].some(isBonus)) {
      const b = s.hands[p].find(isBonus);
      s.hands[p] = without(s.hands[p], [b]);
      s.flowers[p].push(b);
      const r = s.wall.pop();
      s.hands[p].push(r);
      if (p === dealerPid && b === dealerLast) dealerLast = r;
    }
  }
  if (isBonus(dealerLast) || !s.hands[dealerPid].includes(dealerLast)) dealerLast = s.hands[dealerPid][s.hands[dealerPid].length - 1];

  s.turn = dealerPid;
  s.stage = 'discard';
  s.drew = true;
  s.lastDraw = { pid: dealerPid, tile: dealerLast };
  s.kongDraw = false;
  s.claim = null;
  s.lastDiscard = null;
  s.winner = null;
  s.result = null;
  s.seq++;
  s.lastEvent = { seq: s.seq, type: 'start', dealer: dealerPid, round: s.round };
  return { ok: true, state: s };
}

// ------------------------------------------------------------------ queries

export function nextPlayer(s, pid) {
  return s.order[(s.order.indexOf(pid) + 1) % s.order.length];
}
function seatsFrom(s, pid) {
  const i = s.order.indexOf(pid);
  return s.order.map((_, k) => s.order[(i + k) % s.order.length]);
}
const dist = (s, from, to) => (s.order.indexOf(to) - s.order.indexOf(from) + SEATS) % SEATS;
const nameIn = (s, pid) => s.players.find((p) => p.id === pid)?.name ?? 'someone';
/** The dealer of the next hand to be dealt. */
export const dealerOf = (s) => s.order?.[s.dealer % SEATS];

/** Who the game is waiting on, and for what. Drives the timer and the bots. */
export function pending(s) {
  if (s.phase !== 'playing') return null;
  if (s.stage === 'claim') {
    const actors = Object.keys(s.claim.options).filter((p) => !s.claim.responses[p]);
    return { kind: 'claim', actors };
  }
  return { kind: 'discard', actors: [s.turn] };
}

function scoreCtx(s, pid, extra) {
  return { seatWind: s.seatWind[pid], roundWind: s.round, flowers: s.flowers[pid], ...extra };
}

/** Self-drawn win check for the player whose turn it is. */
function selfWin(s, pid) {
  if (s.stage !== 'discard' || s.turn !== pid || !s.drew) return null;
  return scoreHand(s.hands[pid], s.melds[pid], scoreCtx(s, pid, {
    winTile: s.lastDraw?.tile, selfDrawn: true, lastTile: s.wall.length === 0, kongDraw: s.kongDraw,
  }));
}

function kongOptions(s, pid) {
  if (s.stage !== 'discard' || s.turn !== pid || !s.drew || !s.wall.length) return [];
  const hand = s.hands[pid];
  const out = [];
  for (const t of new Set(hand)) {
    if (countOf(hand, t) === 4) out.push({ tile: t, kind: 'concealed' });
    if (s.melds[pid].some((m) => m.type === 'pung' && m.tiles[0] === t)) out.push({ tile: t, kind: 'promoted' });
  }
  return out;
}

/** What each other player could do with a discarded tile. */
function claimOptions(s, from, tile) {
  const options = {};
  const blocked = {};
  for (const pid of s.order) {
    if (pid === from) continue;
    const hand = s.hands[pid];
    const opts = [];
    const score = scoreHand([...hand, tile], s.melds[pid], scoreCtx(s, pid, { winTile: tile, selfDrawn: false, lastTile: s.wall.length === 0 }));
    if (score && score.faan >= s.settings.minFaan) opts.push({ claim: 'win', faan: score.faan });
    else if (score) blocked[pid] = score.faan;
    const n = countOf(hand, tile);
    if (n >= 2) opts.push({ claim: 'pung' });
    if (n >= 3 && s.wall.length) opts.push({ claim: 'kong' });
    if (pid === nextPlayer(s, from) && isSuited(tile)) {
      const v = numOf(tile);
      const su = suitOf(tile);
      for (const [a, b] of [[v - 2, v - 1], [v - 1, v + 1], [v + 1, v + 2]]) {
        if (a < 1 || b > 9) continue;
        if (hand.includes(su + a) && hand.includes(su + b)) opts.push({ claim: 'chow', tiles: [su + a, su + b] });
      }
    }
    if (opts.length) options[pid] = opts;
  }
  return { options, blocked };
}

/** What the phone needs to guide this player. */
export function legalMoves(s, pid) {
  const base = { stage: s.stage, myTurn: false, canWin: false, winFaan: 0, winBlocked: null, kongs: [], claim: null, responded: false };
  if (s.phase !== 'playing') return base;
  if (s.stage === 'discard' && s.turn === pid) {
    const w = selfWin(s, pid);
    return {
      ...base,
      myTurn: true,
      canWin: !!w && w.faan >= s.settings.minFaan,
      winFaan: w?.faan ?? 0,
      winBlocked: w && w.faan < s.settings.minFaan ? w.faan : null,
      kongs: kongOptions(s, pid),
    };
  }
  if (s.stage === 'claim') {
    const opts = s.claim.options[pid] || null;
    return { ...base, claim: opts, responded: !!s.claim.responses[pid], winBlocked: s.claim.blocked?.[pid] ?? null };
  }
  return base;
}

// ------------------------------------------------------------------ actions

/**
 * Apply one player's action.
 *   {type:'discard', tile}                    on your turn
 *   {type:'win'}                              self-drawn win, right after drawing
 *   {type:'kong', tile}                       concealed or promoted kong, right after drawing
 *   {type:'claim', claim, tiles?}             call the discard: win | pung | kong | chow (tiles = the two from your hand)
 *   {type:'pass'}                             don't call the discard
 */
export function act(state, pid, action) {
  if (state.phase !== 'playing') return fail(state, 'The hand is not running.');
  if (!state.order.includes(pid)) return fail(state, "You're not in this game.");
  const type = action?.type;

  if (state.stage === 'claim') {
    if (type !== 'claim' && type !== 'pass') return fail(state, 'Waiting for players to call the discard.');
    const opts = state.claim.options[pid];
    if (!opts) return fail(state, "You can't use that tile.");
    if (state.claim.responses[pid]) return fail(state, 'You already answered.');
    const s = clone(state);
    if (type === 'pass') s.claim.responses[pid] = { claim: 'pass' };
    else {
      const o = matchOption(opts, action);
      if (!o) return fail(state, `You can't ${action.claim || 'claim'} that tile.`);
      s.claim.responses[pid] = o;
    }
    maybeResolve(s);
    return bump(s);
  }

  if (state.turn !== pid) return fail(state, `It's ${nameIn(state, state.turn)}'s turn.`);
  const s = clone(state);
  const hand = s.hands[pid];
  switch (type) {
    case 'discard': {
      const t = action.tile;
      if (!hand.includes(t)) return fail(state, "That tile isn't in your hand.");
      s.hands[pid] = without(hand, [t]);
      s.discards[pid].push({ t, taken: false });
      s.lastDiscard = { pid, tile: t };
      s.drew = false;
      s.kongDraw = false;
      s.lastDraw = null;
      s.lastEvent = { type: 'discard', pid, tile: t };
      const { options, blocked } = claimOptions(s, pid, t);
      if (Object.keys(options).length) {
        s.stage = 'claim';
        s.claim = { tile: t, from: pid, options, blocked, responses: {} };
      } else {
        advance(s, pid);
      }
      return bump(s);
    }
    case 'win': {
      const w = selfWin(s, pid);
      if (!w) return fail(state, "That isn't a complete hand yet.");
      if (w.faan < s.settings.minFaan) return fail(state, `That hand is worth ${w.faan} faan; this table needs ${s.settings.minFaan}.`);
      endWin(s, pid, { selfDrawn: true, from: null, score: w, winTile: s.lastDraw?.tile });
      return bump(s);
    }
    case 'kong': {
      const k = kongOptions(s, pid).find((o) => o.tile === action.tile);
      if (!k) return fail(state, "You can't make a kong with that tile now.");
      if (k.kind === 'concealed') {
        s.hands[pid] = without(hand, [k.tile, k.tile, k.tile, k.tile]);
        s.melds[pid].push({ type: 'kong', tiles: [k.tile, k.tile, k.tile, k.tile], concealed: true, from: null });
      } else {
        s.hands[pid] = without(hand, [k.tile]);
        const m = s.melds[pid].find((x) => x.type === 'pung' && x.tiles[0] === k.tile);
        m.type = 'kong';
        m.tiles.push(k.tile);
      }
      s.lastEvent = { type: 'kong', pid, tile: k.tile, kind: k.kind };
      beginTurn(s, pid, { fromBack: true });
      return bump(s);
    }
    default:
      return fail(state, 'Unknown action.');
  }
}

function matchOption(opts, action) {
  if (action.claim === 'chow') {
    const want = (action.tiles || []).slice().sort().join(',');
    return opts.find((o) => o.claim === 'chow' && o.tiles.slice().sort().join(',') === want) || null;
  }
  return opts.find((o) => o.claim === action.claim) || null;
}

function bump(s) {
  s.seq++;
  if (s.lastEvent) s.lastEvent.seq = s.seq;
  return { ok: true, state: s };
}

/** Decide the claim as soon as no one still thinking could beat the best answer so far. */
function maybeResolve(s) {
  const c = s.claim;
  const rank = (pid, o) => PRIORITY[o.claim] * 10 - dist(s, c.from, pid); // closer to the discarder breaks ties
  let best = null;
  for (const [pid, o] of Object.entries(c.responses)) {
    if (o.claim === 'pass') continue;
    const r = rank(pid, o);
    if (!best || r > best.r) best = { pid, o, r };
  }
  const waiting = Object.keys(c.options).filter((p) => !c.responses[p]);
  const couldBeat = waiting.some((p) => c.options[p].some((o) => !best || rank(p, o) > best.r));
  if (couldBeat) return;
  resolveClaim(s, best);
}

function resolveClaim(s, best) {
  const c = s.claim;
  s.claim = null;
  s.stage = 'discard';
  if (!best) { s.lastEvent = { type: 'pass', pid: c.from, tile: c.tile }; advance(s, c.from); return; }
  const { pid, o } = best;
  const t = c.tile;
  const pond = s.discards[c.from];
  if (o.claim === 'win') {
    const score = scoreHand([...s.hands[pid], t], s.melds[pid], scoreCtx(s, pid, { winTile: t, selfDrawn: false, lastTile: s.wall.length === 0 }));
    pond[pond.length - 1].taken = true;
    s.hands[pid].push(t);
    endWin(s, pid, { selfDrawn: false, from: c.from, score, winTile: t });
    return;
  }
  pond[pond.length - 1].taken = true;
  s.lastDiscard = null;
  if (o.claim === 'chow') {
    s.hands[pid] = without(s.hands[pid], o.tiles);
    s.melds[pid].push({ type: 'chow', tiles: sortTiles([...o.tiles, t]), concealed: false, from: c.from, claimed: t });
  } else {
    const n = o.claim === 'kong' ? 3 : 2;
    s.hands[pid] = without(s.hands[pid], new Array(n).fill(t));
    s.melds[pid].push({ type: o.claim, tiles: new Array(n + 1).fill(t), concealed: false, from: c.from, claimed: t });
  }
  s.lastEvent = { type: 'claim', pid, claim: o.claim, tile: t, from: c.from };
  if (o.claim === 'kong') { beginTurn(s, pid, { fromBack: true }); return; }
  s.turn = pid;
  s.stage = 'discard';
  s.drew = false;
  s.kongDraw = false;
  s.lastDraw = null;
}

/** No one called the discard: the next player draws. */
function advance(s, from) {
  s.stage = 'discard';
  s.claim = null;
  beginTurn(s, nextPlayer(s, from), { fromBack: false });
}

/** Draw a tile (bonus tiles are set aside and replaced from the back) and start pid's turn. */
function beginTurn(s, pid, { fromBack }) {
  let t = null;
  let bonus = 0;
  let back = fromBack;
  while (s.wall.length) {
    t = back ? s.wall.pop() : s.wall.shift();
    if (!isBonus(t)) break;
    s.flowers[pid].push(t);
    bonus++;
    back = true;
    t = null;
  }
  if (!t) { endDraw(s); return; }
  s.hands[pid].push(t);
  s.turn = pid;
  s.stage = 'discard';
  s.drew = true;
  s.kongDraw = !!fromBack;
  s.lastDraw = { pid, tile: t };
  if (bonus && s.lastEvent) s.lastEvent.bonus = { pid, count: bonus };
}

function endWin(s, pid, { selfDrawn, from, score, winTile }) {
  s.phase = 'over';
  s.stage = null;
  s.winner = pid;
  s.wins[pid] = (s.wins[pid] || 0) + 1;
  const base = basePoints(score.faan);
  const payments = Object.fromEntries(s.order.map((p) => [p, 0]));
  if (selfDrawn) {
    for (const p of s.order) if (p !== pid) { payments[p] -= base; payments[pid] += base; }
  } else {
    payments[from] -= base * 2;
    payments[pid] += base * 2;
  }
  for (const p of s.order) s.points[p] = (s.points[p] || 0) + payments[p];
  const dealerPid = s.handDealer;
  s.result = {
    winner: pid,
    selfDrawn,
    from,
    winTile,
    faan: score.faan,
    items: score.items,
    limit: score.limit,
    shape: score.shape,
    base,
    hand: sortTiles(without(s.hands[pid], [winTile])),
    melds: s.melds[pid],
    flowers: s.flowers[pid],
    payments,
    dealerStays: pid === dealerPid,
  };
  rotateDealer(s, pid === dealerPid);
  s.lastEvent = { ...(s.lastEvent || {}), type: 'win', pid, selfDrawn, from, tile: winTile, faan: score.faan, gameOver: true };
}

function endDraw(s) {
  s.phase = 'over';
  s.stage = null;
  s.winner = null;
  s.result = { draw: true, dealerStays: true, payments: Object.fromEntries(s.order.map((p) => [p, 0])) };
  rotateDealer(s, true);
  s.lastEvent = { ...(s.lastEvent || {}), type: 'drawn', gameOver: true };
}

/** The dealer keeps the deal after winning or a drawn hand; otherwise it passes on, and after North the round wind moves. */
function rotateDealer(s, stays) {
  if (stays) return;
  s.dealer = (s.dealer + 1) % SEATS;
  if (s.dealer === 0) s.round = (s.round % 4) + 1;
  s.result.roundChanged = s.dealer === 0;
}

/** The clock ran out: discard the tile just drawn (or the least useful one), or pass on a claim. */
export function timeout(state) {
  const p = pending(state);
  if (!p) return state;
  if (p.kind === 'claim') {
    let s = state;
    for (const pid of p.actors) {
      const r = act(s, pid, { type: 'pass' });
      if (r.ok) s = r.state;
    }
    return s;
  }
  const pid = p.actors[0];
  const hand = state.hands[pid];
  let tile = state.lastDraw?.pid === pid && hand.includes(state.lastDraw.tile) ? state.lastDraw.tile : null;
  if (!tile) tile = rankDiscards(hand, state.melds[pid].length)[0].tile;
  const r = act(state, pid, { type: 'discard', tile });
  if (r.ok && r.state.lastEvent) r.state.lastEvent.timedOut = true;
  return r.ok ? r.state : state;
}

// ------------------------------------------------------------------ views

/** Tiles everyone can see, as counts over the 34 kinds (for hints and bots). */
export function visibleCounts(s) {
  const seen = [];
  for (const p of s.order || []) {
    for (const d of s.discards[p]) if (!d.taken) seen.push(d.t);
    for (const m of s.melds[p]) seen.push(...m.tiles);
  }
  return toCounts(seen);
}

/** What everyone may see (the TV and every phone). No concealed tiles. */
export function publicView(s) {
  const v = {
    phase: s.phase,
    settings: s.settings,
    players: s.players.map((p) => ({
      id: p.id,
      name: p.name,
      bot: p.bot,
      count: s.hands?.[p.id]?.length ?? 0,
      points: s.points[p.id] || 0,
      wins: s.wins[p.id] || 0,
    })),
    gameNumber: s.gameNumber,
    round: s.round,
    dealer: s.handDealer ?? dealerOf(s) ?? null, // this hand's dealer (East)
    nextDealer: dealerOf(s) ?? null,
    seq: s.seq,
    lastEvent: s.lastEvent,
  };
  if (s.phase === 'lobby') return v;
  const p = pending(s);
  Object.assign(v, {
    order: s.order,
    seatWind: s.seatWind,
    wallCount: s.wall.length,
    melds: s.melds,
    discards: s.discards,
    flowers: s.flowers,
    turn: s.turn,
    stage: s.stage,
    lastDiscard: s.lastDiscard,
    claimTile: s.claim ? { tile: s.claim.tile, from: s.claim.from } : null,
    winner: s.winner,
    result: s.result,
    // Who may call a discard stays secret; only the kind of wait is public.
    pending: p ? { kind: p.kind, actors: p.kind === 'claim' ? [] : p.actors } : null,
    visible: visibleCounts(s),
  });
  return v;
}

/** One phone's view: the public view plus their own tiles and what they may do. */
export function playerView(s, pid) {
  const v = publicView(s);
  v.you = pid;
  if (s.phase !== 'lobby' && s.hands?.[pid]) {
    v.hand = s.hands[pid].slice();
    v.drawn = s.lastDraw?.pid === pid ? s.lastDraw.tile : null;
    v.legal = legalMoves(s, pid);
  }
  return v;
}

export function restoreGame(saved) {
  const s = { ...createGame(), ...saved };
  s.settings = { ...createGame().settings, ...(saved.settings || {}) };
  return s;
}

export { tileName, kindIndex };
