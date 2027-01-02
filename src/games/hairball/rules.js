// Hairball's rules side of the Game Night plugin (pure).
import { placesBy } from '../../core/night.js';
import { startGame, next, act, timeout, leave, pending, publicView, playerView, tidy, MIN_PLAYERS, MAX_PLAYERS } from './engine.js';
import { tableCues, phoneCues, mustAct } from './cues.js';

export default {
  id: 'hairball',
  kind: 'party',
  name: 'Hairball',
  blurb: 'Two people, one silly question. Cough up the funniest answer and let the room vote.',
  players: { min: MIN_PLAYERS, max: MAX_PLAYERS, best: '4–12', bots: false },
  theme: { felt: '#3d2436' },
  options: [
    { key: 'rounds', label: 'Rounds', help: 'Each round is worth more than the one before. A final where everyone answers the same question comes after.', choices: [[1, '1'], [2, '2'], [3, '3']], default: 2 },
    { key: 'timer', label: 'Timer', help: 'Time to write and to vote. With it off, the room waits for everyone, and once most people are done anyone can move it on.', choices: [[0, 'Off'], [60, '60s'], [120, '2 min']], default: 0, live: true },
  ],
  interlude: {
    label: 'Next',
    waiting: 'to move on',
    is: (pub) => pub?.phase === 'result',
    next: (s, rng) => next(s, rng),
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
  clockKey: (s) => `${s.gameNo}-${s.step}`,
  sanitize(a) {
    if (!a || typeof a !== 'object' || !Number.isInteger(a.step)) return null;
    const { step } = a;
    const index = (n) => Number.isInteger(n) && n >= 0 && n < 40;
    if (a.type === 'moveOn') return { type: 'moveOn', step };
    if (a.type === 'answer' && typeof a.text === 'string' && index(a.duel)) return { type: 'answer', duel: a.duel, text: tidy(a.text.slice(0, 300)), step };
    if (a.type === 'vote' && index(a.choice)) return { type: 'vote', choice: a.choice, step };
    return null;
  },
  publicView,
  privateView: playerView,
  cues: { table: tableCues, phone: phoneCues },
  mustAct,
  /** Finishing places for tonight's standings. Most points, if anyone wrote anything. */
  places: (pub) => pub.champions.length && placesBy(pub.players, (p) => p.score),
  tally(pub, pid) {
    const n = pub?.players?.find((x) => x.id === pid)?.wins;
    return n ? `won ×${n}` : '';
  },
};
