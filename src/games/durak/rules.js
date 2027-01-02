// Durak's rules side of the Game Night plugin (pure; the host and tests use it). The rules (engine.js, cards.js, bot.js) are the
// original repo's, unchanged; this file adapts them to the plugin interface
// described in PLAN.md.

import { placesBy } from '../../core/night.js';
import {
  createGame, addPlayer, startGame, act, timeout, pending, publicView, playerView, renamePlayer, setSetting,
  MIN_PLAYERS, MAX_PLAYERS,
} from './engine.js';
import { chooseBotAction } from './bot.js';
import { tableCues, phoneCues, mustAct } from './cues.js';

const CARD_RE = /^\d{1,2}[SCDH]2?$/;
const ACTIONS = new Set(['attack', 'defend', 'transfer', 'take', 'done']);

export default {
  id: 'durak',
  kind: 'cards',
  name: 'Durak',
  native: 'Дурак',
  blurb: 'Attack, defend, don’t be the fool. The Russian classic.',
  players: { min: MIN_PLAYERS, max: MAX_PLAYERS, best: '3–4' },
  theme: { felt: '#0f3b3a', icon: '♠' },
  botNames: ['Robo Ivan', 'Robo Olga', 'Robo Misha', 'Robo Katya', 'Robo Pasha', 'Robo Sveta'],
  options: [
    { key: 'transfer', label: 'Perevodnoy', help: 'The defender can pass the attack on with a card of the same rank.', choices: [[false, 'Off'], [true, 'On']], default: false },
    { key: 'fullDeck', label: 'Deck', help: '36 cards (6 to ace) is classic; the full deck adds 2 to 5. With 7 or more players, two of them are shuffled together.', choices: [[false, '36 cards'], [true, 'Full 52']], default: false },
    { key: 'timer', label: 'Timer', help: 'Time to lead, defend or throw in. Runs out: you lead your lowest card, take, or pass.', choices: [[0, 'Off'], [15, '15s'], [30, '30s'], [60, '1 min']], default: 0, live: true },
  ],

  start({ players, settings, prev, rng }) {
    let s = createGame();
    for (const p of players) s = addPlayer(s, p);
    s = setSetting(s, 'transfer', settings.transfer);
    s = setSetting(s, 'fullDeck', settings.fullDeck);
    s = setSetting(s, 'timer', settings.timer);
    if (prev) {
      // Keep the "durak ×N" tally for players still at the table.
      for (const p of players) s.losses[p.id] = prev.losses?.[p.id] || 0;
      s.gameNumber = prev.gameNumber || 0;
    }
    return startGame(s, rng);
  },
  pending,
  act,
  timeout,
  isOver: (s) => s.phase === 'over',
  rename: (s, pid, name) => renamePlayer(s, pid, name),
  setLive: (s, key, value) => setSetting(s, key, value),
  sanitize(a) {
    if (!a || typeof a !== 'object' || !ACTIONS.has(a.type)) return null;
    const out = { type: a.type };
    if (typeof a.card === 'string' && CARD_RE.test(a.card)) out.card = a.card;
    if (Number.isInteger(a.target) && a.target >= 0 && a.target < 12) out.target = a.target;
    return out;
  },
  bot: chooseBotAction,
  botDelay(s, p) {
    // Unhurried, roughly human; a lead waits for the last bout to linger on screen.
    const fresh = p.kind === 'lead' && (s.lastEvent?.type === 'beaten' || s.lastEvent?.type === 'took');
    return (p.kind === 'lead' ? 2400 : p.kind === 'defend' ? 2800 : 2000) + (fresh ? 2600 : 0);
  },

  publicView,
  privateView(s, pid) {
    const v = playerView(s, pid);
    return { you: v.you, hand: v.hand, legal: v.legal };
  },
  cues: { table: tableCues, phone: phoneCues },
  mustAct,
  /** One line for the lobby list from the last game's public view, e.g. "durak ×2". */
  /** Finishing places for tonight's standings. Out of cards first is best; the durak is last. */
  places: (pub) => placesBy(pub.players, (p) => (pub.out.includes(p.id) ? pub.players.length - pub.out.indexOf(p.id) : 0)),
  tally(pub, pid) {
    const n = pub?.players?.find((p) => p.id === pid)?.losses;
    return n ? `durak ×${n}` : '';
  },
};
