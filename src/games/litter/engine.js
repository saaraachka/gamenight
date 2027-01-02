// Letter Litter. Pure: no DOM, no network.
//
// A race. Everyone builds their own crossword out of their own tiles, all at
// once. When every tile you have is in it, you `draw`: everybody gets one more
// from the pile. When the pile can't go round any more, the first to use up
// everything wins.
import { wordsReady, isWord } from '../../core/words/index.js';
import { key, runs, inOnePiece } from '../../core/words/grid.js';

export const MIN_PLAYERS = 1;
export const MAX_PLAYERS = 8;
/** How many of each letter in 140. */
export const SUPPLY = { A: 12, B: 3, C: 3, D: 6, E: 18, F: 3, G: 4, H: 3, I: 12, J: 2, K: 2, L: 5, M: 3, N: 8, O: 11, P: 3, Q: 1, R: 9, S: 6, T: 9, U: 6, V: 3, W: 3, X: 1, Y: 3, Z: 1 };
export const EDGE = 60; // squares from the middle, each way

const clone = (s) => JSON.parse(JSON.stringify(s));
const fail = (state, error) => ({ ok: false, state, error });
const event = (s, e) => { s.seq++; s.lastEvent = { ...e, seq: s.seq }; return s; };

export function startGame({ players, settings, prev = null, rng = Math.random }) {
  if (!wordsReady()) return fail(null, 'The word list is still loading. Try again in a moment.');
  if (players.length < MIN_PLAYERS) return fail(null, 'Letter Litter needs a player.');
  if (players.length > MAX_PLAYERS) return fail(null, `At most ${MAX_PLAYERS} players.`);
  const { hand, more } = settings;
  const letters = supply(players.length * (hand + more), rng);
  const s = {
    phase: 'play', // play | over
    players: players.map(({ id, name, bot }) => ({ id, name, bot: bot || null })),
    settings: { ...settings },
    gameNo: (prev?.gameNo || 0) + 1,
    tiles: Object.fromEntries(letters.map((l, i) => [i, l])),
    pile: letters.map((_, i) => i),
    hands: {}, // pid -> [tile ids]
    at: {}, // pid -> {tile id: [x, y]}
    thinks: Object.fromEntries(players.map((p) => [p.id, 0])),
    wins: Object.fromEntries(players.map((p) => [p.id, prev?.wins?.[p.id] || 0])),
    champions: [],
    timeUp: false,
    seq: prev?.seq || 0,
  };
  for (const p of s.players) { s.hands[p.id] = s.pile.splice(0, hand); s.at[p.id] = {}; }
  return { ok: true, state: event(s, { type: 'deal' }) };
}

/** n letters in the usual mix, with enough vowels to go round. */
export function supply(n, rng) {
  const out = [];
  while (out.length < n) {
    const bag = Object.entries(SUPPLY).flatMap(([l, c]) => Array(c).fill(l));
    for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]]; }
    out.push(...bag.slice(0, n - out.length));
  }
  return out;
}

export const gridOf = (s, pid) => new Map(Object.entries(s.at[pid]).map(([id, [x, y]]) => [key(x, y), s.tiles[id]]));

/** Everyone builds at once. Whoever thought least lately goes first (that's for the bots). */
export const pending = (s) => (s.phase === 'play' ? { kind: 'build', actors: s.players.map((p) => p.id).sort((a, b) => s.thinks[a] - s.thinks[b]) } : null);

/** What's still wrong with a crossword, or null: {error, bad: [[x, y]]}. */
export function problem(grid, left = 0) {
  if (left) return { error: left === 1 ? 'You still have a tile to use.' : `You still have ${left} tiles to use.`, bad: [] };
  const words = runs(grid);
  const wrong = words.filter((w) => !isWord(w.word));
  if (wrong.length) {
    const names = [...new Set(wrong.map((w) => w.word))];
    return { error: names.length === 1 ? `${names[0]} isn’t in the word list.` : `${names.slice(0, 3).join(', ')}${names.length > 3 ? '…' : ''} aren’t in the word list.`, bad: wrong.flatMap((w) => w.cells) };
  }
  if (!inOnePiece(grid) || (grid.size === 1)) return { error: 'All your words have to join up.', bad: [] };
  return null;
}

/** Keep only squares that make sense: your tiles, one to a square. */
function settle(s, pid, at) {
  const mine = new Set(s.hands[pid].map(String));
  const seen = new Set();
  const out = {};
  for (const [id, [x, y]] of Object.entries(at || {})) {
    if (!mine.has(id) || seen.has(key(x, y))) continue;
    seen.add(key(x, y));
    out[id] = [x, y];
  }
  return out;
}

/**
 *   {type: 'layout', at}       where my tiles are now (for everyone watching)
 *   {type: 'draw', at}         all used: everybody takes one (or I've won)
 *   {type: 'swap', tile, at}   put one back, take three
 */
export function act(state, pid, a) {
  if (!state.players.some((p) => p.id === pid)) return fail(state, 'You’re not in this game.');
  if (state.phase !== 'play') return fail(state, 'This game is over.');
  const s = clone(state);
  if (a.at) s.at[pid] = settle(s, pid, a.at);
  if (a.type === 'think') { s.thinks[pid]++; return { ok: true, state: s }; } // a bot; never from a phone
  if (a.bot) s.thinks[pid]++;
  if (a.type === 'layout') return { ok: true, state: s };
  if (a.type === 'draw') {
    const left = s.hands[pid].length - Object.keys(s.at[pid]).length;
    const why = problem(gridOf(s, pid), left);
    if (why) return fail(state, why.error);
    if (s.pile.length < s.players.length) return { ok: true, state: finish(s, [pid], { pid }) };
    for (const p of s.players) s.hands[p.id].push(s.pile.shift());
    return { ok: true, state: event(s, { type: 'draw', pid }) };
  }
  if (a.type === 'swap') {
    const tile = s.hands[pid].find((id) => String(id) === String(a.tile));
    if (tile === undefined) return fail(state, 'You don’t have that tile.');
    if (s.pile.length < 3) return fail(state, 'There aren’t three tiles left to take.');
    s.hands[pid] = [...s.hands[pid].filter((id) => id !== tile), ...s.pile.splice(0, 3)];
    delete s.at[pid][tile];
    s.pile.splice(Math.floor((a.r ?? Math.random()) * (s.pile.length + 1)), 0, tile);
    return { ok: true, state: event(s, { type: 'swap', pid }) };
  }
  return fail(state, 'That didn’t work.');
}

const unused = (s, pid) => s.hands[pid].length - Object.keys(s.at[pid]).length;

function finish(s, champions, e) {
  s.phase = 'over';
  s.champions = champions;
  for (const p of champions) s.wins[p]++;
  return event(s, { type: 'over', ...e });
}

/** The time limit: fewest loose tiles wins. */
export function timeout(state) {
  if (state.phase !== 'play') return state;
  const s = clone(state);
  s.timeUp = true;
  const best = Math.min(...s.players.map((p) => unused(s, p.id)));
  return finish(s, s.players.map((p) => p.id).filter((p) => unused(s, p) === best), {});
}

export function publicView(s) {
  return {
    phase: s.phase,
    settings: s.settings,
    gameNo: s.gameNo,
    pile: s.pile.length,
    lastLap: s.pile.length < s.players.length, // the next to finish wins
    players: s.players.map((p) => ({
      ...p, wins: s.wins[p.id] || 0, tiles: s.hands[p.id].length, left: unused(s, p.id),
      grid: Object.entries(s.at[p.id]).map(([id, [x, y]]) => [x, y, s.tiles[id]]),
    })),
    champions: s.champions,
    timeUp: s.timeUp,
    seq: s.seq,
    lastEvent: s.lastEvent,
  };
}
export const playerView = (s, pid) => ({ you: pid, hand: (s.hands[pid] || []).map((id) => ({ id: String(id), l: s.tiles[id] })), at: s.at[pid] || {} });
