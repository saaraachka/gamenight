// Beadlock's rules. Pure apart from the clock, which tests can pass in.
//
// Everyone gets the same puzzle on their own board. A phone sends its whole
// board after every change; the host checks it bead by bead. Alone it's just
// the puzzle, with friends it's a race. There are no turns and no bots.

import { N, LETTERS, PIECES, cellsAt } from './pieces.js';
import { LEVELS, FREE, levelById } from './levels.js';

export const MAX_PLAYERS = 12;
const EMPTY = () => new Array(12).fill(null);

export function startPuzzle({ players, settings, prev = null, rng = Math.random, now = Date.now() }) {
  const solo = players.length === 1;
  const s = {
    phase: 'playing', // playing | over
    players: players.map(({ id, name }) => ({ id, name })),
    settings: { ...settings },
    puzzleNo: (prev?.puzzleNo || 0) + 1,
    level: null,
    played: prev?.played || [], // level ids already raced tonight
    boards: {}, // pid -> 12 placements, [o, x, y] or null
    result: {}, // pid -> {place, ms} | {out: 'gaveUp' | 'time' | 'left'}
    hints: {},
    wins: Object.fromEntries(players.map((p) => [p.id, prev?.wins?.[p.id] || 0])),
    startedAt: now,
    lastEvent: null,
    seq: prev?.seq || 0,
  };
  if (settings.mode === 'free') s.level = FREE.id;
  else {
    const last = levelById(prev?.level);
    // Alone, picking a puzzle from another set means carrying on in that set,
    // until the lobby's setting is changed.
    const tier = solo && last?.no && prev.settings.set === settings.set ? last.tier : settings.set;
    const set = LEVELS.filter((l) => l.tier === tier);
    if (solo) s.level = (set[last?.tier === tier ? last.no % set.length : 0]).id;
    else {
      let fresh = set.filter((l) => !s.played.includes(l.id));
      if (!fresh.length) {
        s.played = s.played.filter((id) => !set.some((l) => l.id === id));
        fresh = set.filter((l) => set.length < 2 || l.id !== prev?.level);
      }
      s.level = fresh[Math.floor(rng() * fresh.length)].id;
      s.played = [...s.played, s.level];
    }
  }
  for (const p of s.players) { s.boards[p.id] = EMPTY(); s.hints[p.id] = 0; }
  return event(s, { type: 'start' });
}

const event = (s, e) => ({ ...s, seq: s.seq + 1, lastEvent: { ...e, seq: s.seq + 1 } });
const fail = (state, error) => ({ ok: false, state, error });
const isIn = (s, pid) => s.players.some((p) => p.id === pid);
export const playing = (s) => s.players.filter((p) => !s.result[p.id]).map((p) => p.id);
/** Hints are always there on your own; in a race the room decides. */
export const hintsAllowed = (s) => s.players.length === 1 || s.settings.hints === true;

/** Sockets as numbers: a piece, 99 for no socket, -1 for open. Null when pieces overlap. */
export function gridOf(level, board) {
  const g = [...level.start].map((c) => (c === '#' ? 99 : c === '.' ? -1 : LETTERS.indexOf(c)));
  for (let i = 0; i < 12; i++) {
    const at = board?.[i];
    if (!at) continue;
    if (!level.loose.includes(LETTERS[i])) return null;
    const c = cellsAt(i, ...at);
    if (!c) return null;
    for (const j of c) {
      if (g[j] >= 0) return null;
      g[j] = i;
    }
  }
  return g;
}
const beadsOn = (board) => board.reduce((n, at, i) => n + (at ? PIECES[i].n : 0), 0);
export const toFill = (level) => [...level.start].filter((c) => c === '.').length;

export function act(s, pid, a, now = Date.now()) {
  if (s.phase !== 'playing') return fail(s, 'This puzzle is over.');
  if (!isIn(s, pid)) return fail(s, 'You’re not in this puzzle.');
  if (s.result[pid]) return fail(s, 'You’re done with this one.');
  const level = levelById(s.level);

  if (a.type === 'board') {
    if (a.level !== s.level || a.puzzleNo !== s.puzzleNo) return fail(s, 'That was for another puzzle.');
    const g = gridOf(level, a.board);
    if (!g) return fail(s, 'Those pieces don’t fit together.');
    if (a.hint && !hintsAllowed(s)) return fail(s, 'Hints are off in this race.');
    let n = { ...s, boards: { ...s.boards, [pid]: a.board }, hints: a.hint ? { ...s.hints, [pid]: s.hints[pid] + 1 } : s.hints };
    if (g.every((v) => v >= 0)) {
      const place = 1 + Object.values(n.result).filter((r) => r.place).length;
      n.result = { ...n.result, [pid]: { place, ms: Math.max(0, now - s.startedAt) } };
      if (place === 1 && n.players.length > 1) n.wins = { ...n.wins, [pid]: (n.wins[pid] || 0) + 1 };
      n = event(n, { type: place === 1 ? 'win' : 'finish', pid, place });
      n = settle(n);
    }
    return { ok: true, state: n };
  }

  if (a.type === 'giveUp') {
    if (s.players.length === 1) return fail(s, 'There’s no hurry on your own.');
    return { ok: true, state: stop(s, [pid], 'gaveUp') };
  }

  if (a.type === 'pick') {
    // Choosing a puzzle is for playing alone; a room gets one everybody starts together.
    if (s.players.length > 1) return fail(s, 'Only when you’re playing alone.');
    if (!LEVELS.some((l) => l.id === a.level)) return fail(s, 'No such puzzle.');
    return { ok: true, state: event({ ...s, level: a.level, puzzleNo: s.puzzleNo + 1, boards: { [pid]: EMPTY() }, hints: { [pid]: 0 }, startedAt: now }, { type: 'start' }) };
  }
  return fail(s, 'That move was not understood.');
}

/** People who stop without finishing. */
function stop(s, pids, out) {
  const result = { ...s.result };
  for (const pid of pids) result[pid] ||= { out };
  return settle(event({ ...s, result }, { type: out === 'time' ? 'timeUp' : 'gaveUp', ...(pids.length === 1 ? { pid: pids[0] } : {}) }));
}

/** Is the race over? */
function settle(s) {
  const solved = Object.values(s.result).some((r) => r.place);
  const over = !playing(s).length || (s.settings.finish === 'first' && solved);
  return over ? { ...s, phase: 'over' } : s;
}

export const timeout = (s) => (s.phase === 'playing' ? stop(s, playing(s), 'time') : s);
export const leave = (s, pid) => (s.phase === 'playing' && isIn(s, pid) && !s.result[pid] ? stop(s, [pid], 'left') : s);
export const pending = (s) => (s.phase === 'playing' ? { kind: 'solve', actors: playing(s) } : null);

/** The puzzle and how far along everyone is. Boards only once it's over. */
export function publicView(s) {
  const level = levelById(s.level);
  const over = s.phase === 'over';
  return {
    phase: s.phase,
    puzzleNo: s.puzzleNo,
    level: { id: level.id, tier: level.tier, name: level.name, start: level.start, loose: level.loose },
    total: toFill(level),
    race: s.players.length > 1,
    hintsOn: hintsAllowed(s),
    settings: s.settings,
    order: s.players.map((p) => p.id),
    players: s.players.map((p) => ({
      id: p.id, name: p.name, bot: null,
      filled: beadsOn(s.boards[p.id]),
      result: s.result[p.id] || null,
      hints: s.hints[p.id] || 0,
      wins: s.wins[p.id] || 0,
      board: over ? s.boards[p.id] : null,
    })),
    lastEvent: s.lastEvent,
  };
}

export const playerView = (s, pid) => ({ you: pid, board: s.boards[pid] || null });

/** A finished board as letters, for the results. */
export function lettersOf(level, board) {
  const g = gridOf(level, board);
  return g ? g.map((v) => (v === 99 ? '#' : v < 0 ? '.' : LETTERS[v])).join('') : level.start;
}
/** Boards that are the same by turning or mirroring share one key. */
export function solutionKey(letters) {
  const a = [...letters];
  const fx = (q) => q.map((_, i) => q[Math.floor(i / 11) * 11 + 10 - (i % 11)]);
  const fy = (q) => q.map((_, i) => q[(4 - Math.floor(i / 11)) * 11 + (i % 11)]);
  return [a, fx(a), fy(a), fx(fy(a))].map((q) => q.join('')).sort()[0];
}
export { N };
