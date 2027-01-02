// Anagrams. Pure: no DOM, no network.
//
// Everyone gets the same letters and the same minute, and finds as many words
// in them as they can (`play`). Then everybody's words are shown with the good
// ones nobody saw (`reveal`), and the next letters come. After the last round
// the totals decide it (`over`).
import { wordsReady, wordsFrom, isWord, isCommon, commonWords, canSpell } from '../../core/words/index.js';

export const MIN_PLAYERS = 1;
export const MAX_PLAYERS = 16;
/** "Get ready" before the letters show, and a moment at the end for words still on their way. */
export const LEAD = 3;
export const GRACE = 1.5;
export const POINTS = { 3: 100, 4: 300, 5: 700, 6: 1500, 7: 2500 };
export const pointsFor = (w) => POINTS[w.length] || 0;
const total = (list) => list.reduce((n, w) => n + pointsFor(w), 0);
const byWorth = (a, b) => b.length - a.length || (a < b ? -1 : 1);

const clone = (s) => JSON.parse(JSON.stringify(s));
const fail = (state, error) => ({ ok: false, state, error });
const event = (s, e) => { s.seq++; s.lastEvent = { ...e, seq: s.seq }; return s; };
const shuffled = (list, rng) => {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};

export function startGame({ players, settings, prev = null, rng = Math.random }) {
  if (!wordsReady()) return fail(null, 'The word list is still loading. Try again in a moment.');
  if (players.length < MIN_PLAYERS) return fail(null, 'Anagrams needs a player.');
  if (players.length > MAX_PLAYERS) return fail(null, `At most ${MAX_PLAYERS} players.`);
  const s = {
    phase: 'play', // play | reveal | over
    players: players.map(({ id, name, bot }) => ({ id, name, bot: bot || null })),
    settings: { ...settings },
    gameNo: (prev?.gameNo || 0) + 1,
    roundNo: 0,
    letters: [],
    used: (prev?.used || []).slice(-60), // words the letters came from, so they don't come round again
    found: {}, // pid -> [words] this round
    scores: Object.fromEntries(players.map((p) => [p.id, 0])),
    wins: Object.fromEntries(players.map((p) => [p.id, prev?.wins?.[p.id] || 0])),
    champions: [],
    missed: [],
    moves: 0,
    seq: prev?.seq || 0,
  };
  return { ok: true, state: deal(s, rng) };
}

/** Letters that spell one everyday word and plenty of shorter ones. */
export function pickLetters(n, used, rng) {
  const pool = commonWords().filter((w) => w.length === n && !used.includes(w));
  let best = null;
  for (let i = 0; i < 40; i++) {
    const w = pool[Math.floor(rng() * pool.length)];
    const many = wordsFrom(w).filter(isCommon).length;
    if (!best || many > best.many) best = { w, many };
    if (many >= (n === 7 ? 40 : 22)) break;
  }
  let letters;
  do letters = shuffled([...best.w.toUpperCase()], rng); while (isWord(letters.join('')));
  return { word: best.w, letters };
}

function deal(s, rng) {
  const { word, letters } = pickLetters(s.settings.letters, s.used, rng);
  s.used.push(word);
  s.letters = letters;
  s.roundNo++;
  s.phase = 'play';
  s.found = Object.fromEntries(s.players.map((p) => [p.id, []]));
  s.missed = [];
  return event(s, { type: 'deal', round: s.roundNo });
}

/** The same bots aren't always next: whoever has found least goes first. */
export const pending = (s) => (s.phase === 'play' ? { kind: 'find', actors: s.players.map((p) => p.id).sort((a, b) => s.found[a].length - s.found[b].length) } : null);

/** {type: 'words', words}: everything this player has found so far this round. */
export function act(state, pid, a) {
  if (!state.players.some((p) => p.id === pid)) return fail(state, 'You’re not in this game.');
  if (a.type === 'think') return { ok: true, state: { ...state, moves: state.moves + 1 } }; // a bot drew a blank
  if (a.round !== undefined && a.round !== state.roundNo) return fail(state, 'That round is over.');
  if (state.phase !== 'play') return fail(state, 'Time’s up.');
  const mine = state.found[pid];
  const fresh = [...new Set(a.words)].filter((w) => !mine.includes(w) && w.length >= 3 && canSpell(w, state.letters) && isWord(w));
  const s = clone(state);
  s.moves++;
  s.found[pid] = [...mine, ...fresh];
  return { ok: true, state: s };
}

/** Time's up. */
export function timeout(state) {
  if (state.phase !== 'play') return state;
  const s = clone(state);
  const seen = new Set(Object.values(s.found).flat());
  s.missed = wordsFrom(s.letters, 4).filter((w) => isCommon(w) && !seen.has(w)).slice(0, 8);
  for (const p of s.players) { s.found[p.id].sort(byWorth); s.scores[p.id] += total(s.found[p.id]); }
  s.phase = 'reveal';
  if (s.roundNo < s.settings.rounds) return event(s, { type: 'reveal' });
  const best = Math.max(...Object.values(s.scores));
  s.champions = s.players.map((p) => p.id).filter((p) => s.scores[p] === best);
  for (const p of s.champions) s.wins[p]++;
  s.phase = 'over';
  return event(s, { type: 'over' });
}

export function next(state, rng = Math.random) {
  if (state.phase !== 'reveal') return fail(state, 'Not yet.');
  if (!wordsReady()) return fail(state, 'The word list is still loading. Try again in a moment.');
  return { ok: true, state: deal(clone(state), rng) };
}

/** Someone new, in the middle: they start from nothing. */
export function join(state, { id, name }) {
  const s = clone(state);
  s.players.push({ id, name, bot: null });
  s.found[id] = [];
  s.scores[id] = 0;
  s.wins[id] = 0;
  return s;
}

/** Bots find everyday words, mostly short ones. */
export function chooseBotAction(s, pid, rng = Math.random) {
  const all = wordsFrom(s.letters).filter((w) => isCommon(w) && !s.found[pid].includes(w));
  if (!all.length || rng() < 0.25) return { type: 'think' };
  const ease = all.map((w) => 1 / (w.length - 2) ** 1.6);
  let r = rng() * ease.reduce((a, b) => a + b, 0);
  const i = ease.findIndex((e) => (r -= e) <= 0);
  return { type: 'words', words: [all[Math.max(0, i)]] };
}

/** Counts while you play; the words themselves only when time's up. */
export function publicView(s) {
  const done = s.phase !== 'play';
  return {
    phase: s.phase,
    settings: s.settings,
    gameNo: s.gameNo,
    roundNo: s.roundNo,
    roundsTotal: s.settings.rounds,
    letters: s.letters,
    players: s.players.map((p) => {
      const got = total(s.found[p.id]);
      return { ...p, count: s.found[p.id].length, round: got, score: done ? s.scores[p.id] : s.scores[p.id] + got, wins: s.wins[p.id] || 0 };
    }),
    found: done ? s.found : null,
    missed: s.missed,
    champions: s.champions,
    seq: s.seq,
    lastEvent: s.lastEvent,
  };
}
export const playerView = (s, pid) => ({ you: pid, mine: s.found[pid] || [] });
