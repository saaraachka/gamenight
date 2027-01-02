// Crosspatch's rules side of the Game Night plugin (pure).
import { placesBy } from '../../core/night.js';
import { loadWords, wordsReady } from '../../core/words/index.js';
import { startGame, act, timeout, pending, publicView, playerView, MIN_PLAYERS, MAX_PLAYERS } from './engine.js';
import { RACK, inside } from './board.js';
import { chooseBotAction } from './bot.js';
import { tableCues, phoneCues, mustAct } from './cues.js';

const isTile = (id) => Number.isInteger(id) && id >= 0 && id < 100;

export default {
  id: 'crosspatch',
  kind: 'words',
  name: 'Crosspatch',
  blurb: 'Take turns adding words to one crossword. Rare letters and bonus squares pay best.',
  players: { min: MIN_PLAYERS, max: MAX_PLAYERS, best: '2–4' },
  theme: { felt: '#1f4a3a' },
  botNames: ['Robo Webster', 'Robo Roget', 'Robo Quill', 'Robo Page', 'Robo Serif', 'Robo Comma'],
  options: [
    { key: 'bots', label: 'Bots', help: 'They only know everyday words.', choices: [['easy', 'Easy'], ['sharp', 'Sharp']], default: 'easy' },
    { key: 'timer', label: 'Timer', help: 'For each turn. Runs out: you pass.', choices: [[0, 'Off'], [60, '1 min'], [120, '2 min'], [180, '3 min']], default: 0, live: true },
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
  setLive: (s, key, value) => ({ ...s, settings: { ...s.settings, [key]: value } }),
  sanitize(a) {
    if (!a || typeof a !== 'object') return null;
    if (a.type === 'pass') return { type: 'pass' };
    if (a.type === 'swap' && Array.isArray(a.ids) && a.ids.length <= RACK && a.ids.every(isTile)) return { type: 'swap', ids: a.ids.slice() };
    if (a.type !== 'play' || !Array.isArray(a.tiles) || a.tiles.length > RACK) return null;
    if (!a.tiles.every((t) => t && isTile(t.id) && Number.isInteger(t.x) && Number.isInteger(t.y) && inside(t.x, t.y) && (t.as === undefined || /^[A-Z]$/.test(t.as)))) return null;
    return { type: 'play', tiles: a.tiles.map(({ id, x, y, as }) => ({ id, x, y, ...(as ? { as } : {}) })) };
  },
  bot: (s, pid) => chooseBotAction(s, pid),
  botDelay: () => 3200,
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
