// Big Two game state machine. Pure: every function takes a state and returns a
// new one (or {ok, state, error}); nothing here touches the DOM or network.
//
// Vocabulary
//   trick   a run of plays started by a lead; ends when everyone else passes
//   lead    the first play of a trick: any legal combination
//   follow  a play on top of the last one: same number of cards, and higher
//   pass    decline to play this turn (you can still play on your next turn)
//
// Rules as implemented are listed in README.md.

import { makeDeck, shuffle, power, cardLabel } from './cards.js';
import { classify, beats, whyNot } from './combos.js';

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 4;
export const TIMER_OPTIONS = [0, 15, 30, 60]; // seconds per turn; 0 = off

export function timerLabel(t) {
  return t ? (t >= 60 ? `${t / 60} min` : `${t}s`) : 'Off';
}

const clone = (s) => JSON.parse(JSON.stringify(s));
const fail = (state, error) => ({ ok: false, state, error });

// ------------------------------------------------------------------ lobby

export function createGame() {
  return {
    phase: 'lobby', // lobby | playing | over
    players: [], // {id, name, bot}
    settings: { timer: 0 },
    points: {}, // pid -> running penalty points (lower is better)
    wins: {}, // pid -> games won
    gameNumber: 0,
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
  if (key === 'timer') {
    if (!TIMER_OPTIONS.includes(Number(value))) return state;
    s.settings.timer = Number(value);
    s.seq++;
  }
  return s;
}

export function resetScores(state) {
  const s = clone(state);
  for (const p of s.players) { s.points[p.id] = 0; s.wins[p.id] = 0; }
  s.seq++;
  return s;
}

function cleanName(n) {
  return String(n || 'Player').replace(/\s+/g, ' ').trim().slice(0, 16) || 'Player';
}

export function resetToLobby(state) {
  const s = clone(state);
  s.phase = 'lobby';
  for (const k of ['order', 'hands', 'turn', 'last', 'passed', 'trick', 'mustInclude', 'winner', 'result', 'firstLead', 'unused']) delete s[k];
  s.lastEvent = { seq: ++s.seq, type: 'lobby' };
  return s;
}

// ------------------------------------------------------------------ deal

export function startGame(state, rng = Math.random) {
  if (state.players.length < MIN_PLAYERS) return fail(state, `Big Two needs at least ${MIN_PLAYERS} players.`);
  if (state.players.length > MAX_PLAYERS) return fail(state, `At most ${MAX_PLAYERS} players.`);
  const s = clone(state);
  const n = s.players.length;
  s.phase = 'playing';
  s.gameNumber++;
  s.order = s.players.map((p) => p.id);
  s.hands = Object.fromEntries(s.order.map((p) => [p, []]));
  const deck = shuffle(makeDeck(), rng);
  // Four players: 13 each. Three: 17 each, and the 52nd card goes to whoever
  // holds the 3♦. Two: 13 each, and the rest stay face down out of play.
  const per = n === 3 ? 17 : 13;
  for (let i = 0; i < per; i++) for (const p of s.order) s.hands[p].push(deck.pop());
  s.unused = 0;
  if (n === 3) {
    const extra = deck.pop();
    const owner = s.order.find((p) => s.hands[p].includes('3D'));
    s.hands[owner].push(extra);
  } else {
    s.unused = deck.length;
  }

  // Whoever holds the 3♦ goes first, and their first play must include it.
  // With two players the 3♦ may be out of play: then the lowest card dealt.
  let lead = null;
  for (const p of s.order) for (const c of s.hands[p]) if (!lead || power(c) < power(lead.card)) lead = { pid: p, card: c };
  s.firstLead = lead;
  s.mustInclude = lead.card;
  s.turn = lead.pid;
  s.last = null; // {pid, combo} the play to beat, or null when leading
  s.passed = {}; // who has passed since the last play
  s.trick = []; // every play this trick, for the TV: {pid, cards, label}
  s.winner = null;
  s.result = null;
  s.seq++;
  s.lastEvent = { seq: s.seq, type: 'start', pid: lead.pid, card: lead.card };
  return { ok: true, state: s };
}

// ------------------------------------------------------------------ queries

export function nextPlayer(s, pid) {
  const i = s.order.indexOf(pid);
  return s.order[(i + 1) % s.order.length];
}

/** Who the game is waiting on, and for what. Drives the timer and the bots. */
export function pending(s) {
  if (s.phase !== 'playing') return null;
  return { kind: s.last ? 'follow' : 'lead', actors: [s.turn] };
}

/** What the phone needs to guide this player. */
export function legalMoves(s, pid) {
  const myTurn = s.phase === 'playing' && s.turn === pid;
  return {
    myTurn,
    toBeat: s.last?.combo ?? null,
    canPass: myTurn && !!s.last,
    mustInclude: myTurn && s.mustInclude ? s.mustInclude : null,
  };
}

// ------------------------------------------------------------------ actions

/**
 * Apply one player's action.
 *   {type:'play', cards:[...]}   lead or follow with a combination
 *   {type:'pass'}                decline this turn
 */
export function act(state, pid, action) {
  if (state.phase !== 'playing') return fail(state, 'The game is not running.');
  if (!state.order.includes(pid)) return fail(state, "You're not in this game.");
  if (state.turn !== pid) return fail(state, `It's ${nameIn(state, state.turn)}'s turn.`);
  const s = clone(state);
  const hand = s.hands[pid];

  switch (action?.type) {
    case 'play': {
      const cards = Array.isArray(action.cards) ? action.cards : [];
      if (!cards.length) return fail(state, 'Pick some cards first.');
      if (cards.some((c) => !hand.includes(c))) return fail(state, "That card isn't in your hand.");
      const why = whyNot(cards, s.last?.combo ?? null);
      if (why) return fail(state, why);
      if (s.mustInclude && !cards.includes(s.mustInclude)) {
        return fail(state, `The first play of the game has to include the ${cardLabel(s.mustInclude)}.`);
      }
      const combo = classify(cards);
      s.hands[pid] = hand.filter((c) => !cards.includes(c));
      s.mustInclude = null;
      s.last = { pid, combo };
      s.passed = {};
      s.trick.push({ pid, cards: combo.cards, label: combo.label });
      s.lastEvent = { type: 'play', pid, cards: combo.cards, label: combo.label, kind: combo.kind, left: s.hands[pid].length };
      if (!s.hands[pid].length) {
        endGame(s, pid);
        return { ok: true, state: s };
      }
      s.turn = nextPlayer(s, pid);
      break;
    }
    case 'pass': {
      if (!s.last) return fail(state, "You're leading, so you have to play something.");
      s.passed[pid] = true;
      s.lastEvent = { type: 'pass', pid };
      const next = nextPlayer(s, pid);
      if (next === s.last.pid) {
        // Everyone else passed: the last player to play starts a new trick.
        s.lastEvent = { type: 'pass', pid, trickWon: next, trick: s.trick };
        s.last = null;
        s.passed = {};
        s.trick = [];
      }
      s.turn = next;
      break;
    }
    default:
      return fail(state, 'Unknown action.');
  }
  s.seq++;
  s.lastEvent.seq = s.seq;
  return { ok: true, state: s };
}

/** Penalty points for the cards left in a losing hand: doubled at 10+, tripled at 13+. */
export function penalty(left) {
  if (left >= 13) return left * 3;
  if (left >= 10) return left * 2;
  return left;
}

function endGame(s, winner) {
  s.phase = 'over';
  s.winner = winner;
  s.wins[winner] = (s.wins[winner] || 0) + 1;
  const rows = s.order.map((pid) => {
    const left = s.hands[pid].length;
    const pts = pid === winner ? 0 : penalty(left);
    s.points[pid] = (s.points[pid] || 0) + pts;
    return { pid, left, pts };
  });
  s.result = rows;
  s.seq++;
  s.lastEvent = { ...s.lastEvent, seq: s.seq, gameOver: true, winner };
}

/** The clock ran out: a leader plays their lowest card, a follower passes. */
export function timeout(state) {
  const p = pending(state);
  if (!p) return state;
  const pid = p.actors[0];
  const r = p.kind === 'lead'
    ? act(state, pid, { type: 'play', cards: [state.mustInclude || state.hands[pid].slice().sort((a, b) => power(a) - power(b))[0]] })
    : act(state, pid, { type: 'pass' });
  if (r.ok && r.state.lastEvent) r.state.lastEvent.timedOut = true;
  return r.state;
}

const nameIn = (s, pid) => s.players.find((p) => p.id === pid)?.name ?? 'someone';

// ------------------------------------------------------------------ views

/** What everyone may see (the TV and every phone). No hands. */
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
    seq: s.seq,
    lastEvent: s.lastEvent,
  };
  if (s.phase === 'lobby') return v;
  Object.assign(v, {
    order: s.order,
    turn: s.turn,
    last: s.last ? { pid: s.last.pid, cards: s.last.combo.cards, label: s.last.combo.label, kind: s.last.combo.kind } : null,
    passed: Object.keys(s.passed).filter((k) => s.passed[k]),
    trick: s.trick,
    mustInclude: s.mustInclude,
    firstLead: s.firstLead,
    unused: s.unused,
    winner: s.winner,
    result: s.result,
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
  }
  return v;
}

export function restoreGame(saved) {
  const s = { ...createGame(), ...saved };
  s.settings = { ...createGame().settings, ...(saved.settings || {}) };
  return s;
}
