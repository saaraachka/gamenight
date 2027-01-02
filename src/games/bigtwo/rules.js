// Big Two's rules side of the Game Night plugin (pure; the host and tests use
// it). The rules (engine.js, cards.js, combos.js, bot.js) are the original
// repo's, unchanged; this file adapts them to the plugin interface in PLAN.md.

import { placesBy } from '../../core/night.js';
import {
  createGame, addPlayer, startGame, act, timeout, pending, publicView, playerView, renamePlayer, setSetting,
  MIN_PLAYERS, MAX_PLAYERS,
} from './engine.js';
import { chooseBotAction } from './bot.js';
import { tableCues, phoneCues, mustAct } from './cues.js';

const CARD_RE = /^\d{1,2}[SCDH]$/;

export default {
  id: 'bigtwo',
  kind: 'cards',
  name: 'Big Two',
  native: '鋤大D',
  blurb: 'Shed your hand with pairs, straights and full houses.',
  players: { min: MIN_PLAYERS, max: MAX_PLAYERS, best: '4' },
  theme: { felt: '#4a1424', icon: '♦' },
  botNames: ['Robo Mei', 'Robo Wing', 'Robo Kit', 'Robo Ling', 'Robo Hoi', 'Robo Fai'],
  options: [
    { key: 'timer', label: 'Timer', help: 'Time for each turn. Runs out: a leader plays their lowest card, anyone else passes.', choices: [[0, 'Off'], [15, '15s'], [30, '30s'], [60, '1 min']], default: 0, live: true },
  ],

  start({ players, settings, prev, rng }) {
    let s = createGame();
    for (const p of players) s = addPlayer(s, p);
    s = setSetting(s, 'timer', settings.timer);
    if (prev) {
      // Points and wins carry on through the night for players still seated.
      for (const p of players) {
        s.points[p.id] = prev.points?.[p.id] || 0;
        s.wins[p.id] = prev.wins?.[p.id] || 0;
      }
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
    if (!a || typeof a !== 'object') return null;
    if (a.type === 'pass') return { type: 'pass' };
    if (a.type !== 'play' || !Array.isArray(a.cards)) return null;
    const cards = a.cards.filter((c) => typeof c === 'string' && CARD_RE.test(c)).slice(0, 5);
    return cards.length ? { type: 'play', cards } : null;
  },
  bot: chooseBotAction,
  botDelay(s, p) {
    // Unhurried, roughly human; a fresh lead waits while the won trick lingers.
    const fresh = p.kind === 'lead' && s.lastEvent?.type === 'pass' && s.lastEvent.trickWon;
    return (p.kind === 'lead' ? 2200 : 1700) + (fresh ? 2200 : 0);
  },

  publicView,
  privateView(s, pid) {
    const v = playerView(s, pid);
    return { you: v.you, hand: v.hand, legal: v.legal };
  },
  cues: { table: tableCues, phone: phoneCues },
  mustAct,
  /** One line for the lobby list from the last game's public view. Points are bad. */
  /** Finishing places for tonight's standings. Fewest cards left. */
  places: (pub) => pub.result && placesBy(pub.players, (p) => (p.id === pub.winner ? 1 : -(pub.result.find((r) => r.pid === p.id)?.left ?? 99))),
  tally(pub, pid) {
    const p = pub?.players?.find((x) => x.id === pid);
    if (!p || (!p.points && !p.wins)) return '';
    return `${p.points} pts · ${p.wins} win${p.wins === 1 ? '' : 's'}`;
  },
};
