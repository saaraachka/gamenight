// Whiskers' rules side of the Game Night plugin (pure; the host and tests use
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
import { isCard, isColor } from './cards.js';
import { chooseBotAction } from './bot.js';
import { tableCues, phoneCues, mustAct } from './cues.js';

export default {
  id: 'whiskers',
  kind: 'cards',
  name: 'Whiskers',
  blurb: 'Match the colour or the symbol, shed your cards, and meow at one.',
  players: { min: MIN_PLAYERS, max: MAX_PLAYERS, best: '3–8' },
  theme: { felt: '#2c2142', icon: '🐾' },
  botNames: ['Robo Mittens', 'Robo Biscuit', 'Robo Pickles', 'Robo Socks', 'Robo Noodle', 'Robo Pepper', 'Robo Tofu', 'Robo Waffles'],
  options: [
    { key: 'target', label: 'Play to', help: 'Whoever goes out scores the cards left in everyone else’s hands. First to this many wins the match.', choices: [[100, '100'], [200, '200'], [500, '500']], default: 200 },
    { key: 'stacking', label: 'Stacking', help: 'Hit with a swipe +2? Stack another swipe (or a calico +4) to pass it all on to the next player.', choices: [[false, 'Off'], [true, 'On']], default: false },
    { key: 'timer', label: 'Timer', help: 'Time for each turn. Runs out: you draw a card and your turn ends.', choices: [[0, 'Off'], [15, '15s'], [30, '30s'], [60, '1 min']], default: 0, live: true },
  ],

  start({ players, settings, prev, rng }) {
    let s = createGame();
    for (const p of players) s = addPlayer(s, p);
    for (const k of ['target', 'stacking', 'timer']) s = setSetting(s, k, settings[k]);
    if (prev) {
      // Matches won carry on through the night for players still seated.
      for (const p of players) s.wins[p.id] = prev.wins?.[p.id] || 0;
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
  // Drawing a card that fits is still one turn: keep one clock running for it.
  clockKey: (s) => `turn-${s.turnNo}`,
  sanitize(a) {
    if (!a || typeof a !== 'object') return null;
    if (['draw', 'keep', 'meow', 'catch'].includes(a.type)) return { type: a.type };
    if (a.type !== 'play' || !isCard(a.card)) return null;
    const out = { type: 'play', card: a.card };
    if (isColor(a.color)) out.color = a.color;
    if (a.meow === true) out.meow = true;
    return out;
  },
  bot: chooseBotAction,
  botDelay(s) {
    const e = s.lastEvent;
    if (e?.type === 'draw' && e.pid === s.turn) return 800; // decide on the drawn card
    if (s.exposed && s.exposed !== s.turn) return 1100; // give the humans a chance to catch first
    return 1500 + (e?.type === 'start' ? 1400 : 0) + (e?.drew ? 600 : 0);
  },

  publicView,
  privateView(s, pid) {
    const v = playerView(s, pid);
    return { you: v.you, hand: v.hand, legal: v.legal, drewNow: v.drewNow };
  },
  cues: { table: tableCues, phone: phoneCues },
  mustAct,
  /** One line for the lobby list: matches won tonight. */
  /** Finishing places for tonight's standings. The champion, then the highest scores. */
  places: (pub) => placesBy(pub.players, (p) => (p.id === pub.champion ? Infinity : p.score)),
  tally(pub, pid) {
    const n = pub?.players?.find((x) => x.id === pid)?.wins;
    return n ? `won ×${n}` : '';
  },
};
