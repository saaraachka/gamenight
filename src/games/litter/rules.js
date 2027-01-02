// Letter Litter's rules side of the Game Night plugin (pure).
import { placesBy } from '../../core/night.js';
import { loadWords, wordsReady } from '../../core/words/index.js';
import { startGame, act, timeout, pending, publicView, playerView, MIN_PLAYERS, MAX_PLAYERS, EDGE } from './engine.js';
import { chooseBotAction } from './bot.js';
import { tableCues, phoneCues, mustAct } from './cues.js';

const PACE = { slow: 22000, medium: 13000, fast: 7000 };

function cleanAt(at) {
  if (!at || typeof at !== 'object' || Array.isArray(at)) return null;
  const out = {};
  const entries = Object.entries(at);
  if (entries.length > 200) return null;
  for (const [id, p] of entries) {
    if (!/^\d{1,4}$/.test(id) || !Array.isArray(p) || p.length !== 2 || !p.every((n) => Number.isInteger(n) && Math.abs(n) <= EDGE)) return null;
    out[id] = [p[0], p[1]];
  }
  return out;
}

export default {
  id: 'litter',
  kind: 'words',
  name: 'Letter Litter',
  blurb: 'A race. Turn your own tiles into a crossword, then make everyone draw another.',
  players: { min: MIN_PLAYERS, max: MAX_PLAYERS, best: '2–6' },
  theme: { felt: '#5b4a1e' },
  botNames: ['Robo Scratch', 'Robo Tabby', 'Robo Socks', 'Robo Pepper', 'Robo Mittens', 'Robo Biscuit'],
  options: [
    { key: 'hand', label: 'Starting tiles', choices: [[11, '11'], [15, '15'], [21, '21']], default: 15 },
    { key: 'more', label: 'Tiles to draw', help: 'For each player, on top of the ones you start with.', choices: [[5, '5'], [10, '10'], [15, '15'], [25, '25']], default: 10 },
    { key: 'pace', label: 'Bots', help: 'How fast they build.', choices: [['slow', 'Slow'], ['medium', 'Medium'], ['fast', 'Fast']], default: 'slow' },
    { key: 'timer', label: 'Time limit', help: 'Runs out: fewest loose tiles wins.', choices: [[0, 'Off'], [300, '5 min'], [600, '10 min'], [900, '15 min']], default: 0 },
  ],
  again: { label: 'Play again', waiting: 'to start a new game' },
  prepare: loadWords,
  ready: wordsReady,
  start: startGame,
  pending,
  act,
  timeout,
  isOver: (s) => s.phase === 'over',
  rename: (s, pid, name) => ({ ...s, players: s.players.map((p) => (p.id === pid ? { ...p, name } : p)) }),
  clockKey: (s) => `${s.gameNo}`,
  sanitize(a) {
    if (!a || typeof a !== 'object') return null;
    const at = cleanAt(a.at);
    if (!at) return null;
    if (a.type === 'layout' || a.type === 'draw') return { type: a.type, at };
    if (a.type === 'swap' && /^\d{1,4}$/.test(a.tile)) return { type: 'swap', tile: a.tile, at };
    return null;
  },
  bot: (s, pid) => chooseBotAction(s, pid),
  // Everyone plays at once, so a phone moving a tile mustn't make the bots start over.
  botKey: (s) => `${s.gameNo}-${Object.values(s.thinks).reduce((a, b) => a + b, 0)}`,
  botDelay: (s) => PACE[s.settings.pace] / Math.max(1, s.players.filter((p) => p.bot).length),
  publicView,
  privateView: playerView,
  cues: { table: tableCues, phone: phoneCues },
  mustAct,
  /** The winner, then whoever had fewest loose tiles. */
  places: (pub) => placesBy(pub.players, (p) => (pub.champions.includes(p.id) ? 1 : -p.left)),
  tally(pub, pid) {
    const n = pub?.players?.find((x) => x.id === pid)?.wins;
    return n ? `won ×${n}` : '';
  },
};
