// Three Rows' rules side of the Game Night plugin (pure).
import { placesBy } from '../../core/night.js';
import { startGame, next, act, timeout, pending, publicView, playerView, MIN_PLAYERS, MAX_PLAYERS } from './engine.js';
import { ROWS, SIZE } from './poker.js';
import { chooseBotAction } from './bot.js';
import { tableCues, phoneCues, mustAct } from './cues.js';

const CARD_RE = /^([2-9]|1[0-4])[SCDH]$/;

export default {
  id: 'threerows',
  kind: 'cards',
  name: 'Three Rows',
  native: '十三水',
  nativeLang: 'zh',
  blurb: 'Chinese poker. Split 13 cards into three hands and beat everyone row by row.',
  players: { min: MIN_PLAYERS, max: MAX_PLAYERS, best: '3–4' },
  theme: { felt: '#14424a' },
  botNames: ['Robo Jun', 'Robo Fang', 'Robo Bao', 'Robo Lan', 'Robo Tao', 'Robo Min'],
  options: [
    { key: 'hands', label: 'Hands', help: 'Most points after this many hands wins.', choices: [[1, '1'], [3, '3'], [5, '5'], [10, '10']], default: 5 },
    { key: 'bonuses', label: 'Bonuses', help: 'Extra points for winning a row with something rare, like three of a kind in front.', choices: [[false, 'Off'], [true, 'On']], default: false },
    { key: 'timer', label: 'Timer', help: 'Time to arrange each hand. Runs out: your cards are split for you.', choices: [[0, 'Off'], [60, '1 min'], [90, '90s'], [120, '2 min']], default: 0, live: true },
  ],
  interlude: {
    label: 'Next',
    waiting: 'to carry on',
    is: (pub) => pub?.phase === 'reveal',
    next: (s, rng) => next(s, rng),
  },
  again: { label: 'Play again', waiting: 'to start a new game' },
  start: startGame,
  pending,
  act,
  timeout,
  isOver: (s) => s.phase === 'over',
  rename: (s, pid, name) => ({ ...s, players: s.players.map((p) => (p.id === pid ? { ...p, name } : p)) }),
  setLive: (s, key, value) => ({ ...s, settings: { ...s.settings, [key]: value } }),
  // One clock for the whole hand: someone locking in doesn't restart it.
  clockKey: (s) => `${s.gameNo}-${s.handNo}-${s.settings.timer}`,
  sanitize(a) {
    if (!a || typeof a !== 'object') return null;
    if (a.type === 'unset') return { type: 'unset' };
    if (a.type !== 'set' || !ROWS.every((r) => Array.isArray(a[r]) && a[r].length === SIZE[r] && a[r].every((c) => typeof c === 'string' && CARD_RE.test(c)))) return null;
    return { type: 'set', front: a.front.slice(), middle: a.middle.slice(), back: a.back.slice() };
  },
  bot: chooseBotAction,
  botDelay: (s) => (s.lastEvent?.type === 'deal' ? 4000 : 1800),
  publicView,
  privateView: playerView,
  cues: { table: tableCues, phone: phoneCues },
  mustAct,
  /** Finishing places for tonight's standings. Most points. */
  places: (pub) => placesBy(pub.players, (p) => p.score),
  tally(pub, pid) {
    const n = pub?.players?.find((x) => x.id === pid)?.wins;
    return n ? `won ×${n}` : '';
  },
};
