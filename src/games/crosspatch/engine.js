// Crosspatch. Pure: no DOM, no network.
//
// Players take turns adding a word to one shared crossword. The game ends when
// someone is out of tiles with the bag empty, or when everybody has passed or
// swapped twice running. Tiles you're left with come off your score, and go to
// whoever went out.
import { wordsReady, isWord } from '../../core/words/index.js';
import { key } from '../../core/words/grid.js';
import { TILES, RACK, measure, pointsOf } from './board.js';

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 4;

const clone = (s) => JSON.parse(JSON.stringify(s));
const fail = (state, error) => ({ ok: false, state, error });
const event = (s, e) => { s.seq++; s.lastEvent = { ...e, seq: s.seq }; return s; };
function shuffle(a, rng) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

export function startGame({ players, settings, prev = null, rng = Math.random }) {
  if (!wordsReady()) return fail(null, 'The word list is still loading. Try again in a moment.');
  if (players.length < MIN_PLAYERS) return fail(null, `Crosspatch needs at least ${MIN_PLAYERS} players.`);
  if (players.length > MAX_PLAYERS) return fail(null, `At most ${MAX_PLAYERS} players.`);
  const letters = Object.entries(TILES).flatMap(([l, [n]]) => Array(n).fill(l));
  const bag = shuffle(letters.map((_, i) => i), rng);
  const gameNo = (prev?.gameNo || 0) + 1;
  const first = prev?.first ? (prev.players.findIndex((p) => p.id === prev.first) + 1) % players.length : Math.floor(rng() * players.length);
  const s = {
    phase: 'playing', // playing | over
    players: players.map(({ id, name, bot }) => ({ id, name, bot: bot || null })),
    settings: { ...settings },
    gameNo,
    letters, // tile id -> letter
    bag,
    racks: {},
    board: {}, // "x,y" -> {l, blank}
    turn: players[first].id,
    first: players[first].id,
    turnNo: 1,
    idle: 0, // passes and swaps in a row
    scores: Object.fromEntries(players.map((p) => [p.id, 0])),
    wins: Object.fromEntries(players.map((p) => [p.id, prev?.wins?.[p.id] || 0])),
    log: [], // {pid, type, word?, score?, n?}
    last: null, // the squares of the latest play
    champions: [],
    ending: null, // {out: pid|null, left: {pid: points}}
    seq: prev?.seq || 0,
  };
  for (const p of s.players) s.racks[p.id] = s.bag.splice(0, RACK);
  return { ok: true, state: event(s, { type: 'deal' }) };
}

export const pending = (s) => (s.phase === 'playing' ? { kind: 'turn', actors: [s.turn] } : null);

const listed = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]);

/**
 *   {type: 'play', tiles: [{id, x, y, as?}]}   `as` is the letter a blank stands for
 *   {type: 'swap', ids}                        needs a full rack's worth in the bag
 *   {type: 'pass'}
 */
export function act(state, pid, a) {
  if (!state.racks[pid]) return fail(state, 'You’re not in this game.');
  if (state.phase !== 'playing') return fail(state, 'This game is over.');
  if (state.turn !== pid) return fail(state, 'It’s not your turn yet.');
  const rack = state.racks[pid];

  if (a.type === 'play') {
    const ids = a.tiles.map((t) => t.id);
    if (new Set(ids).size !== ids.length || ids.some((id) => !rack.includes(id))) return fail(state, 'You don’t have those tiles.');
    const put = a.tiles.map((t) => {
      const l = state.letters[t.id];
      return { x: t.x, y: t.y, l: l === '?' ? t.as : l, blank: l === '?' };
    });
    if (put.some((p) => !p.l)) return fail(state, 'Pick a letter for the blank.');
    const m = measure(state.board, put);
    if (m.error) return fail(state, m.error);
    const wrong = [...new Set(m.words.map((w) => w.word).filter((w) => !isWord(w)))];
    if (wrong.length) return fail(state, `${listed(wrong)} ${wrong.length > 1 ? 'aren’t' : 'isn’t'} in the word list.`);
    const s = clone(state);
    for (const p of put) s.board[key(p.x, p.y)] = { l: p.l, blank: p.blank };
    s.racks[pid] = [...rack.filter((id) => !ids.includes(id)), ...s.bag.splice(0, ids.length)];
    s.scores[pid] += m.score;
    s.idle = 0;
    s.last = put.map((p) => [p.x, p.y]);
    const best = m.words[0].word;
    s.log.push({ pid, type: 'play', word: best, score: m.score, all: m.all });
    event(s, { type: 'play', pid, word: best, score: m.score, all: m.all, big: m.score >= 35 });
    return { ok: true, state: s.racks[pid].length ? advance(s) : finish(s, pid) };
  }
  if (a.type === 'swap') {
    if (state.bag.length < RACK) return fail(state, `You can only swap while the bag has ${RACK} tiles or more.`);
    if (!a.ids.length || new Set(a.ids).size !== a.ids.length || a.ids.some((id) => !rack.includes(id))) return fail(state, 'Pick the tiles you want to swap.');
    const s = clone(state);
    const fresh = s.bag.splice(0, a.ids.length);
    s.racks[pid] = [...rack.filter((id) => !a.ids.includes(id)), ...fresh];
    s.bag = shuffle([...s.bag, ...a.ids], a.rng || Math.random);
    s.log.push({ pid, type: 'swap', n: a.ids.length });
    s.idle++;
    event(s, { type: 'swap', pid, n: a.ids.length });
    return { ok: true, state: advance(s) };
  }
  if (a.type === 'pass') {
    const s = clone(state);
    s.log.push({ pid, type: 'pass' });
    s.idle++;
    event(s, { type: a.late ? 'timeout' : 'pass', pid });
    return { ok: true, state: advance(s) };
  }
  return fail(state, 'That didn’t work.');
}

function advance(s) {
  if (s.idle >= s.players.length * 2) return finish(s, null);
  const i = s.players.findIndex((p) => p.id === s.turn);
  s.turn = s.players[(i + 1) % s.players.length].id;
  s.turnNo++;
  return s;
}

function finish(s, out) {
  const left = Object.fromEntries(s.players.map((p) => [p.id, s.racks[p.id].reduce((n, id) => n + pointsOf(s.letters[id]), 0)]));
  for (const p of s.players) {
    s.scores[p.id] -= left[p.id];
    if (out && out !== p.id) s.scores[out] += left[p.id];
  }
  s.ending = { out, left };
  s.phase = 'over';
  s.turn = null;
  const best = Math.max(...Object.values(s.scores));
  s.champions = s.players.map((p) => p.id).filter((p) => s.scores[p] === best);
  for (const p of s.champions) s.wins[p]++;
  return event(s, { type: 'over', word: s.log.at(-1)?.word || null });
}

export const timeout = (s) => (s.phase === 'playing' ? act(s, s.turn, { type: 'pass', late: true }).state : s);

export function publicView(s) {
  return {
    phase: s.phase,
    settings: s.settings,
    gameNo: s.gameNo,
    players: s.players.map((p) => ({ ...p, score: s.scores[p.id], tiles: s.racks[p.id].length, wins: s.wins[p.id] || 0 })),
    board: s.board,
    bag: s.bag.length,
    turn: s.turn,
    turnNo: s.turnNo,
    last: s.last,
    log: s.log.slice(-8),
    champions: s.champions,
    ending: s.ending,
    seq: s.seq,
    lastEvent: s.lastEvent,
  };
}
export const playerView = (s, pid) => ({ you: pid, rack: (s.racks[pid] || []).map((id) => ({ id, l: s.letters[id] })) });
