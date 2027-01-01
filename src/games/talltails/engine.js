// Tall Tails: a bluffing party game. Pure: no DOM, no network.
//
// Each question: everyone writes a fake ending for a true fact (`write`),
// then picks the one they believe (`pick`), then it's all shown (`reveal`).
//   found the truth: 2 points    each person your bluff fooled: 1 point
// The last question counts double. Nobody waits on someone who wandered off:
// once most people are done, anyone who is done can move the room on.

import { FACTS } from './facts.js';

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 16;
export const MAX_TEXT = 36;
const MIN_CHOICES = 4;

const clone = (s) => JSON.parse(JSON.stringify(s));
const fail = (state, error) => ({ ok: false, state, error });

/** Spelling, case, articles and a plural "s" don't make an answer different. */
export const norm = (t) => String(t).toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N} ]/gu, '').replace(/^(a|an|the|some|their|his|her) /, '').replace(/\s+/g, '').replace(/s$/, '');
export const tidy = (t) => String(t ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT);
// All capitals on the board, so typing style never gives a bluff away.
const shout = (t) => tidy(t).replace(/[.!?]+$/, '').toLocaleUpperCase('en');

function shuffle(a, rng) {
  const r = a.slice();
  for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; }
  return r;
}

export function startGame({ players, settings, prev = null, rng = Math.random }) {
  if (players.length < MIN_PLAYERS) return fail(null, `Tall Tails needs at least ${MIN_PLAYERS} players.`);
  if (players.length > MAX_PLAYERS) return fail(null, `At most ${MAX_PLAYERS} players.`);
  const total = settings.questions;
  let used = prev?.used || [];
  const all = FACTS.map((_, i) => i);
  if (all.length - used.length < total) used = [];
  const fresh = shuffle(all.filter((i) => !used.includes(i)), rng);
  if (settings.newYear) fresh.sort((a, b) => !!FACTS[b].ny - !!FACTS[a].ny);
  const s = {
    phase: 'write', // write | pick | reveal | over
    players: players.map(({ id, name }) => ({ id, name })),
    settings: { ...settings },
    gameNo: (prev?.gameNo || 0) + 1,
    queue: fresh.slice(0, total),
    used,
    no: 0,
    gone: [],
    scores: Object.fromEntries(players.map((p) => [p.id, 0])),
    wins: Object.fromEntries(players.map((p) => [p.id, prev?.wins?.[p.id] || 0])),
    champions: [],
    seed: Math.floor(rng() * 2 ** 31) || 1,
    seq: prev?.seq || 0,
  };
  return { ok: true, state: ask(s) };
}

function ask(s) {
  s.phase = 'write';
  s.fact = s.queue[s.no];
  s.used = [...s.used, s.fact];
  s.no++;
  s.lies = {}; // pid -> text
  s.picks = {}; // pid -> choice index
  s.choices = []; // {text, by: [pid], truth}
  s.gains = {};
  return event(s, { type: 'ask' });
}
const event = (s, e) => { s.seq++; s.lastEvent = { ...e, seq: s.seq }; return s; };
const here = (s) => s.players.map((p) => p.id).filter((p) => !s.gone.includes(p));
const doneMap = (s) => (s.phase === 'write' ? s.lies : s.phase === 'pick' ? s.picks : {});
export const waitingOn = (s) => (s.phase === 'write' || s.phase === 'pick' ? here(s).filter((p) => doneMap(s)[p] === undefined) : []);
/** Most people are in: whoever is done may move the room on. */
export const canMoveOn = (s, pid) => doneMap(s)[pid] !== undefined && waitingOn(s).length > 0 && waitingOn(s).length * 2 < here(s).length;
export const pending = (s) => { const a = waitingOn(s); return a.length ? { kind: s.phase, actors: a } : null; };
const isLast = (s) => s.no >= s.queue.length;

function seeded(seed) {
  let x = seed >>> 0 || 1;
  return () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
}

function openPicks(s) {
  const F = FACTS[s.fact];
  const list = [{ text: shout(F.a), by: [], truth: true }];
  for (const [pid, t] of Object.entries(s.lies)) {
    const same = list.find((c) => !c.truth && norm(c.text) === norm(t));
    if (same) same.by.push(pid);
    else list.push({ text: shout(t), by: [pid], truth: false });
  }
  for (const d of F.d) if (list.length < MIN_CHOICES && !list.some((c) => norm(c.text) === norm(d))) list.push({ text: shout(d), by: [], truth: false });
  s.choices = shuffle(list, seeded(s.seed + s.no * 7919));
  s.phase = 'pick';
  return event(s, { type: 'pick' });
}

function reveal(s) {
  const k = isLast(s) ? 2 : 1;
  const gain = Object.fromEntries(s.players.map((p) => [p.id, 0]));
  for (const [pid, i] of Object.entries(s.picks)) {
    const c = s.choices[i];
    if (c.truth) gain[pid] += 2 * k;
    else for (const by of c.by) gain[by] += k;
  }
  s.gains = gain;
  for (const p of Object.keys(gain)) s.scores[p] += gain[p];
  s.phase = 'reveal';
  return event(s, { type: 'reveal' });
}

/** From the reveal: the next question, or the final scores. */
export function next(state) {
  if (state.phase !== 'reveal') return fail(state, 'Not yet.');
  const s = clone(state);
  if (!isLast(s)) return { ok: true, state: ask(s) };
  const best = Math.max(...Object.values(s.scores));
  s.champions = s.players.map((p) => p.id).filter((p) => s.scores[p] === best);
  for (const p of s.champions) s.wins[p] = (s.wins[p] || 0) + 1;
  s.phase = 'over';
  return { ok: true, state: event(s, { type: 'over' }) };
}

const advance = (s) => (s.phase === 'write' ? openPicks(s) : s.phase === 'pick' ? reveal(s) : s);
const settle = (s) => (pending(s) ? s : advance(s));

export function act(state, pid, a) {
  if (!state.players.some((p) => p.id === pid)) return fail(state, 'You’re not in this game.');
  if (state.phase !== 'write' && state.phase !== 'pick') return fail(state, 'Hang on for the next question.');
  if (a.no !== state.no || a.phase !== state.phase) return fail(state, 'The room has already moved on.');
  const s = clone(state);
  s.gone = s.gone.filter((p) => p !== pid); // they're back
  if (a.type === 'moveOn') {
    if (!canMoveOn(state, pid)) return fail(state, 'Wait until most people are done.');
    return { ok: true, state: advance(s) };
  }
  if (doneMap(s)[pid] !== undefined) return fail(state, 'You’re already in.');
  if (a.type === 'lie' && s.phase === 'write') {
    const t = tidy(a.text);
    if (!norm(t)) return fail(state, 'Write something first.');
    if (norm(t) === norm(FACTS[s.fact].a)) return fail(state, 'That’s the real answer! Keep it quiet and make one up.');
    s.lies[pid] = t;
    return { ok: true, state: settle(event(s, { type: 'in', pid })) };
  }
  if (a.type === 'pick' && s.phase === 'pick') {
    const c = s.choices[a.choice];
    if (!c) return fail(state, 'Pick one from the list.');
    if (c.by.includes(pid)) return fail(state, 'That one’s yours. Pick another.');
    s.picks[pid] = a.choice;
    return { ok: true, state: settle(event(s, { type: 'in', pid })) };
  }
  return fail(state, 'That didn’t work.');
}

export const timeout = (state) => (pending(state) ? advance(clone(state)) : state);
export function leave(state, pid) {
  const s = clone(state);
  if (!s.gone.includes(pid)) s.gone.push(pid);
  return s.phase === 'write' || s.phase === 'pick' ? settle(event(s, { type: 'left', pid })) : s;
}

/** What everyone sees. Who wrote what, and the truth, only at the reveal. */
export function publicView(s) {
  const shown = s.phase === 'reveal' || s.phase === 'over';
  const inn = doneMap(s);
  return {
    phase: s.phase,
    settings: s.settings,
    gameNo: s.gameNo,
    no: s.no,
    total: s.queue.length,
    double: isLast(s),
    question: FACTS[s.fact].q,
    choices: s.choices.map((c, i) => (shown
      ? { text: c.text, truth: c.truth, by: c.by, picked: Object.keys(s.picks).filter((p) => s.picks[p] === i) }
      : { text: c.text })),
    players: s.players.map((p) => ({ id: p.id, name: p.name, bot: null, score: s.scores[p.id], gain: shown ? s.gains[p.id] || 0 : 0, wins: s.wins[p.id] || 0, in: inn[p.id] !== undefined, gone: s.gone.includes(p.id) })),
    waiting: waitingOn(s),
    champions: s.champions,
    seq: s.seq,
    lastEvent: s.lastEvent,
  };
}
export function playerView(s, pid) {
  const own = s.choices.findIndex((c) => c.by.includes(pid));
  return { you: pid, lie: s.lies[pid] ?? null, own, pick: s.picks[pid] ?? null, canMoveOn: canMoveOn(s, pid) };
}
