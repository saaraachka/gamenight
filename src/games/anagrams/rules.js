// Anagrams' rules side of the Game Night plugin (pure).
import { placesBy } from '../../core/night.js';
import { loadWords, wordsReady } from '../../core/words/index.js';
import { startGame, next, act, join, timeout, pending, publicView, playerView, chooseBotAction, MIN_PLAYERS, MAX_PLAYERS, LEAD, GRACE } from './engine.js';
import { tableCues, phoneCues, mustAct } from './cues.js';

export default {
  id: 'anagrams',
  kind: 'words',
  name: 'Anagrams',
  blurb: 'Same letters, same minute. Find more words in them than anyone else.',
  players: { min: MIN_PLAYERS, max: MAX_PLAYERS, best: '2–8' },
  theme: { felt: '#2c3f7a' },
  botNames: ['Robo Ada', 'Robo Otto', 'Robo Hannah', 'Robo Bob', 'Robo Eve', 'Robo Anna'],
  options: [
    { key: 'letters', label: 'Letters', choices: [[6, '6'], [7, '7']], default: 6 },
    { key: 'time', label: 'Time', help: 'For each set of letters.', choices: [[30, '30s'], [60, '1 min'], [90, '90s'], [120, '2 min']], default: 60 },
    { key: 'rounds', label: 'Rounds', help: 'New letters every round. Highest total wins.', choices: [[1, '1'], [3, '3'], [5, '5']], default: 3 },
  ],
  interlude: { label: 'Next letters', waiting: 'to deal new letters', is: (pub) => pub?.phase === 'reveal', next: (s, rng) => next(s, rng) },
  again: { label: 'Play again', waiting: 'to start a new game' },
  prepare: loadWords,
  ready: wordsReady,
  start: startGame,
  join,
  pending,
  act,
  timeout,
  isOver: (s) => s.phase === 'over',
  rename: (s, pid, name) => ({ ...s, players: s.players.map((p) => (p.id === pid ? { ...p, name } : p)) }),
  stepSeconds: (s, p, settings) => settings.time + LEAD + GRACE,
  clockKey: (s) => `${s.gameNo}-${s.roundNo}`,
  sanitize(a) {
    if (a?.type !== 'words' || !Array.isArray(a.words) || a.words.length > 400) return null;
    return { type: 'words', round: Number(a.round), words: a.words.filter((w) => typeof w === 'string' && /^[a-z]{3,7}$/.test(w)) };
  },
  bot: (s, pid) => chooseBotAction(s, pid),
  // Everyone plays at once, so a word from a phone mustn't make the bots start over.
  botKey: (s) => `${s.gameNo}-${s.roundNo}-${s.players.reduce((n, p) => n + (p.bot ? s.found[p.id].length : 0), 0)}`,
  botDelay: (s) => Math.max(450, 5200 / Math.max(1, s.players.filter((p) => p.bot).length)),
  publicView,
  privateView: playerView,
  cues: { table: tableCues, phone: phoneCues },
  mustAct,
  places: (pub) => placesBy(pub.players, (p) => p.score),
  tally(pub, pid) {
    const n = pub?.players?.find((x) => x.id === pid)?.wins;
    return n ? `won ×${n}` : '';
  },
};
