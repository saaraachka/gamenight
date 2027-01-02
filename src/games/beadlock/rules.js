// Beadlock's rules side of the Game Night plugin (pure; the host and tests
// use it). This file adapts engine.js to the plugin interface in PLAN.md.

import { placesBy } from '../../core/night.js';
import { startPuzzle, act, timeout, leave, pending, publicView, playerView, MAX_PLAYERS } from './engine.js';
import { TIERS } from './levels.js';
import { tableCues, phoneCues, mustAct } from './cues.js';

const int = (v, max) => Number.isInteger(v) && v >= 0 && v <= max;

export default {
  id: 'beadlock',
  kind: 'puzzles',
  name: 'Beadlock',
  blurb: 'Fit the bead pieces together until every socket is full. Relax with it alone, or race your friends on the same puzzle.',
  players: { min: 1, max: MAX_PLAYERS, best: '1–12', bots: false },
  theme: { felt: '#3b2142' },
  options: [
    { key: 'mode', label: 'Board', help: 'Challenge starts with some pieces locked in. Free play is the empty board and all twelve pieces.', choices: [['challenge', 'Challenge'], ['free', 'Free play']], default: 'challenge' },
    { key: 'set', label: 'Challenges', help: 'Starter to Expert leave more and more of the board to you. Shapes are smaller boards with nothing placed.', choices: TIERS.map(([id, label]) => [id, label]), default: 'starter' },
    { key: 'finish', label: 'Race ends', help: 'When the last player is done, or as soon as someone solves it.', choices: [['all', 'Everyone’s done'], ['first', 'First to solve']], default: 'all', multi: true },
    { key: 'hints', label: 'Hints', help: 'Let players tap Hint during a race.', choices: [[false, 'Off'], [true, 'On']], default: false, multi: true },
    { key: 'timer', label: 'Timer', help: 'Time for the whole puzzle.', choices: [[0, 'Off'], [120, '2 min'], [300, '5 min'], [600, '10 min']], default: 0, live: true },
  ],
  again: { label: 'Next puzzle', waiting: 'to start the next puzzle' },

  start({ players, settings, prev, rng }) {
    return { ok: true, state: startPuzzle({ players, settings, prev, rng }) };
  },
  pending,
  act: (s, pid, a) => act(s, pid, a),
  timeout,
  leave,
  isOver: (s) => s.phase === 'over',
  rename: (s, pid, name) => ({ ...s, players: s.players.map((p) => (p.id === pid ? { ...p, name } : p)) }),
  setLive: (s, key, value) => ({ ...s, settings: { ...s.settings, [key]: value } }),
  // One clock for the whole puzzle: placing a piece doesn't restart it.
  clockKey: (s) => `puzzle-${s.puzzleNo}-${s.settings.timer}`,
  sanitize(a) {
    if (!a || typeof a !== 'object') return null;
    if (a.type === 'giveUp') return { type: 'giveUp' };
    if (a.type === 'pick') return typeof a.level === 'string' ? { type: 'pick', level: a.level.slice(0, 20) } : null;
    if (a.type !== 'board' || !Array.isArray(a.board) || a.board.length !== 12) return null;
    if (typeof a.level !== 'string' || !Number.isInteger(a.puzzleNo)) return null;
    const board = [];
    for (const at of a.board) {
      if (at === null) { board.push(null); continue; }
      if (!Array.isArray(at) || at.length !== 3 || !int(at[0], 7) || !int(at[1], 10) || !int(at[2], 4)) return null;
      board.push([at[0], at[1], at[2]]);
    }
    return { type: 'board', board, level: a.level.slice(0, 20), puzzleNo: a.puzzleNo, ...(a.hint === true ? { hint: true } : {}) };
  },

  publicView,
  privateView: playerView,
  cues: { table: tableCues, phone: phoneCues },
  mustAct,
  /** One line for the lobby list: races won tonight. */
  /** Finishing places for tonight's standings. In the order they solved it, if anyone did. */
  places: (pub) => pub.players.some((p) => p.result?.place) && placesBy(pub.players, (p) => -(p.result?.place || 99)),
  tally(pub, pid) {
    const n = pub?.players?.find((x) => x.id === pid)?.wins;
    return n ? `won ×${n}` : '';
  },
};
