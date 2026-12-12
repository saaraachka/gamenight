// Kozel (Козёл) state machine: dominoes, the Draw game, every player for
// themselves. Pure: every function takes a state and returns a new one (or
// {ok, state, error}); nothing here touches the DOM or the network.
//
// Vocabulary
//   match    played until somebody's score reaches the target (101): they are
//            the goat (козёл) and the match is over
//   round    one deal of 7 tiles each; ends when someone goes out ("domino")
//            or nobody can play ("fish", рыба)
//   line     the tiles on the table, end to end, with a left and a right end
//   bazaar   the face-down draw pile (базар)
//
// Sides. Scores, round winners and the goat are kept per *side*. In the free-
// for-all every player is their own side (side id = player id); a 2v2 team
// mode only has to assign two players to each side and seat them alternately.
//
// Rules as implemented are listed in README.md and howto.js.

import { makeSet, shuffle, ends, has, isDouble, handValue, byWeightDesc, pips } from './tiles.js';

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 4;
export const HAND_SIZE = 7;
export const TIMER_OPTIONS = [0, 15, 30, 60]; // seconds per turn; 0 = off
export const TARGET_OPTIONS = [51, 101, 151];
export const MODES = ['ffa']; // 'teams' later

const clone = (s) => JSON.parse(JSON.stringify(s));
const fail = (state, error) => ({ ok: false, state, error });

// ------------------------------------------------------------------ lobby

export function createGame() {
  return {
    phase: 'lobby', // lobby | playing | scored (between rounds) | over (someone is the goat)
    players: [], // {id, name, bot}
    settings: { target: 101, zeroZero25: true, timer: 0, mode: 'ffa' },
    sides: {}, // pid -> side id
    scores: {}, // side id -> points this match
    goats: {}, // pid -> times they've been the goat tonight
    matchNumber: 0,
    roundNumber: 0,
    turnNo: 0,
    seq: 0,
    lastEvent: null,
  };
}

export function addPlayer(state, { id, name, bot = null }) {
  const s = clone(state);
  if (s.players.some((p) => p.id === id)) return s;
  s.players.push({ id, name: cleanName(name), bot });
  s.goats[id] ??= 0;
  return s;
}

export function renamePlayer(state, id, name) {
  const s = clone(state);
  const p = s.players.find((x) => x.id === id);
  if (p) p.name = cleanName(name);
  return s;
}

export function setSetting(state, key, value) {
  const s = clone(state);
  if (key === 'timer' && TIMER_OPTIONS.includes(Number(value))) s.settings.timer = Number(value);
  else if (key === 'target' && TARGET_OPTIONS.includes(Number(value)) && s.phase === 'lobby') s.settings.target = Number(value);
  else if (key === 'zeroZero25' && typeof value === 'boolean' && s.phase === 'lobby') s.settings.zeroZero25 = value;
  else return state;
  s.seq++;
  return s;
}

function cleanName(n) {
  return String(n || 'Player').replace(/\s+/g, ' ').trim().slice(0, 16) || 'Player';
}

/** Free-for-all: everyone is their own side. (Teams: pair 0+2 and 1+3.) */
function assignSides(s) {
  s.sides = Object.fromEntries(s.order.map((p) => [p, p]));
}

export const sideOf = (s, pid) => s.sides[pid] ?? pid;
export const sideIds = (s) => [...new Set(s.order.map((p) => sideOf(s, p)))];
export const membersOf = (s, side) => s.order.filter((p) => sideOf(s, p) === side);

// ------------------------------------------------------------------ deal

/** Start a new match: every score back to 0. */
export function startGame(state, rng = Math.random) {
  if (state.players.length < MIN_PLAYERS) return fail(state, `Kozel needs at least ${MIN_PLAYERS} players.`);
  if (state.players.length > MAX_PLAYERS) return fail(state, `At most ${MAX_PLAYERS} players.`);
  const s = clone(state);
  s.matchNumber++;
  s.roundNumber = 0;
  s.order = s.players.map((p) => p.id);
  assignSides(s);
  s.scores = Object.fromEntries(sideIds(s).map((side) => [side, 0]));
  s.goat = null;
  dealRound(s, rng);
  return { ok: true, state: s };
}

/** Between rounds: deal again, scores carry on. */
export function nextRound(state, rng = Math.random) {
  if (state.phase !== 'scored') return fail(state, 'The round is still going.');
  const s = clone(state);
  dealRound(s, rng);
  return { ok: true, state: s };
}

function dealRound(s, rng) {
  s.phase = 'playing';
  s.roundNumber++;
  const set = shuffle(makeSet(), rng);
  s.hands = Object.fromEntries(s.order.map((p) => [p, set.splice(0, HAND_SIZE)]));
  s.bazaar = set;
  s.line = [];
  s.origin = 0; // index in `line` of the first tile played
  s.lead = findLeader(s);
  s.turn = s.lead.pid;
  s.turnNo++;
  s.passed = [];
  s.drawn = null; // {pid, tiles} drawn this turn (only that player sees which)
  s.lastPlay = null;
  s.roundResult = null;
  s.seq++;
  s.lastEvent = { seq: s.seq, type: 'start', round: s.roundNumber, pid: s.lead.pid, tile: s.lead.tile, reason: s.lead.reason };
}

/**
 * Who leads, and with what: the 1-1; failing that the lowest double; failing
 * that the heaviest tile. The leader has to open with that tile.
 */
export function findLeader(s) {
  const holder = (t) => s.order.find((p) => s.hands[p].includes(t));
  if (holder('1-1')) return { pid: holder('1-1'), tile: '1-1', reason: 'one-one' };
  for (const d of [0, 2, 3, 4, 5, 6]) {
    const t = `${d}-${d}`;
    if (holder(t)) return { pid: holder(t), tile: t, reason: 'double' };
  }
  const all = s.order.flatMap((p) => s.hands[p]).sort(byWeightDesc);
  return { pid: holder(all[0]), tile: all[0], reason: 'highest' };
}

// ------------------------------------------------------------------ queries

export const leftEnd = (s) => (s.line.length ? s.line[0].a : null);
export const rightEnd = (s) => (s.line.length ? s.line[s.line.length - 1].b : null);

export function nextPlayer(s, pid) {
  const i = s.order.indexOf(pid);
  return s.order[(i + 1) % s.order.length];
}

/** Which ends ('L', 'R') a tile could go on right now. */
export function fits(s, tile) {
  if (!s.line.length) return tile === s.lead?.tile ? ['R'] : [];
  const out = [];
  if (has(tile, leftEnd(s))) out.push('L');
  if (has(tile, rightEnd(s))) out.push('R');
  return out;
}

/** Every tile this player could play, with the ends it fits. */
export function legalPlays(s, pid) {
  if (s.phase !== 'playing' || s.turn !== pid) return [];
  if (!s.line.length && pid !== s.lead.pid) return [];
  return s.hands[pid].map((tile) => ({ tile, ends: fits(s, tile) })).filter((m) => m.ends.length);
}

/** Could anybody ever play again? Checks every hand and the bazaar. */
function blocked(s) {
  const L = leftEnd(s);
  const R = rightEnd(s);
  const pool = [...s.bazaar, ...s.order.flatMap((p) => s.hands[p])];
  return !pool.some((t) => has(t, L) || has(t, R));
}

/** Who the game is waiting on. Drives the timer and the bots. */
export function pending(s) {
  if (s.phase !== 'playing') return null;
  return { kind: s.line.length ? 'play' : 'lead', actors: [s.turn] };
}

/** What the phone needs to guide this player. */
export function legalMoves(s, pid) {
  const myTurn = s.phase === 'playing' && s.turn === pid;
  const plays = myTurn ? legalPlays(s, pid) : [];
  return {
    myTurn,
    plays,
    canDraw: myTurn && !plays.length && s.bazaar.length > 0,
    mustPass: myTurn && !plays.length && !s.bazaar.length,
    leadTile: myTurn && !s.line.length ? s.lead.tile : null,
  };
}

// ------------------------------------------------------------------ actions

/**
 * Apply one player's action.
 *   {type:'play', tile, end:'L'|'R'}   lay a tile; `end` can be left out when
 *                                      the tile fits only one way
 *   {type:'draw'}                      take one tile from the bazaar (only with
 *                                      no tile that fits)
 *   {type:'pass'}                      nothing fits and the bazaar is empty
 */
export function act(state, pid, action) {
  if (state.phase !== 'playing') return fail(state, 'The round is not running.');
  if (!state.order.includes(pid)) return fail(state, "You're not in this game.");
  if (state.turn !== pid) return fail(state, `It's ${nameIn(state, state.turn)}'s turn.`);
  const type = action?.type;
  if (type === 'play') return play(state, pid, action);
  if (type === 'draw') return draw(state, pid);
  if (type === 'pass') return pass(state, pid);
  return fail(state, 'Unknown action.');
}

function play(state, pid, { tile, end }) {
  if (!state.hands[pid].includes(tile)) return fail(state, "That tile isn't in your hand.");
  if (!state.line.length && tile !== state.lead.tile) {
    return fail(state, `You open the round with the ${tile.replace('-', '·')}.`);
  }
  const ok = fits(state, tile);
  if (!ok.length) return fail(state, `The ${tile.replace('-', '·')} doesn't match either end.`);
  if (end && !ok.includes(end)) return fail(state, `The ${tile.replace('-', '·')} doesn't fit the ${end === 'L' ? 'left' : 'right'} end.`);
  if (!end) {
    // Both ends showing the same number: either way gives the same ends.
    if (ok.length === 2 && leftEnd(state) !== rightEnd(state)) return fail(state, 'That tile fits both ends: pick one.');
    end = ok[ok.length - 1];
  }

  const s = clone(state);
  s.hands[pid] = s.hands[pid].filter((t) => t !== tile);
  const [x, y] = ends(tile);
  const n = s.line.length ? Math.max(...s.line.map((p) => p.n)) + 1 : 0;
  let placed;
  if (!s.line.length) {
    placed = { t: tile, a: x, b: y, n, pid };
    s.line.push(placed);
  } else if (end === 'R') {
    const r = rightEnd(s);
    placed = { t: tile, a: r, b: x === r ? y : x, n, pid };
    s.line.push(placed);
  } else {
    const l = leftEnd(s);
    placed = { t: tile, a: x === l ? y : x, b: l, n, pid };
    s.line.unshift(placed);
    s.origin++;
  }
  const drew = s.drawn?.pid === pid ? s.drawn.tiles.length : 0;
  s.lastPlay = { pid, tile, end, n, double: isDouble(tile) };
  s.passed = [];
  s.drawn = null;
  s.seq++;
  s.lastEvent = { seq: s.seq, type: 'play', pid, tile, end, double: isDouble(tile), drew, left: s.hands[pid].length };

  if (!s.hands[pid].length) {
    endRound(s, 'domino', pid);
  } else if (blocked(s)) {
    endRound(s, 'fish', null);
  } else {
    s.turn = nextPlayer(s, pid);
    s.turnNo++;
  }
  return { ok: true, state: s };
}

function draw(state, pid) {
  if (legalPlays(state, pid).length) return fail(state, 'You have a tile that fits: play it.');
  if (!state.bazaar.length) return fail(state, 'The bazaar is empty. Pass.');
  const s = clone(state);
  const tile = s.bazaar.pop();
  s.hands[pid].push(tile);
  if (s.drawn?.pid !== pid) s.drawn = { pid, tiles: [] };
  s.drawn.tiles.push(tile);
  s.seq++;
  s.lastEvent = { seq: s.seq, type: 'draw', pid, count: s.drawn.tiles.length, bazaar: s.bazaar.length };
  return { ok: true, state: s };
}

function pass(state, pid) {
  if (legalPlays(state, pid).length) return fail(state, 'You have a tile that fits: play it.');
  if (state.bazaar.length) return fail(state, 'Draw from the bazaar first.');
  const s = clone(state);
  s.passed.push(pid);
  const drew = s.drawn?.pid === pid ? s.drawn.tiles.length : 0;
  s.drawn = null;
  s.seq++;
  s.lastEvent = { seq: s.seq, type: 'pass', pid, drew };
  // Can't really happen (a play that blocks everyone ends the round at once),
  // but never let the table go round in circles.
  if (s.passed.length >= s.order.length) endRound(s, 'fish', null);
  else {
    s.turn = nextPlayer(s, pid);
    s.turnNo++;
  }
  return { ok: true, state: s };
}

/**
 * Round over. Domino: the player who went out wins. Fish: the side with the
 * fewest pips wins (a tie: all tied sides win). Every other side adds the pips
 * left in its hands. A side at or over the target is in goat territory; the
 * highest score among them is the goat and the match ends.
 */
function endRound(s, kind, outPid) {
  const z = s.settings.zeroZero25;
  const value = Object.fromEntries(s.order.map((p) => [p, handValue(s.hands[p], z)]));
  const sides = sideIds(s);
  const sideValue = Object.fromEntries(sides.map((side) => [side, membersOf(s, side).reduce((n, p) => n + value[p], 0)]));
  let winSides;
  if (kind === 'domino') winSides = [sideOf(s, outPid)];
  else {
    const low = Math.min(...sides.map((side) => sideValue[side]));
    winSides = sides.filter((side) => sideValue[side] === low);
  }
  const sideRows = sides.map((side) => {
    const before = s.scores[side] || 0;
    const added = winSides.includes(side) ? 0 : sideValue[side];
    s.scores[side] = before + added;
    return { side, members: membersOf(s, side), value: sideValue[side], added, before, after: s.scores[side], won: winSides.includes(side) };
  });
  s.roundResult = {
    kind,
    out: outPid,
    winners: s.order.filter((p) => winSides.includes(sideOf(s, p))),
    rows: s.order.map((p) => ({ pid: p, side: sideOf(s, p), hand: s.hands[p].slice(), value: value[p], pips: s.hands[p].reduce((n, t) => n + pips(t), 0) })),
    sides: sideRows,
  };

  const target = s.settings.target;
  const over = sides.filter((side) => s.scores[side] >= target);
  if (over.length) {
    const top = Math.max(...over.map((side) => s.scores[side]));
    const goatSides = over.filter((side) => s.scores[side] === top);
    s.goat = s.order.filter((p) => goatSides.includes(sideOf(s, p)));
    for (const p of s.goat) s.goats[p] = (s.goats[p] || 0) + 1;
    s.phase = 'over';
  } else {
    s.phase = 'scored';
  }
  s.seq++;
  s.lastEvent = { ...s.lastEvent, seq: s.seq, roundOver: true, kind, fish: kind === 'fish', winners: s.roundResult.winners, goat: s.goat || null };
}

/**
 * The clock ran out: draw until something fits, then play the heaviest tile
 * that does (on the end that leaves the most of your own numbers open); with
 * nothing at all, pass.
 */
export function timeout(state) {
  const p = pending(state);
  if (!p) return state;
  const pid = p.actors[0];
  let s = state;
  for (let guard = 0; guard < 30; guard++) {
    const plays = legalPlays(s, pid);
    if (plays.length) {
      const m = plays.slice().sort((x, y) => byWeightDesc(x.tile, y.tile))[0];
      const r = act(s, pid, { type: 'play', tile: m.tile, end: m.ends[m.ends.length - 1] });
      if (r.ok) r.state.lastEvent.timedOut = true;
      return r.state;
    }
    const r = act(s, pid, { type: s.bazaar.length ? 'draw' : 'pass' });
    if (!r.ok) return s;
    s = r.state;
    if (s.lastEvent.type === 'pass') { s.lastEvent.timedOut = true; return s; }
  }
  return s;
}

const nameIn = (s, pid) => s.players.find((p) => p.id === pid)?.name ?? 'someone';

// ------------------------------------------------------------------ views

/** What everyone may see (the TV and every phone). No hands, no bazaar order. */
export function publicView(s) {
  const v = {
    phase: s.phase,
    settings: s.settings,
    players: s.players.map((p) => ({
      id: p.id,
      name: p.name,
      bot: p.bot,
      side: s.sides?.[p.id] ?? p.id,
      count: s.hands?.[p.id]?.length ?? 0,
      score: s.scores?.[s.sides?.[p.id] ?? p.id] || 0,
      goats: s.goats[p.id] || 0,
    })),
    matchNumber: s.matchNumber,
    roundNumber: s.roundNumber,
    seq: s.seq,
    lastEvent: s.lastEvent,
  };
  if (s.phase === 'lobby') return v;
  Object.assign(v, {
    order: s.order,
    turn: s.turn,
    turnNo: s.turnNo,
    lead: s.lead,
    line: s.line,
    origin: s.origin,
    ends: s.line.length ? { L: leftEnd(s), R: rightEnd(s) } : null,
    bazaar: s.bazaar.length,
    passed: s.passed,
    drawing: s.drawn ? { pid: s.drawn.pid, count: s.drawn.tiles.length } : null,
    lastPlay: s.lastPlay,
    roundResult: s.roundResult, // hands are shown face up once the round is over
    goat: s.goat || null,
    pending: pending(s),
  });
  return v;
}

/** One phone's view: the public view plus their own hand and what they may do. */
export function playerView(s, pid) {
  const v = publicView(s);
  v.you = pid;
  if (s.phase !== 'lobby' && s.hands?.[pid]) {
    v.hand = s.hands[pid].slice();
    v.legal = legalMoves(s, pid);
    v.drewNow = s.drawn?.pid === pid ? s.drawn.tiles.slice() : [];
  }
  return v;
}
