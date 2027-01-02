// Three Rows (Chinese poker, 十三水). Pure: no DOM, no network.
//
// Everyone gets 13 cards and splits them into a front row of 3 and middle and
// back rows of 5, each at least as strong as the one before (`arrange`). When
// everyone has locked in, each row is compared with every other player's same
// row (`reveal`). After the last hand the scores are final (`over`).
//   Each row won is 1 point from that opponent, a tie is nothing, and winning
//   all three against someone is 3 more. Points always add up to zero.

import { makeDeck, shuffle, evaluate, orderProblem, bonusFor, ROWS, SIZE } from './poker.js';
import { bestRows } from './bot.js';

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 4;
export const SWEEP = 3;

const clone = (s) => JSON.parse(JSON.stringify(s));
const fail = (state, error) => ({ ok: false, state, error });
const event = (s, e) => { s.seq++; s.lastEvent = { ...e, seq: s.seq }; return s; };

export function startGame({ players, settings, prev = null, rng = Math.random }) {
  if (players.length < MIN_PLAYERS) return fail(null, `Three Rows needs at least ${MIN_PLAYERS} players.`);
  if (players.length > MAX_PLAYERS) return fail(null, `At most ${MAX_PLAYERS} players.`);
  const s = {
    phase: 'arrange', // arrange | reveal | over
    players: players.map(({ id, name, bot }) => ({ id, name, bot: bot || null })),
    settings: { ...settings },
    gameNo: (prev?.gameNo || 0) + 1,
    handNo: 0,
    hands: {}, // pid -> 13 cards
    sets: {}, // pid -> {front, middle, back} once locked in
    result: null,
    scores: Object.fromEntries(players.map((p) => [p.id, 0])),
    wins: Object.fromEntries(players.map((p) => [p.id, prev?.wins?.[p.id] || 0])),
    champions: [],
    seq: prev?.seq || 0,
  };
  return { ok: true, state: deal(s, rng) };
}

function deal(s, rng) {
  const deck = shuffle(makeDeck(), rng);
  s.handNo++;
  s.phase = 'arrange';
  s.sets = {};
  s.result = null;
  for (const p of s.players) s.hands[p.id] = deck.splice(0, 13);
  return event(s, { type: 'deal', hand: s.handNo });
}

export const waitingOn = (s) => (s.phase === 'arrange' ? s.players.map((p) => p.id).filter((p) => !s.sets[p]) : []);
export const pending = (s) => { const a = waitingOn(s); return a.length ? { kind: 'arrange', actors: a } : null; };

/** What's wrong with this split of the hand, or null. */
function problem(hand, rows) {
  const all = ROWS.flatMap((r) => rows[r] || []);
  if (ROWS.some((r) => rows[r]?.length !== SIZE[r])) return 'Put 3 cards in front, 5 in the middle and 5 at the back.';
  if (new Set(all).size !== 13 || all.some((c) => !hand.includes(c))) return 'Those aren’t the cards you were dealt.';
  return orderProblem(rows);
}

/**
 *   {type:'set', front, middle, back}   lock in
 *   {type:'unset'}                      change your mind while others arrange
 */
export function act(state, pid, a) {
  if (!state.players.some((p) => p.id === pid)) return fail(state, 'You’re not in this game.');
  if (state.phase !== 'arrange') return fail(state, 'The cards are already on the table.');
  const s = clone(state);
  if (a.type === 'set') {
    if (s.sets[pid]) return fail(state, 'You’re already locked in.');
    const why = problem(s.hands[pid], a);
    if (why) return fail(state, why);
    s.sets[pid] = Object.fromEntries(ROWS.map((r) => [r, a[r].slice()]));
    event(s, { type: 'set', pid });
    return { ok: true, state: waitingOn(s).length ? s : showdown(s) };
  }
  if (a.type === 'unset') {
    if (!s.sets[pid]) return fail(state, 'You haven’t locked in yet.');
    delete s.sets[pid];
    return { ok: true, state: event(s, { type: 'unset', pid }) };
  }
  return fail(state, 'That didn’t work.');
}

/** Points from every pair of players, by row: {points: {pid: {front, middle, back, sweep, total}}, sweeps: [{by, over}]}. */
export function scoreHand(sets, bonuses = false) {
  const ids = Object.keys(sets);
  const score = Object.fromEntries(ids.map((p) => [p, Object.fromEntries(ROWS.map((r) => [r, evaluate(sets[p][r]).score]))]));
  const points = Object.fromEntries(ids.map((p) => [p, { front: 0, middle: 0, back: 0, sweep: 0, total: 0 }]));
  const sweeps = [];
  const pay = (by, from, key, n) => {
    points[by][key] += n; points[by].total += n;
    points[from][key] -= n; points[from].total -= n;
  };
  ids.forEach((a, i) => ids.slice(i + 1).forEach((b) => {
    const won = { [a]: 0, [b]: 0 };
    for (const r of ROWS) {
      const d = score[a][r] - score[b][r];
      if (!d) continue;
      const [w, l] = d > 0 ? [a, b] : [b, a];
      won[w]++;
      pay(w, l, r, 1 + (bonuses ? bonusFor(r, score[w][r]) : 0));
    }
    for (const [w, l] of [[a, b], [b, a]]) if (won[w] === 3) { pay(w, l, 'sweep', SWEEP); sweeps.push({ by: w, over: l }); }
  }));
  return { points, sweeps };
}

function showdown(s) {
  const { points, sweeps } = scoreHand(s.sets, s.settings.bonuses);
  for (const p of s.players) s.scores[p.id] += points[p.id].total;
  s.result = { points, sweeps };
  s.phase = 'reveal';
  return event(s, { type: 'reveal' });
}

/** From a reveal: the next hand, or the final scores after the last one. */
export function next(state, rng = Math.random) {
  if (state.phase !== 'reveal') return fail(state, 'Not yet.');
  const s = clone(state);
  if (s.handNo < s.settings.hands) return { ok: true, state: deal(s, rng) };
  const best = Math.max(...Object.values(s.scores));
  s.champions = s.players.map((p) => p.id).filter((p) => s.scores[p] === best);
  for (const p of s.champions) s.wins[p]++;
  s.phase = 'over';
  return { ok: true, state: event(s, { type: 'over' }) };
}

/** Time's up: anyone not done gets a sensible split of their cards. */
export function timeout(state) {
  let s = state;
  for (const pid of waitingOn(state)) s = act(s, pid, { type: 'set', ...bestRows(s.hands[pid], s.settings) }).state;
  return s;
}

/** What everyone sees: nobody's cards until they're all down. */
export function publicView(s) {
  return {
    phase: s.phase,
    settings: s.settings,
    gameNo: s.gameNo,
    handNo: s.handNo,
    handsTotal: s.settings.hands,
    players: s.players.map((p) => ({ ...p, score: s.scores[p.id], wins: s.wins[p.id] || 0, ready: !!s.sets[p.id] })),
    waiting: waitingOn(s),
    sets: s.phase === 'arrange' ? null : s.sets,
    result: s.result,
    champions: s.champions,
    seq: s.seq,
    lastEvent: s.lastEvent,
  };
}
export const playerView = (s, pid) => ({ you: pid, hand: s.hands[pid], set: s.sets[pid] || null });
