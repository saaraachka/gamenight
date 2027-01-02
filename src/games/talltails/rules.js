// Tall Tails' rules side of the Game Night plugin (pure).
import { placesBy } from '../../core/night.js';
import { startGame, next, act, timeout, leave, pending, publicView, playerView, tidy, MIN_PLAYERS, MAX_PLAYERS } from './engine.js';
import { tableCues, phoneCues, mustAct } from './cues.js';

export default {
  id: 'talltails',
  kind: 'party',
  name: 'Tall Tails',
  blurb: 'A true fact with a word missing. Make up an ending, fool your friends, and spot the real one.',
  players: { min: MIN_PLAYERS, max: MAX_PLAYERS, best: '5–16', bots: false },
  theme: { felt: '#21304a' },
  options: [
    { key: 'questions', label: 'Questions', help: 'The last one counts double.', choices: [[5, '5'], [8, '8'], [12, '12']], default: 5 },
    { key: 'newYear', label: 'New Year’s questions', help: 'Ask the New Year’s and Russian ones first.', choices: [[false, 'Off'], [true, 'On']], default: false },
    { key: 'timer', label: 'Timer', help: 'Time to write and to pick. With it off, the room waits for everyone, and once most people are done anyone can move it on.', choices: [[0, 'Off'], [45, '45s'], [90, '90s']], default: 0, live: true },
  ],
  interlude: {
    label: 'Next',
    waiting: 'to move on',
    is: (pub) => pub?.phase === 'reveal',
    next: (s) => next(s),
  },
  again: { label: 'Play again', waiting: 'to start a new game' },
  start: startGame,
  pending,
  act,
  timeout,
  leave,
  isOver: (s) => s.phase === 'over',
  rename: (s, pid, name) => ({ ...s, players: s.players.map((p) => (p.id === pid ? { ...p, name } : p)) }),
  setLive: (s, key, value) => ({ ...s, settings: { ...s.settings, [key]: value } }),
  // One clock per step: someone finishing doesn't restart it.
  clockKey: (s) => `${s.gameNo}-${s.no}-${s.phase}`,
  sanitize(a) {
    if (!a || typeof a !== 'object' || !Number.isInteger(a.no) || !['write', 'pick'].includes(a.phase)) return null;
    const at = { no: a.no, phase: a.phase };
    if (a.type === 'moveOn') return { type: 'moveOn', ...at };
    if (a.type === 'lie' && typeof a.text === 'string') return { type: 'lie', text: tidy(a.text.slice(0, 200)), ...at };
    if (a.type === 'pick' && Number.isInteger(a.choice) && a.choice >= 0 && a.choice < 40) return { type: 'pick', choice: a.choice, ...at };
    return null;
  },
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
