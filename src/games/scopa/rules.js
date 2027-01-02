// Scopa's rules side of the Game Night plugin (pure; the host and tests use
// it). The rules (engine.js, cards.js, capture.js, bot.js) are the original
// repo's, unchanged; this file adapts them to the plugin interface in PLAN.md.
//
// A Scopa match runs over several hands. Between hands the engine sits in its
// 'scored' phase so everyone can read the scoring; the host moves on with the
// shell's "Next hand" button (the `interlude` hook).

import { placesBy } from '../../core/night.js';
import {
  createGame, addPlayer, startGame, nextHand, act, timeout, pending, publicView, playerView, renamePlayer, setSetting,
  MIN_PLAYERS, MAX_PLAYERS,
} from './engine.js';
import { isCard } from './cards.js';
import { chooseBotAction } from './bot.js';
import { tableCues, phoneCues, mustAct } from './cues.js';

export default {
  id: 'scopa',
  kind: 'cards',
  name: 'Scopa',
  blurb: 'Capture cards that add up. Sweep the table.',
  players: { min: MIN_PLAYERS, max: MAX_PLAYERS, best: '2–4' },
  theme: { felt: '#0d3b4f', icon: '🏆' },
  botNames: ['Robo Gino', 'Robo Lucia', 'Robo Enzo', 'Robo Paola', 'Robo Nino', 'Robo Rita'],
  options: [
    { key: 'target', label: 'Play to', help: 'First to this many points, with a clear lead, wins the match.', choices: [[11, '11'], [16, '16'], [21, '21']], default: 11 },
    { key: 'deck', label: 'Cards', help: 'Italian suits (coins, cups, swords, clubs) or the French cards most people have at home.', choices: [['italian', 'Italian'], ['french', 'French']], default: 'italian', live: true },
    { key: 'timer', label: 'Timer', help: 'Time for each turn. Runs out: your lowest card is played, taking what it can.', choices: [[0, 'Off'], [15, '15s'], [30, '30s'], [60, '1 min']], default: 0, live: true },
  ],

  start({ players, settings, prev, rng }) {
    let s = createGame();
    for (const p of players) s = addPlayer(s, p);
    for (const k of ['target', 'deck', 'timer']) s = setSetting(s, k, settings[k]);
    if (prev) {
      // Matches won carry on through the night for players still seated.
      for (const p of players) s.wins[p.id] = prev.wins?.[p.id] || 0;
      s.matchNumber = prev.matchNumber || 0;
    }
    return startGame(s, rng);
  },
  interlude: {
    label: 'Next hand',
    waiting: 'to deal the next hand',
    is: (pub) => pub?.phase === 'scored',
    next: (s, rng) => nextHand(s, rng),
  },
  pending,
  act,
  timeout,
  isOver: (s) => s.phase === 'over',
  rename: (s, pid, name) => renamePlayer(s, pid, name),
  setLive: (s, key, value) => setSetting(s, key, value),
  sanitize(a) {
    if (!a || typeof a !== 'object' || a.type !== 'play' || !isCard(a.card)) return null;
    const take = Array.isArray(a.take) ? a.take.filter(isCard).slice(0, 12) : [];
    return { type: 'play', card: a.card, take };
  },
  bot: chooseBotAction,
  botDelay(s) {
    // Unhurried, roughly human; wait while a capture is still shown on the table.
    const e = s.lastEvent;
    return 1500 + (e?.type === 'play' && e.took?.length ? 1800 : 0) + (e?.dealt ? 1000 : 0);
  },

  publicView,
  privateView(s, pid) {
    const v = playerView(s, pid);
    return { you: v.you, hand: v.hand, legal: v.legal };
  },
  cues: { table: tableCues, phone: phoneCues },
  mustAct,
  /** One line for the lobby list: matches won tonight. */
  /** Finishing places for tonight's standings. Most points. */
  places: (pub) => placesBy(pub.players, (p) => (p.id === pub.winner ? Infinity : p.points)),
  tally(pub, pid) {
    const w = pub?.players?.find((x) => x.id === pid)?.wins;
    return w ? `${w} match${w === 1 ? '' : 'es'} won` : '';
  },
};
