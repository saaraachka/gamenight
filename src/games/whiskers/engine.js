// Whiskers state machine: a colour-matching shedding game, every player for
// themselves. Pure: every function takes a state and returns a new one (or
// {ok, state, error}); nothing here touches the DOM or the network.
//
// Vocabulary
//   match     played until somebody's score reaches the target (200)
//   round     one deal of 7 cards each; ends when someone plays their last card
//   pile      the face-down draw pile
//   discard   the face-up pile; its top card and the current colour say what
//             can be played next
//   meow      what you call as you play down to one card. Forget, and anyone
//             can catch you (you draw 2) until the next player moves.
//
// Rules as implemented are listed in README.md and howto.js.

import {
  makeDeck, shuffle, seededRng, colorOf, valueOf, isWild, isNumber, isColor, drawsFor, handPoints, label,
} from './cards.js';

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 12;
export const HAND_SIZE = 7;
/** With nine or more, five cards each: the one deck goes round and rounds stay quick. */
export const handSize = (players) => (players > 8 ? 5 : HAND_SIZE);
export const TIMER_OPTIONS = [0, 15, 30, 60];
export const TARGET_OPTIONS = [100, 200, 500];
export const CATCH_PENALTY = 2;

const clone = (s) => JSON.parse(JSON.stringify(s));
const fail = (state, error) => ({ ok: false, state, error });

// ------------------------------------------------------------------ lobby

export function createGame() {
  return {
    phase: 'lobby', // lobby | playing | scored (between rounds) | over
    players: [], // {id, name, bot}
    settings: { target: 200, stacking: false, timer: 0 },
    scores: {}, // pid -> points this match
    wins: {}, // pid -> matches won tonight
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
  s.wins[id] ??= 0;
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
  else if (key === 'stacking' && typeof value === 'boolean' && s.phase === 'lobby') s.settings.stacking = value;
  else return state;
  s.seq++;
  return s;
}

function cleanName(n) {
  return String(n || 'Player').replace(/\s+/g, ' ').trim().slice(0, 16) || 'Player';
}

// ------------------------------------------------------------------ deal

/** Start a new match: every score back to 0. */
export function startGame(state, rng = Math.random) {
  if (state.players.length < MIN_PLAYERS) return fail(state, `Whiskers needs at least ${MIN_PLAYERS} players.`);
  if (state.players.length > MAX_PLAYERS) return fail(state, `At most ${MAX_PLAYERS} players.`);
  const s = clone(state);
  s.matchNumber++;
  s.roundNumber = 0;
  s.order = s.players.map((p) => p.id);
  s.scores = Object.fromEntries(s.order.map((p) => [p, 0]));
  s.champion = null;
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
  // The deal moves one seat to the left every round.
  s.dealer = s.order[(s.roundNumber - 1 + (s.matchNumber - 1)) % s.order.length];
  s.seed = Math.floor(rng() * 2 ** 31);
  const deck = shuffle(makeDeck(), rng);
  s.hands = Object.fromEntries(s.order.map((p) => [p, deck.splice(0, handSize(s.order.length))]));
  // Turn up the first card. Anything but a number goes back into the pile
  // somewhere random, and the next card is turned up instead.
  let first = deck.pop();
  while (!isNumber(first)) {
    deck.splice(Math.floor(rng() * deck.length), 0, first);
    first = deck.pop();
  }
  s.pile = deck;
  s.discard = [first];
  s.color = colorOf(first);
  s.dir = 1;
  s.turn = step(s, s.dealer, 1);
  s.turnNo++;
  s.stack = 0; // cards waiting for the next player when stacking is on
  s.drawn = null; // {pid, card}: drew a card that fits, may play it or keep it
  s.exposed = null; // pid who went down to one card without a meow
  s.lastPlay = null;
  s.roundResult = null;
  s.seq++;
  s.lastEvent = { seq: s.seq, type: 'start', round: s.roundNumber, card: first, pid: s.turn, dealer: s.dealer };
}

// ------------------------------------------------------------------ queries

/** The player `k` seats away in the current direction. */
export function step(s, pid, k = 1) {
  const n = s.order.length;
  const i = s.order.indexOf(pid);
  return s.order[(((i + k * s.dir) % n) + n) % n];
}
export const nextPlayer = (s, pid) => step(s, pid, 1);
export const top = (s) => s.discard[s.discard.length - 1];

/** Can this card go on the discard right now (ignoring whose turn it is)? */
export function fits(s, card) {
  if (s.stack > 0) {
    // Stacking: a swipe takes a swipe or a calico +4; a calico +4 only another +4.
    const v = valueOf(card);
    return valueOf(top(s)) === 'X' ? v === 'X' : v === 'D' || v === 'X';
  }
  if (isWild(card)) return true;
  if (colorOf(card) === s.color) return true;
  const t = top(s);
  return !isWild(t) && valueOf(t) === valueOf(card);
}

export function legalPlays(s, pid) {
  if (s.phase !== 'playing' || s.turn !== pid) return [];
  if (s.drawn) return s.drawn.pid === pid && fits(s, s.drawn.card) ? [s.drawn.card] : [];
  return [...new Set(s.hands[pid])].filter((c) => fits(s, c));
}

/** Who the game is waiting on. Drives the timer and the bots. */
export function pending(s) {
  if (s.phase !== 'playing') return null;
  return { kind: s.stack ? 'stack' : s.drawn ? 'drawn' : 'play', actors: [s.turn] };
}

/** What the phone needs to guide this player. */
export function legalMoves(s, pid) {
  const playing = s.phase === 'playing';
  const myTurn = playing && s.turn === pid;
  const plays = myTurn ? legalPlays(s, pid) : [];
  const hand = s.hands?.[pid] || [];
  return {
    myTurn,
    plays,
    canDraw: myTurn && !s.drawn,
    take: myTurn ? s.stack : 0, // >0: "Draw" takes this many and ends the turn
    canKeep: myTurn && s.drawn?.pid === pid,
    // About to play down to one card: the meow button is worth showing.
    meowSoon: myTurn && hand.length === 2 && plays.length > 0,
    canMeow: playing && s.exposed === pid,
    canCatch: playing && s.exposed && s.exposed !== pid && s.order.includes(pid) ? s.exposed : null,
  };
}

// ------------------------------------------------------------------ actions

/**
 * Apply one player's action.
 *   {type:'play', card, color?, meow?}   lay a card. Wilds need a colour.
 *                                         meow: true when it's your
 *                                         second-to-last card
 *   {type:'draw'}                        take a card from the pile (or, with
 *                                         stacking, every card waiting for you)
 *   {type:'keep'}                        keep the card you just drew, turn over
 *   {type:'meow'}                        call meow late, before anyone catches you
 *   {type:'catch'}                       catch whoever forgot to meow: they draw 2
 * Meow and catch can come from anyone, any time; the rest only on your turn.
 */
export function act(state, pid, action) {
  if (state.phase !== 'playing') return fail(state, 'The round is not running.');
  if (!state.order.includes(pid)) return fail(state, "You're not in this game.");
  const type = action?.type;
  if (type === 'meow') return meow(state, pid);
  if (type === 'catch') return catchOut(state, pid);
  if (state.turn !== pid) return fail(state, `It's ${nameIn(state, state.turn)}'s turn.`);
  if (type === 'play') return play(state, pid, action);
  if (type === 'draw') return draw(state, pid);
  if (type === 'keep') return keep(state, pid);
  return fail(state, 'Unknown action.');
}

/** Someone other than the exposed player moved: the chance to catch is gone. */
function closeWindow(s, pid) {
  if (s.exposed && s.exposed !== pid) s.exposed = null;
}

function play(state, pid, { card, color, meow: called }) {
  if (!state.hands[pid].includes(card)) return fail(state, "That card isn't in your hand.");
  if (state.drawn && card !== state.drawn.card) return fail(state, 'Play the card you just drew, or keep it.');
  if (!fits(state, card)) {
    if (state.stack) return fail(state, `Stack a ${valueOf(top(state)) === 'X' ? 'calico +4' : 'swipe or a calico +4'}, or draw ${state.stack}.`);
    return fail(state, `The ${label(card)} doesn't match the ${colorWord(state.color)} ${isWild(top(state)) ? 'colour' : label(top(state))}.`);
  }
  if (isWild(card) && !isColor(color)) return fail(state, 'Pick a colour for the calico.');

  const s = clone(state);
  closeWindow(s, pid);
  const hand = s.hands[pid];
  hand.splice(hand.indexOf(card), 1);
  s.discard.push(card);
  s.color = isWild(card) ? color : colorOf(card);
  s.drawn = null;
  if (hand.length === 1) s.exposed = called ? null : pid;
  else if (s.exposed === pid) s.exposed = null;
  const v = valueOf(card);
  const n = s.order.length;
  const effect = {};
  let next = nextPlayer(s, pid);

  if (v === 'Z') {
    s.dir = -s.dir;
    effect.reversed = true;
    // Two players: zoomies works like a nap.
    next = n === 2 ? pid : nextPlayer(s, pid);
    if (n === 2) effect.skipped = nextPlayer(s, pid);
  } else if (v === 'N') {
    effect.skipped = next;
    next = step(s, pid, 2);
  } else if (drawsFor(card)) {
    if (s.settings.stacking) {
      s.stack += drawsFor(card);
      effect.stack = s.stack;
    } else {
      const victim = next;
      const got = drawCards(s, victim, drawsFor(card));
      effect.drew = { pid: victim, n: got };
      effect.skipped = victim;
      next = step(s, pid, 2);
    }
  }

  s.lastPlay = { pid, card, color: s.color };
  s.seq++;
  s.lastEvent = { seq: s.seq, type: 'play', pid, card, color: s.color, left: hand.length, meow: hand.length === 1 && !!called, ...effect };

  if (!hand.length) {
    // Going out on a stacked draw card: the next player still takes the lot
    // (it counts in the score).
    if (s.stack) {
      const victim = nextPlayer(s, pid);
      s.lastEvent.drew = { pid: victim, n: drawCards(s, victim, s.stack) };
      s.stack = 0;
    }
    s.exposed = null;
    endRound(s, pid);
    return { ok: true, state: s };
  }
  s.turn = next;
  s.turnNo++;
  return { ok: true, state: s };
}

function draw(state, pid) {
  if (state.drawn) return fail(state, 'You already drew: play that card or keep it.');
  const s = clone(state);
  closeWindow(s, pid);
  s.seq++;
  if (s.stack) {
    const got = drawCards(s, pid, s.stack);
    s.stack = 0;
    s.lastEvent = { seq: s.seq, type: 'take', pid, n: got };
    s.turn = nextPlayer(s, pid);
    s.turnNo++;
    return { ok: true, state: s };
  }
  const got = drawCards(s, pid, 1);
  if (!got) {
    // Nothing left anywhere (only with lots of players hoarding cards).
    s.lastEvent = { seq: s.seq, type: 'pass', pid };
    s.turn = nextPlayer(s, pid);
    s.turnNo++;
    return { ok: true, state: s };
  }
  const card = s.hands[pid][s.hands[pid].length - 1];
  if (s.exposed === pid) s.exposed = null; // two cards again: nothing to catch
  if (fits(s, card)) {
    // Same turn, same clock: play it or keep it.
    s.drawn = { pid, card };
    s.lastEvent = { seq: s.seq, type: 'draw', pid, fits: true };
  } else {
    s.lastEvent = { seq: s.seq, type: 'draw', pid, fits: false };
    s.turn = nextPlayer(s, pid);
    s.turnNo++;
  }
  return { ok: true, state: s };
}

function keep(state, pid) {
  if (state.drawn?.pid !== pid) return fail(state, 'Draw first.');
  const s = clone(state);
  s.drawn = null;
  s.seq++;
  s.lastEvent = { seq: s.seq, type: 'keep', pid };
  s.turn = nextPlayer(s, pid);
  s.turnNo++;
  return { ok: true, state: s };
}

function meow(state, pid) {
  if (state.exposed !== pid) {
    if (state.hands[pid]?.length === 1) return fail(state, 'You already called it.');
    return fail(state, 'Meow when you play down to one card.');
  }
  const s = clone(state);
  s.exposed = null;
  s.seq++;
  s.lastEvent = { seq: s.seq, type: 'meow', pid, late: true };
  return { ok: true, state: s };
}

function catchOut(state, pid) {
  const who = state.exposed;
  if (!who) return fail(state, 'Nobody to catch right now.');
  if (who === pid) return fail(state, "You can't catch yourself. Meow!");
  const s = clone(state);
  const got = drawCards(s, who, CATCH_PENALTY);
  s.exposed = null;
  s.seq++;
  s.lastEvent = { seq: s.seq, type: 'caught', pid: who, by: pid, n: got };
  return { ok: true, state: s };
}

/**
 * Move up to n cards from the pile into a hand. An empty pile is refilled
 * from the discard (all but the top card), shuffled with the round's seed.
 * Returns how many were actually drawn.
 */
function drawCards(s, pid, n) {
  let got = 0;
  for (let i = 0; i < n; i++) {
    if (!s.pile.length) {
      if (s.discard.length <= 1) break;
      const keepTop = s.discard.pop();
      s.pile = shuffle(s.discard, seededRng(s.seed + s.seq * 7919 + i));
      s.discard = [keepTop];
      s.reshuffles = (s.reshuffles || 0) + 1;
    }
    s.hands[pid].push(s.pile.pop());
    got++;
  }
  return got;
}

/**
 * Round over: the player who went out scores the points left in everyone
 * else's hands. At or over the target, they win the match.
 */
function endRound(s, winner) {
  const rows = s.order.map((p) => ({ pid: p, hand: s.hands[p].slice(), value: handPoints(s.hands[p]) }));
  const pts = rows.reduce((n, r) => n + r.value, 0);
  const before = s.scores[winner] || 0;
  s.scores[winner] = before + pts;
  s.roundResult = { winner, points: pts, before, after: s.scores[winner], rows };
  if (s.scores[winner] >= s.settings.target) {
    s.champion = winner;
    s.wins[winner] = (s.wins[winner] || 0) + 1;
    s.phase = 'over';
  } else {
    s.phase = 'scored';
  }
  s.seq++;
  s.lastEvent = { ...s.lastEvent, seq: s.seq, roundOver: true, winner, points: pts, champion: s.champion };
}

/**
 * The clock ran out: draw (or take the stack) and the turn ends. A card you
 * already drew is kept.
 */
export function timeout(state) {
  const p = pending(state);
  if (!p) return state;
  const pid = p.actors[0];
  let r = act(state, pid, { type: state.drawn ? 'keep' : 'draw' });
  if (!r.ok) return state;
  if (r.state.drawn?.pid === pid) r = act(r.state, pid, { type: 'keep' });
  r.state.lastEvent.timedOut = true;
  return r.state;
}

const nameIn = (s, pid) => s.players.find((p) => p.id === pid)?.name ?? 'someone';
const colorWord = (c) => ({ P: 'paw', F: 'fish', Y: 'yarn', M: 'mouse' })[c] || '';

// ------------------------------------------------------------------ views

/** What everyone may see (the TV and every phone). No hands, no pile order. */
export function publicView(s) {
  const v = {
    phase: s.phase,
    settings: s.settings,
    players: s.players.map((p) => ({
      id: p.id,
      name: p.name,
      bot: p.bot,
      count: s.hands?.[p.id]?.length ?? 0,
      score: s.scores?.[p.id] || 0,
      wins: s.wins[p.id] || 0,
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
    dealer: s.dealer,
    dir: s.dir,
    color: s.color,
    top: top(s),
    recent: s.discard.slice(-5),
    discardCount: s.discard.length,
    pile: s.pile.length,
    stack: s.stack,
    deciding: s.drawn ? s.drawn.pid : null,
    exposed: s.exposed,
    lastPlay: s.lastPlay,
    roundResult: s.roundResult, // hands are shown face up once the round is over
    champion: s.champion || null,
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
    v.drewNow = s.drawn?.pid === pid ? s.drawn.card : null;
  }
  return v;
}
