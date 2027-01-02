// Pass the Aux' rules side of the Game Night plugin (pure).
import { placesBy } from '../../core/night.js';
import { startGame, next, act, timeout, leave, back, join, pending, publicView, playerView, cleanSong, MIN_PLAYERS, MAX_PLAYERS } from './engine.js';
import { tableCues, phoneCues, mustAct } from './cues.js';

export default {
  id: 'aux',
  kind: 'party',
  name: 'Pass the Aux',
  blurb: 'One prompt, everyone picks a song. Hear them all, vote for the best, then find out whose it was.',
  players: { min: MIN_PLAYERS, max: MAX_PLAYERS, best: '4–10', bots: false },
  theme: { felt: '#22304d' },
  options: [
    { key: 'rounds', label: 'Rounds', help: 'The last one counts double.', choices: [[3, '3'], [5, '5'], [8, '8']], default: 3 },
    { key: 'timer', label: 'Timer', help: 'Time to pick a song and to vote. With it off, the room waits for everyone, and once most people are done anyone can move it on.', choices: [[0, 'Off'], [60, '60s'], [120, '2 min']], default: 0, live: true },
  ],
  interlude: {
    label: 'Next',
    waiting: 'to move on',
    is: (pub) => pub?.phase === 'listen' || pub?.phase === 'reveal',
    next: (s) => next(s),
  },
  again: { label: 'Play again', waiting: 'to start a new game' },
  start: startGame,
  pending,
  act,
  timeout,
  leave,
  back,
  join,
  isOver: (s) => s.phase === 'over',
  rename: (s, pid, name) => ({ ...s, players: s.players.map((p) => (p.id === pid ? { ...p, name } : p)) }),
  setLive: (s, key, value) => ({ ...s, settings: { ...s.settings, [key]: value } }),
  clockKey: (s) => `${s.gameNo}-${s.no}-${s.phase}`,
  sanitize(a) {
    if (!a || typeof a !== 'object' || !Number.isInteger(a.no) || !['pick', 'vote'].includes(a.phase)) return null;
    const at = { no: a.no, phase: a.phase };
    if (a.type === 'moveOn') return { type: 'moveOn', ...at };
    if (a.type === 'pick') { const song = cleanSong(a.song); return song && { type: 'pick', song, ...at }; }
    if (a.type === 'vote' && Number.isInteger(a.choice) && a.choice >= 0 && a.choice < MAX_PLAYERS) return { type: 'vote', choice: a.choice, ...at };
    return null;
  },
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
