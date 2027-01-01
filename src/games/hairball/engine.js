// Hairball: a party game of funny answers. Pure: no DOM, no network.
//
// Duel rounds: everyone writes answers (`write`), then each pair of answers to
// the same prompt goes up and everyone else votes (`vote`), then it's shown who
// wrote what (`result`). In the last round everyone answers one prompt.
//   Each vote shares out a pot: 100 points times the round's number.
//   Every vote going one way earns a quarter of the pot on top.
// Nobody waits on someone who wandered off: once most people are done, anyone
// who is done can move the room on.

import { PROMPTS, FINALS } from './prompts.js';

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 16;
export const MAX_TEXT = 60;
export const POT = 100;
const TWO_EACH_UP_TO = 6; // more people than this write one answer a round, so the voting doesn't drag

const clone = (s) => JSON.parse(JSON.stringify(s));
const fail = (state, error) => ({ ok: false, state, error });
export const tidy = (t) => String(t ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT).trim();
// Punctuation and case don't make an answer different; an emoji does.
const same = (t) => tidy(t).toLowerCase().replace(/[\s.,!?'’"“”-]+/g, '') || tidy(t);

function shuffle(a, rng) {
  const r = a.slice();
  for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; }
  return r;
}
const event = (s, e) => { s.seq++; s.lastEvent = { ...e, seq: s.seq }; return s; };
const enter = (s, phase) => { s.phase = phase; s.step++; return event(s, { type: phase }); };
const here = (s) => s.players.map((p) => p.id).filter((p) => !s.gone.includes(p));
const isFinal = (s) => s.round === s.rounds;
const pot = (s) => POT * s.round;

/** `n` prompts nobody has seen tonight; starts over when they run out. */
function draw(s, key, list, n, rng) {
  let left = list.map((_, i) => i).filter((i) => !s.used[key].includes(i));
  if (left.length < n) { s.used[key] = []; left = list.map((_, i) => i); }
  const got = shuffle(left, rng).slice(0, n);
  s.used[key].push(...got);
  return got.map((i) => list[i]);
}

/** Who meets whom: a ring when everyone writes two, else pairs (and one trio). */
function pairUp(ids, rng) {
  const r = shuffle(ids, rng);
  if (r.length > 2 && r.length <= TWO_EACH_UP_TO) return shuffle(r.map((p, i) => shuffle([p, r[(i + 1) % r.length]], rng)), rng);
  const out = [];
  for (let i = 0; i + 1 < r.length; i += 2) out.push([r[i], r[i + 1]]);
  if (r.length % 2) out[out.length - 1].push(r[r.length - 1]);
  return out;
}

export function startGame({ players, settings, prev = null, rng = Math.random }) {
  if (players.length < MIN_PLAYERS) return fail(null, `Hairball needs at least ${MIN_PLAYERS} players.`);
  if (players.length > MAX_PLAYERS) return fail(null, `At most ${MAX_PLAYERS} players.`);
  const s = {
    phase: 'write', // write | vote | result | over
    players: players.map(({ id, name }) => ({ id, name })),
    settings: { ...settings },
    gameNo: (prev?.gameNo || 0) + 1,
    used: clone(prev?.used || { duel: [], final: [] }),
    round: 0,
    rounds: settings.rounds + 1, // and the final
    step: 0, // goes up with every phase, so a late tap can't land on the next one
    duels: [], // {prompt, by: [pid], answers: {pid: text}}
    at: -1,
    choices: [], // the duel being voted on: {text, by: [pid], votes: [pid], points}
    sweep: false,
    gone: [],
    scores: Object.fromEntries(players.map((p) => [p.id, 0])),
    wins: Object.fromEntries(players.map((p) => [p.id, prev?.wins?.[p.id] || 0])),
    champions: [],
    seq: prev?.seq || 0,
  };
  return { ok: true, state: newRound(s, rng) };
}

function newRound(s, rng) {
  s.round++;
  s.at = -1;
  s.choices = [];
  const ids = here(s).length >= 2 ? here(s) : s.players.map((p) => p.id);
  const groups = isFinal(s) ? [shuffle(ids, rng)] : pairUp(ids, rng);
  const prompts = isFinal(s) ? draw(s, 'final', FINALS, 1, rng) : draw(s, 'duel', PROMPTS, groups.length, rng);
  s.duels = groups.map((by, i) => ({ prompt: prompts[i], by, answers: {} }));
  return enter(s, 'write');
}

const todo = (s, pid) => s.duels.flatMap((d, i) => (d.by.includes(pid) && d.answers[pid] === undefined ? [i] : []));
const voted = (s, pid) => s.choices.some((c) => c.votes.includes(pid));
// Duel writers sit their own vote out. In the final everyone votes, as long as
// there is an answer that isn't theirs.
const mayVote = (s, pid) => (isFinal(s) ? s.choices.some((c) => !c.by.includes(pid)) : !s.duels[s.at].by.includes(pid));
export function waitingOn(s) {
  if (s.phase === 'write') return here(s).filter((p) => todo(s, p).length);
  if (s.phase === 'vote') return here(s).filter((p) => mayVote(s, p) && !voted(s, p));
  return [];
}
/** Most people are in: whoever is done may move the room on. */
export const canMoveOn = (s, pid) => {
  const w = waitingOn(s);
  return w.length > 0 && !w.includes(pid) && w.length * 2 < here(s).length;
};
export const pending = (s) => { const a = waitingOn(s); return a.length ? { kind: s.phase, actors: a } : null; };

/** The next prompt somebody answered, or null when the round is through. */
function openNext(s) {
  for (let i = s.at + 1; i < s.duels.length; i++) {
    const d = s.duels[i];
    const list = [];
    for (const pid of d.by) {
      if (d.answers[pid] === undefined) continue;
      const twin = list.find((c) => same(c.text) === same(d.answers[pid]));
      if (twin) twin.by.push(pid);
      else list.push({ text: d.answers[pid], by: [pid], votes: [], points: 0 });
    }
    if (!list.length) continue;
    s.at = i;
    s.choices = list;
    s.sweep = false;
    if (list.length === 1) return score(s); // nothing to choose between
    return settle(enter(s, 'vote'));
  }
  return null;
}

function score(s) {
  const cast = s.choices.reduce((n, c) => n + c.votes.length, 0);
  const P = pot(s);
  s.sweep = false;
  if (s.choices.length === 1) {
    // Nobody to beat: half the pot. The same answer twice is a jinx, and worth nothing.
    s.choices[0].points = s.choices[0].by.length > 1 ? 0 : P / 2;
  } else {
    for (const c of s.choices) {
      c.points = Math.round(P * (cast ? c.votes.length / cast : 1 / s.choices.length));
      if (cast > 1 && c.votes.length === cast) { c.points += P / 4; s.sweep = true; }
    }
  }
  for (const c of s.choices) for (const p of c.by) s.scores[p] += c.points;
  return enter(s, 'result');
}

function finish(s) {
  const best = Math.max(...Object.values(s.scores));
  s.champions = best > 0 ? s.players.map((p) => p.id).filter((p) => s.scores[p] === best) : [];
  for (const p of s.champions) s.wins[p] = (s.wins[p] || 0) + 1;
  return enter(s, 'over');
}
const onward = (s, rng) => openNext(s) || (isFinal(s) ? finish(s) : newRound(s, rng));
const advance = (s, rng = Math.random) => (s.phase === 'write' ? onward(s, rng) : s.phase === 'vote' ? score(s) : s);
const settle = (s) => (pending(s) ? s : advance(s));

/** From a result: the next pair, the next round, or the final scores. */
export function next(state, rng = Math.random) {
  if (state.phase !== 'result') return fail(state, 'Not yet.');
  return { ok: true, state: onward(clone(state), rng) };
}

export function act(state, pid, a) {
  if (!state.players.some((p) => p.id === pid)) return fail(state, 'You’re not in this game.');
  if (a.step !== state.step) return fail(state, 'The room has already moved on.');
  if (state.phase !== 'write' && state.phase !== 'vote') return fail(state, 'Hang on for the next one.');
  const s = clone(state);
  s.gone = s.gone.filter((p) => p !== pid); // they're back
  if (a.type === 'moveOn') {
    if (!canMoveOn(state, pid)) return fail(state, 'Wait until most people are done.');
    return { ok: true, state: advance(s) };
  }
  if (a.type === 'answer' && s.phase === 'write') {
    if (!todo(s, pid).includes(a.duel)) return fail(state, 'You’ve already answered that one.');
    const t = tidy(a.text);
    if (!t) return fail(state, 'Write something first.');
    s.duels[a.duel].answers[pid] = t;
    return { ok: true, state: settle(event(s, { type: 'in', pid })) };
  }
  if (a.type === 'vote' && s.phase === 'vote') {
    const c = s.choices[a.choice];
    if (!c) return fail(state, 'Pick one of the answers.');
    if (!mayVote(s, pid)) return fail(state, 'You wrote one of these, so sit this vote out.');
    if (c.by.includes(pid)) return fail(state, 'That one’s yours. Pick another.');
    if (voted(s, pid)) return fail(state, 'You’ve already voted.');
    c.votes.push(pid);
    return { ok: true, state: settle(event(s, { type: 'in', pid })) };
  }
  return fail(state, 'That didn’t work.');
}

export const timeout = (state) => (pending(state) ? advance(clone(state)) : state);
export function leave(state, pid) {
  const s = clone(state);
  if (!s.gone.includes(pid)) s.gone.push(pid);
  return s.phase === 'write' || s.phase === 'vote' ? settle(event(s, { type: 'left', pid })) : s;
}

/** What everyone sees. Who wrote what, and the votes, only with the result. */
export function publicView(s) {
  const shown = s.phase === 'result';
  const waiting = waitingOn(s);
  const gain = (pid) => (shown ? s.choices.find((c) => c.by.includes(pid))?.points || 0 : 0);
  const isIn = (pid) => (s.phase === 'write' ? s.duels.some((d) => d.by.includes(pid)) && !waiting.includes(pid) : s.phase === 'vote' && voted(s, pid));
  return {
    phase: s.phase,
    settings: s.settings,
    gameNo: s.gameNo,
    step: s.step,
    round: s.round,
    rounds: s.rounds,
    final: isFinal(s),
    pot: pot(s),
    duel: s.at + 1,
    duels: s.duels.length,
    // In the final everyone has the same prompt, so the TV can show it early.
    prompt: s.phase === 'over' ? null : s.at >= 0 ? s.duels[s.at].prompt : isFinal(s) ? s.duels[0].prompt : null,
    choices: s.phase === 'over' ? [] : s.choices.map((c) => (shown ? { text: c.text, by: c.by, votes: c.votes, points: c.points } : { text: c.text })),
    sweep: shown && s.sweep,
    last: shown && isFinal(s),
    players: s.players.map((p) => ({ id: p.id, name: p.name, bot: null, score: s.scores[p.id], gain: gain(p.id), wins: s.wins[p.id] || 0, in: isIn(p.id), gone: s.gone.includes(p.id) })),
    waiting,
    champions: s.champions,
    seq: s.seq,
    lastEvent: s.lastEvent,
  };
}
export function playerView(s, pid) {
  const vote = s.choices.findIndex((c) => c.votes.includes(pid));
  const mine = s.duels.filter((d) => d.by.includes(pid));
  return {
    you: pid,
    todo: s.phase === 'write' ? todo(s, pid).map((i) => ({ duel: i, prompt: s.duels[i].prompt })) : [],
    mine: s.phase === 'write' ? mine.filter((d) => d.answers[pid] !== undefined).map((d) => ({ prompt: d.prompt, text: d.answers[pid] })) : [],
    own: s.choices.findIndex((c) => c.by.includes(pid)),
    mayVote: s.phase === 'vote' && mayVote(s, pid),
    vote: vote < 0 ? null : vote,
    canMoveOn: canMoveOn(s, pid),
  };
}
