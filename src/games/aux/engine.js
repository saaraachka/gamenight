// Pass the Aux: a party game about music taste. Pure: no DOM, no network.
//
// Each round: everyone finds a song for the prompt (`pick`), the room hears a
// clip of each without knowing whose it is (`listen`), votes (`vote`), then
// sees who picked what (`reveal`).
//   each vote for your song: 1 point    most votes of the round: 2 more
// The last round counts double. Same song twice: one entry, both score.
// Nobody waits on someone who dropped off, and anyone can join or come back
// at any point.

import { PROMPTS } from './prompts.js';

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 16;

const clone = (s) => JSON.parse(JSON.stringify(s));
const fail = (state, error) => ({ ok: false, state, error });
const event = (s, e) => { s.seq++; s.lastEvent = { ...e, seq: s.seq }; return s; };

// ------------------------------------------------------------------ songs

const HOSTS = /(^|\.)(itunes\.apple\.com|mzstatic\.com|dzcdn\.net)$/;
function link(u) {
  try {
    const x = new URL(String(u));
    return x.protocol === 'https:' && HOSTS.test(x.hostname) && x.href.length <= 600 ? x.href : '';
  } catch { return ''; }
}
const words = (t, n) => String(t ?? '').replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
/** A song as it travels: only known fields, and only links to the two music services. */
export function cleanSong(a) {
  if (!a || typeof a !== 'object') return null;
  const song = { id: words(a.id, 30), title: words(a.title, 90), artist: words(a.artist, 70), art: link(a.art), url: link(a.url) };
  return /^[ad]\d+$/.test(song.id) && song.title && song.url ? song : null;
}
const norm = (t) => t.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]/gu, '');
export const sameSong = (a, b) => a.id === b.id || (norm(a.title) === norm(b.title) && norm(a.artist) === norm(b.artist));

// ------------------------------------------------------------------ rounds

function shuffle(a, rng) {
  const r = a.slice();
  for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; }
  return r;
}
function seeded(seed) {
  let x = seed >>> 0 || 1;
  return () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
}

export function startGame({ players, settings, prev = null, rng = Math.random }) {
  if (players.length < MIN_PLAYERS) return fail(null, `Pass the Aux needs at least ${MIN_PLAYERS} players.`);
  if (players.length > MAX_PLAYERS) return fail(null, `At most ${MAX_PLAYERS} players.`);
  const total = settings.rounds;
  let used = prev?.used || [];
  const all = PROMPTS.map((_, i) => i);
  if (all.length - used.length < total) used = [];
  return { ok: true, state: ask({
    phase: 'pick', // pick | listen | vote | reveal | over
    players: players.map(({ id, name }) => ({ id, name })),
    settings: { ...settings },
    gameNo: (prev?.gameNo || 0) + 1,
    queue: shuffle(all.filter((i) => !used.includes(i)), rng).slice(0, total),
    used,
    no: 0,
    gone: [],
    scores: Object.fromEntries(players.map((p) => [p.id, 0])),
    wins: Object.fromEntries(players.map((p) => [p.id, prev?.wins?.[p.id] || 0])),
    champions: [],
    seed: Math.floor(rng() * 2 ** 31) || 1,
    seq: prev?.seq || 0,
  }) };
}

function ask(s) {
  s.phase = 'pick';
  s.prompt = s.queue[s.no];
  s.used = [...s.used, s.prompt];
  s.no++;
  s.picks = {}; // pid -> song
  s.songs = []; // {...song, by: [pid]}
  s.at = 0; // which one is playing
  s.votes = {}; // pid -> song index
  s.gains = {};
  s.best = []; // the round's winning songs
  return event(s, { type: 'ask' });
}

const isLast = (s) => s.no >= s.queue.length;
const here = (s) => s.players.map((p) => p.id).filter((p) => !s.gone.includes(p));
/** Who has something to do in this step: in a vote, anyone with a song to vote for. */
const able = (s) => (s.phase === 'pick' ? here(s) : s.phase === 'vote' ? here(s).filter((p) => s.songs.some((x) => !x.by.includes(p))) : []);
const doneMap = (s) => (s.phase === 'pick' ? s.picks : s.phase === 'vote' ? s.votes : {});
export const waitingOn = (s) => able(s).filter((p) => doneMap(s)[p] === undefined);
/** Most people are in: whoever is done may move the room on. */
export const canMoveOn = (s, pid) => doneMap(s)[pid] !== undefined && waitingOn(s).length > 0 && waitingOn(s).length * 2 < able(s).length;
export const pending = (s) => { const a = waitingOn(s); return a.length ? { kind: s.phase, actors: a } : null; };

function openListen(s) {
  const list = [];
  for (const [pid, song] of Object.entries(s.picks)) {
    const same = list.find((x) => sameSong(x, song));
    if (same) same.by.push(pid);
    else list.push({ ...song, by: [pid] });
  }
  s.songs = shuffle(list, seeded(s.seed + s.no * 7919));
  if (!s.songs.length) return reveal(s);
  s.phase = 'listen';
  s.at = 0;
  return event(s, { type: 'song' });
}
function openVote(s) {
  s.phase = 'vote';
  return waitingOn(s).length ? event(s, { type: 'vote' }) : reveal(s);
}
function reveal(s) {
  const k = isLast(s) ? 2 : 1;
  const count = s.songs.map((_, i) => Object.values(s.votes).filter((v) => v === i).length);
  const top = Math.max(0, ...count);
  s.best = top ? count.flatMap((n, i) => (n === top ? [i] : [])) : [];
  s.gains = Object.fromEntries(s.players.map((p) => [p.id, 0]));
  s.songs.forEach((x, i) => { for (const pid of x.by) s.gains[pid] = (count[i] + (s.best.includes(i) ? 2 : 0)) * k; });
  for (const [pid, n] of Object.entries(s.gains)) s.scores[pid] = (s.scores[pid] || 0) + n;
  s.phase = 'reveal';
  return event(s, { type: 'reveal' });
}
const advance = (s) => (s.phase === 'pick' ? openListen(s) : s.phase === 'vote' ? reveal(s) : s);
const settle = (s) => (pending(s) ? s : advance(s));

/** The host's Next: the next song, the vote, the next round or the final scores. */
export function next(state) {
  const s = clone(state);
  if (s.phase === 'listen') {
    if (s.at + 1 >= s.songs.length) return { ok: true, state: openVote(s) };
    s.at++;
    return { ok: true, state: event(s, { type: 'song' }) };
  }
  if (s.phase !== 'reveal') return fail(state, 'Not yet.');
  if (!isLast(s)) return { ok: true, state: ask(s) };
  const best = Math.max(...Object.values(s.scores));
  s.champions = s.players.map((p) => p.id).filter((p) => s.scores[p] === best);
  for (const p of s.champions) s.wins[p] = (s.wins[p] || 0) + 1;
  s.phase = 'over';
  return { ok: true, state: event(s, { type: 'over' }) };
}

// ------------------------------------------------------------------ moves

export function act(state, pid, a) {
  if (!state.players.some((p) => p.id === pid)) return fail(state, 'You’re not in this game.');
  if (a.no !== state.no || a.phase !== state.phase) return fail(state, 'The room has already moved on.');
  const s = clone(state);
  s.gone = s.gone.filter((p) => p !== pid);
  if (a.type === 'moveOn') {
    if (!canMoveOn(state, pid)) return fail(state, 'Wait until most people are done.');
    return { ok: true, state: advance(s) };
  }
  if (a.type === 'pick' && s.phase === 'pick') {
    s.picks[pid] = a.song; // picking again swaps it, until the last person is in
    return { ok: true, state: settle(event(s, { type: 'in', pid })) };
  }
  if (a.type === 'vote' && s.phase === 'vote') {
    if (s.votes[pid] !== undefined) return fail(state, 'You’ve already voted.');
    const x = s.songs[a.choice];
    if (!x) return fail(state, 'Pick one from the list.');
    if (x.by.includes(pid)) return fail(state, 'That one’s yours. Vote for someone else’s.');
    s.votes[pid] = a.choice;
    return { ok: true, state: settle(event(s, { type: 'in', pid })) };
  }
  return fail(state, 'That didn’t work.');
}

export const timeout = (state) => (pending(state) ? advance(clone(state)) : state);

// ------------------------------------------------------------------ coming and going

export function leave(state, pid) {
  const s = clone(state);
  if (!s.gone.includes(pid)) s.gone.push(pid);
  return s.phase === 'pick' || s.phase === 'vote' ? settle(event(s, { type: 'left', pid })) : s;
}
export function back(state, pid) {
  if (!state.gone.includes(pid)) return state;
  const s = clone(state);
  s.gone = s.gone.filter((p) => p !== pid);
  return event(s, { type: 'back', pid });
}
export function join(state, { id, name }) {
  if (state.players.some((p) => p.id === id)) return back(state, id);
  const s = clone(state);
  s.players.push({ id, name });
  s.scores[id] = 0;
  s.wins[id] = 0;
  return event(s, { type: 'back', pid: id });
}

// ------------------------------------------------------------------ views

/** What everyone sees. Songs appear as they play; whose they are, only at the reveal. */
export function publicView(s) {
  const shown = s.phase === 'reveal' || s.phase === 'over';
  const done = doneMap(s);
  const heard = s.phase === 'pick' ? [] : s.phase === 'listen' ? s.songs.slice(0, s.at + 1) : s.songs;
  return {
    phase: s.phase,
    settings: s.settings,
    gameNo: s.gameNo,
    no: s.no,
    total: s.queue.length,
    double: isLast(s),
    prompt: PROMPTS[s.prompt],
    at: s.at,
    count: s.phase === 'pick' ? 0 : s.songs.length,
    songs: heard.map(({ by, ...x }, i) => (shown ? { ...x, by, votes: Object.keys(s.votes).filter((p) => s.votes[p] === i), best: s.best.includes(i) } : x)),
    players: s.players.map((p) => ({ id: p.id, name: p.name, bot: null, score: s.scores[p.id] || 0, gain: shown ? s.gains[p.id] || 0 : 0, wins: s.wins[p.id] || 0, in: done[p.id] !== undefined, gone: s.gone.includes(p.id) })),
    waiting: waitingOn(s),
    champions: s.champions,
    seq: s.seq,
    lastEvent: s.lastEvent,
  };
}
export function playerView(s, pid) {
  // Where your own song comes up, once the order is set.
  const own = s.phase === 'pick' ? -1 : s.songs.findIndex((x) => x.by.includes(pid));
  return { you: pid, pick: s.picks[pid] ?? null, own, vote: s.votes[pid] ?? null, canMoveOn: canMoveOn(s, pid) };
}
