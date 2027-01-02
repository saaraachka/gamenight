// Scala 40's rules side of the Game Night plugin (pure; the host and tests use
// it). The game itself (engine.js, melds.js, cards.js, bot.js) is the original
// repo's, unchanged apart from melds.js being the original rules.js under a new
// name; this file adapts it to the plugin interface in PLAN.md.
//
// A match runs over several hands until everyone but one has reached the
// target score (or for a single hand). Between hands the engine sits in its
// 'roundOver' phase so everyone can read the scores; the host deals the next
// one with the shell's "Next hand" button (the `interlude` hook).

import { placesBy } from '../../core/night.js';
import {
  createGame, addPlayer, startGame, nextHand, act, timeout, pending, publicView, playerView, renamePlayer, setSetting,
  cleanOps, MIN_PLAYERS, MAX_PLAYERS,
} from './engine.js';
import { isCardId } from './cards.js';
import { chooseBotAction } from './bot.js';
import { tableCues, phoneCues, isMyTurn } from './cues.js';

export default {
  id: 'scala40',
  kind: 'cards',
  name: 'Scala 40',
  blurb: 'Italian rummy: open with 40, meld, go out.',
  players: { min: MIN_PLAYERS, max: MAX_PLAYERS, best: '2–6' },
  theme: { felt: '#0f3b3a', icon: '♣' },
  botNames: ['Robo Gino', 'Robo Lucia', 'Robo Marco', 'Robo Sofia', 'Robo Paolo', 'Robo Chiara'],
  options: [
    { key: 'rules', label: 'Rules', help: 'House: runs need 4 cards, you can borrow cards off the table once you’ve opened, and the discard pile opens up the turn after you open. Classic: runs of 3, no borrowing, and you may take the discard to open with it.', choices: [['house', 'House'], ['classic', 'Classic']], default: 'house' },
    { key: 'target', label: 'Match', help: 'Reach this many penalty points and you’re out. Last one standing wins. Or play a single hand.', choices: [[101, 'Out at 101'], [201, 'Out at 201'], [0, 'One hand']], default: 101 },
    { key: 'timer', label: 'Timer', help: 'Time for each turn. Runs out: you draw from the deck and throw the card away.', choices: [[0, 'Off'], [60, '1 min'], [90, '90s'], [120, '2 min']], default: 0, live: true },
  ],

  start({ players, settings, prev, rng }) {
    let s = createGame();
    for (const p of players) s = addPlayer(s, p);
    for (const k of ['rules', 'target', 'timer']) s = setSetting(s, k, settings[k]);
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
    is: (pub) => pub?.phase === 'roundOver',
    next: (s, rng) => nextHand(s, rng),
  },
  pending,
  act: (s, pid, a) => act(s, pid, a),
  timeout,
  isOver: (s) => s.phase === 'over',
  rename: (s, pid, name) => renamePlayer(s, pid, name),
  setLive: (s, key, value) => setSetting(s, key, value),
  sanitize(a) {
    if (!a || typeof a !== 'object') return null;
    if (a.type === 'draw') return a.from === 'stock' || a.from === 'discard' ? { type: 'draw', from: a.from } : null;
    if (a.type === 'putBack') return { type: 'putBack' };
    if (a.type === 'turn') {
      const ops = cleanOps(a.ops);
      if (!ops || !isCardId(a.discard)) return null;
      return { type: 'turn', ops, discard: a.discard }; // never `timedOut`: only the clock sets that
    }
    return null;
  },
  bot: chooseBotAction,
  botDelay(s, p) {
    // The original's pace: a quick draw, then time to think about melds.
    return p?.kind === 'draw' ? 1500 : 2600;
  },

  publicView,
  privateView(s, pid) {
    const v = playerView(s, pid);
    return { you: v.you, hand: v.hand, drew: v.drew };
  },
  cues: { table: tableCues, phone: phoneCues },
  mustAct: isMyTurn,
  /** One line for the lobby list: matches won tonight. */
  /** Finishing places for tonight's standings. The champion, then the lowest scores. */
  places: (pub) => pub.champion && placesBy(pub.players, (p) => (p.id === pub.champion ? 1 : -p.score)),
  tally(pub, pid) {
    const w = pub?.players?.find((x) => x.id === pid)?.wins;
    return w ? `${w} win${w === 1 ? '' : 's'}` : '';
  },
};
