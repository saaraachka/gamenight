// Kozel's rules side of the Game Night plugin (pure; the host and tests use
// it). This file adapts engine.js to the plugin interface in PLAN.md.
//
// A match runs over several rounds. Between rounds the engine sits in its
// 'scored' phase so everyone can read the scores; the host moves on with the
// shell's "Next round" button (the `interlude` hook).

import { placesBy } from '../../core/night.js';
import {
  createGame, addPlayer, startGame, nextRound, act, timeout, pending, publicView, playerView, renamePlayer, setSetting,
  MIN_PLAYERS, MAX_PLAYERS,
} from './engine.js';
import { isTile } from './tiles.js';
import { chooseBotAction } from './bot.js';
import { tableCues, phoneCues, mustAct } from './cues.js';

export default {
  id: 'kozel',
  kind: 'tiles',
  name: 'Kozel',
  native: 'Козёл',
  blurb: 'Dominoes, the Draw game. First to 101 is the goat.',
  players: { min: MIN_PLAYERS, max: MAX_PLAYERS, best: '3–4' },
  theme: { felt: '#3a2716', icon: '🁫' },
  botNames: ['Robo Vova', 'Robo Galya', 'Robo Tolik', 'Robo Zina', 'Robo Petya', 'Robo Lyuba'],
  options: [
    { key: 'target', label: 'Goat at', help: 'Whoever reaches this many points first loses the match and is the goat.', choices: [[51, '51'], [101, '101'], [151, '151']], default: 101 },
    { key: 'zeroZero25', label: '0-0 alone = 25', help: 'Caught at the end of a round holding only the 0-0? It counts 25 instead of 0.', choices: [[true, 'On'], [false, 'Off']], default: true },
    { key: 'timer', label: 'Timer', help: 'Time for each turn. Runs out: you draw until something fits and your heaviest tile is played, or you pass.', choices: [[0, 'Off'], [15, '15s'], [30, '30s'], [60, '1 min']], default: 0, live: true },
  ],

  start({ players, settings, prev, rng }) {
    let s = createGame();
    for (const p of players) s = addPlayer(s, p);
    for (const k of ['target', 'zeroZero25', 'timer']) s = setSetting(s, k, settings[k]);
    if (prev) {
      // The "goat ×N" tally carries on through the night for players still seated.
      for (const p of players) s.goats[p.id] = prev.goats?.[p.id] || 0;
      s.matchNumber = prev.matchNumber || 0;
    }
    return startGame(s, rng);
  },
  interlude: {
    label: 'Next round',
    waiting: 'to deal the next round',
    is: (pub) => pub?.phase === 'scored',
    next: (s, rng) => nextRound(s, rng),
  },
  pending,
  act,
  timeout,
  isOver: (s) => s.phase === 'over',
  rename: (s, pid, name) => renamePlayer(s, pid, name),
  setLive: (s, key, value) => setSetting(s, key, value),
  // Drawing several tiles is still one turn: keep one clock running for it.
  clockKey: (s) => `turn-${s.turnNo}`,
  sanitize(a) {
    if (!a || typeof a !== 'object') return null;
    if (a.type === 'draw' || a.type === 'pass') return { type: a.type };
    if (a.type !== 'play' || !isTile(a.tile)) return null;
    const out = { type: 'play', tile: a.tile };
    if (a.end === 'L' || a.end === 'R') out.end = a.end;
    return out;
  },
  bot: chooseBotAction,
  botDelay(s) {
    // Unhurried, roughly human; quicker while drawing from the bazaar.
    const e = s.lastEvent;
    if (e?.type === 'draw' && e.pid === s.turn) return 700;
    return 1700 + (e?.type === 'start' ? 1400 : 0);
  },

  publicView,
  privateView(s, pid) {
    const v = playerView(s, pid);
    return { you: v.you, hand: v.hand, legal: v.legal, drewNow: v.drewNow };
  },
  cues: { table: tableCues, phone: phoneCues },
  mustAct,
  /** One line for the lobby list: times the goat tonight. */
  /** Finishing places for tonight's standings. Furthest from being the goat. */
  places: (pub) => placesBy(pub.players, (p) => -p.score),
  tally(pub, pid) {
    const n = pub?.players?.find((x) => x.id === pid)?.goats;
    return n ? `козёл ×${n}` : '';
  },
};
