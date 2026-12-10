// Scopa game state machine. Pure: every function takes a state and returns a
// new one (or {ok, state, error}); nothing here touches the DOM or network.
//
// Vocabulary
//   match   played to a target score (11 by default) over several hands
//   hand    one pass through the 40-card deck (smazzata)
//   deal    3 cards to each player; 4 face up on the table at the start of a hand
//   scopa   a capture that clears the table: 1 point on the spot
//
// Rules as implemented are listed in README.md.

import { makeDeck, shuffle, valueOf } from './cards.js';
import { captureOptions, matchOption, scoreHand } from './capture.js';

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 4;
export const TIMER_OPTIONS = [0, 15, 30, 60]; // seconds per turn; 0 = off
export const TARGET_OPTIONS = [11, 16, 21];
export const DECK_OPTIONS = ['italian', 'french'];

export function timerLabel(t) {
  return t ? (t >= 60 ? `${t / 60} min` : `${t}s`) : 'Off';
}

const clone = (s) => JSON.parse(JSON.stringify(s));
const fail = (state, error) => ({ ok: false, state, error });

// ------------------------------------------------------------------ lobby

export function createGame() {
  return {
    phase: 'lobby', // lobby | playing | scored (between hands) | over (match won)
    players: [], // {id, name, bot}
    settings: { timer: 0, target: 11, deck: 'italian' },
    points: {}, // pid -> points in the current match
    wins: {}, // pid -> matches won tonight
    matchNumber: 0,
    handNumber: 0,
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
  if (state.phase === 'playing' || state.phase === 'scored') return state;
  const s = clone(state);
  s.players = s.players.filter((p) => p.id !== id);
  delete s.points[id];
  delete s.wins[id];
  return s;
}

export function setSetting(state, key, value) {
  const s = clone(state);
  if (key === 'timer' && TIMER_OPTIONS.includes(Number(value))) s.settings.timer = Number(value);
  else if (key === 'target' && TARGET_OPTIONS.includes(Number(value)) && s.phase === 'lobby') s.settings.target = Number(value);
  else if (key === 'deck' && DECK_OPTIONS.includes(value)) s.settings.deck = value;
  else return state;
  s.seq++;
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

const HAND_KEYS = ['order', 'hands', 'table', 'deck', 'piles', 'scope', 'turn', 'dealer', 'lastCapturer', 'lastPlay', 'handResult', 'winner', 'tiedAtTarget'];

export function resetToLobby(state) {
  const s = clone(state);
  s.phase = 'lobby';
  for (const k of HAND_KEYS) delete s[k];
  for (const p of s.players) s.points[p.id] = 0;
  s.lastEvent = { seq: ++s.seq, type: 'lobby' };
  return s;
}

// ------------------------------------------------------------------ deal

/** Start a new match: scores back to 0, first player in the list leads. */
export function startGame(state, rng = Math.random) {
  if (state.players.length < MIN_PLAYERS) return fail(state, `Scopa needs at least ${MIN_PLAYERS} players.`);
  if (state.players.length > MAX_PLAYERS) return fail(state, `At most ${MAX_PLAYERS} players.`);
  const s = clone(state);
  s.matchNumber++;
  s.handNumber = 0;
  s.order = s.players.map((p) => p.id);
  for (const p of s.order) s.points[p] = 0;
  s.winner = null;
  // The dealer is the player before whoever should lead, so the first player
  // listed (the bottom seat on the TV) leads the first hand.
  s.dealer = s.order[s.order.length - 1];
  dealHand(s, rng);
  return { ok: true, state: s };
}

/** Between hands: the deal moves one seat to the left. */
export function nextHand(state, rng = Math.random) {
  if (state.phase !== 'scored') return fail(state, 'The hand is still going.');
  const s = clone(state);
  s.dealer = nextPlayer(s, s.dealer);
  dealHand(s, rng);
  return { ok: true, state: s };
}

function dealHand(s, rng) {
  s.phase = 'playing';
  s.handNumber++;
  // Four face up on the table. Three or four kings showing would hand out
  // easy scope, so that deal is shuffled again (the traditional rule).
  let deck;
  do {
    deck = shuffle(makeDeck(), rng);
    s.table = deck.splice(deck.length - 4, 4);
  } while (s.table.filter((c) => valueOf(c) === 10).length >= 3);
  s.deck = deck;
  s.hands = Object.fromEntries(s.order.map((p) => [p, []]));
  dealRound(s);
  s.piles = Object.fromEntries(s.order.map((p) => [p, []]));
  s.scope = Object.fromEntries(s.order.map((p) => [p, 0]));
  s.turn = nextPlayer(s, s.dealer);
  s.lastCapturer = null;
  s.lastPlay = null;
  s.handResult = null;
  s.tiedAtTarget = false;
  s.seq++;
  s.lastEvent = { seq: s.seq, type: 'start', pid: s.turn, dealer: s.dealer, hand: s.handNumber };
}

/** Three cards each, starting left of the dealer. */
function dealRound(s) {
  const from = s.order.indexOf(s.dealer) + 1;
  for (let k = 0; k < 3; k++) {
    for (let i = 0; i < s.order.length; i++) {
      const p = s.order[(from + i) % s.order.length];
      s.hands[p].push(s.deck.pop());
    }
  }
}

// ------------------------------------------------------------------ queries

export function nextPlayer(s, pid) {
  const i = s.order.indexOf(pid);
  return s.order[(i + 1) % s.order.length];
}

/** Who the game is waiting on. Drives the timer and the bots. */
export function pending(s) {
  if (s.phase !== 'playing') return null;
  return { kind: 'play', actors: [s.turn] };
}

/** Is this the last card of the hand (no cards left anywhere after it)? */
const isFinalPlay = (s) => s.deck.length === 0 && Object.values(s.hands).reduce((n, h) => n + h.length, 0) === 1;

/** What the phone needs to guide this player. */
export function legalMoves(s, pid) {
  const myTurn = s.phase === 'playing' && s.turn === pid;
  return {
    myTurn,
    finalPlay: myTurn && isFinalPlay(s), // a sweep now is not a scopa
  };
}

// ------------------------------------------------------------------ actions

/**
 * Apply one player's action.
 *   {type:'play', card, take:[...]}  play a card; `take` is the group of table
 *                                    cards it captures ([] to lay it down)
 */
export function act(state, pid, action) {
  if (state.phase !== 'playing') return fail(state, 'The hand is not running.');
  if (!state.order.includes(pid)) return fail(state, "You're not in this game.");
  if (state.turn !== pid) return fail(state, `It's ${nameIn(state, state.turn)}'s turn.`);
  if (action?.type !== 'play') return fail(state, 'Unknown action.');
  const card = action.card;
  const take = Array.isArray(action.take) ? action.take : [];
  if (!state.hands[pid].includes(card)) return fail(state, "That card isn't in your hand.");
  if (take.some((c) => !state.table.includes(c))) return fail(state, "That card isn't on the table anymore.");

  const options = captureOptions(state.table, card);
  let took = [];
  if (options.length) {
    const pick = take.length ? matchOption(options, take) : null;
    if (!pick) {
      if (!take.length) return fail(state, 'That card has to take something. Capturing is required.');
      return fail(state, options.length && options[0].length === 1 && valueOf(options[0][0]) === valueOf(card)
        ? `A matching card is on the table, so you have to take one ${valueOf(card)} on its own.`
        : "Those cards don't add up to your card.");
    }
    took = pick;
  } else if (take.length) {
    return fail(state, 'Nothing on the table adds up to that card. It goes on the table.');
  }

  const s = clone(state);
  const final = isFinalPlay(s);
  s.hands[pid] = s.hands[pid].filter((c) => c !== card);
  let scopa = false;
  if (took.length) {
    s.table = s.table.filter((c) => !took.includes(c));
    s.piles[pid].push(card, ...took);
    s.lastCapturer = pid;
    if (!s.table.length && !final) {
      scopa = true;
      s.scope[pid]++;
    }
  } else {
    s.table.push(card);
  }
  s.lastPlay = { pid, card, took, scopa };
  s.seq++;
  s.lastEvent = { seq: s.seq, type: 'play', pid, card, took, scopa };

  const handsEmpty = s.order.every((p) => !s.hands[p].length);
  if (handsEmpty && !s.deck.length) {
    endHand(s);
    return { ok: true, state: s };
  }
  if (handsEmpty) {
    dealRound(s);
    s.lastEvent.dealt = true;
    s.lastEvent.deckLeft = s.deck.length;
  }
  s.turn = nextPlayer(s, pid);
  return { ok: true, state: s };
}

function endHand(s) {
  // Whatever is left on the table goes to the last player who captured.
  if (s.table.length) {
    const to = s.lastCapturer ?? s.dealer;
    s.lastEvent.sweep = { pid: to, cards: s.table.slice() };
    s.piles[to].push(...s.table);
    s.table = [];
  }
  const res = scoreHand(s.order, s.piles, s.scope);
  for (const r of res.rows) {
    r.before = s.points[r.pid] || 0;
    s.points[r.pid] = r.before + r.points;
  }
  s.handResult = res;
  // The match ends once someone reaches the target with a clear lead.
  const target = s.settings.target;
  const top = Math.max(...s.order.map((p) => s.points[p]));
  const leaders = s.order.filter((p) => s.points[p] === top);
  if (top >= target && leaders.length === 1) {
    s.phase = 'over';
    s.winner = leaders[0];
    s.wins[s.winner] = (s.wins[s.winner] || 0) + 1;
  } else {
    s.phase = 'scored';
    s.tiedAtTarget = top >= target; // everyone tied on top plays one more hand
  }
  s.seq++;
  s.lastEvent = { ...s.lastEvent, seq: s.seq, handOver: true, matchOver: s.phase === 'over', winner: s.winner };
}

/**
 * The clock ran out: play the lowest card, taking the first capture it has
 * (most people would rather capture than give the table away).
 */
export function timeout(state) {
  const p = pending(state);
  if (!p) return state;
  const pid = p.actors[0];
  const hand = state.hands[pid].slice().sort((a, b) => valueOf(a) - valueOf(b));
  const card = hand.find((c) => captureOptions(state.table, c).length) || hand[0];
  const r = act(state, pid, { type: 'play', card, take: captureOptions(state.table, card)[0] || [] });
  if (r.ok && r.state.lastEvent) r.state.lastEvent.timedOut = true;
  return r.state;
}

const nameIn = (s, pid) => s.players.find((p) => p.id === pid)?.name ?? 'someone';

// ------------------------------------------------------------------ views

/** What everyone may see (the TV and every phone). No hands, no deck order. */
export function publicView(s) {
  const v = {
    phase: s.phase,
    settings: s.settings,
    players: s.players.map((p) => ({
      id: p.id,
      name: p.name,
      bot: p.bot,
      count: s.hands?.[p.id]?.length ?? 0,
      captured: s.piles?.[p.id]?.length ?? 0,
      scope: s.scope?.[p.id] ?? 0,
      points: s.points[p.id] || 0,
      wins: s.wins[p.id] || 0,
    })),
    matchNumber: s.matchNumber,
    handNumber: s.handNumber,
    seq: s.seq,
    lastEvent: s.lastEvent,
  };
  if (s.phase === 'lobby') return v;
  Object.assign(v, {
    order: s.order,
    turn: s.turn,
    dealer: s.dealer,
    table: s.table,
    deckLeft: s.deck.length,
    lastPlay: s.lastPlay,
    lastCapturer: s.lastCapturer,
    handResult: s.handResult,
    tiedAtTarget: !!s.tiedAtTarget,
    winner: s.winner,
    pending: pending(s),
    finalPlay: s.phase === 'playing' && isFinalPlay(s),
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
