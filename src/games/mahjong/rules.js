// Mahjong's rules side of the Game Night plugin (pure; the host and tests use
// it). The game itself (engine.js, tiles.js, hand.js, bot.js) is the original
// repo's, unchanged; this file adapts it to the plugin interface in PLAN.md.
//
// Hong Kong style, always four seats: Start fills empty ones with bots. Each
// hand stands alone (the engine ends in 'over'); points, wins, the dealer and
// the prevailing wind carry into the next deal through `prev`.
//
// After every discard, anyone who can use the tile gets a short window to
// call it. That window has its own clock (12s, even with the timer off), and
// it must not restart each time someone passes: `clockKey` names the window.

import { placesBy } from '../../core/night.js';
import {
  createGame, addPlayer, startGame, act, timeout, pending, publicView, playerView, renamePlayer, setSetting,
  CLAIM_SECONDS, SEATS,
} from './engine.js';
import { chooseBotAction } from './bot.js';
import { tableCues, phoneCues, mustAct } from './cues.js';

const TILE_RE = /^([cdb][1-9]|w[1-4]|h[1-3])$/;
const isTile = (t) => typeof t === 'string' && TILE_RE.test(t);
const CLAIMS = ['win', 'pung', 'kong', 'chow'];

export default {
  id: 'mahjong',
  kind: 'tiles',
  name: 'Mahjong',
  native: '麻雀',
  blurb: 'Hong Kong style, four players, faan scoring.',
  players: { min: SEATS, max: SEATS, best: '4', fillWithBots: true },
  theme: { felt: '#0f3b33', icon: '🀄' },
  botNames: ['Robo Mei', 'Robo Wing', 'Robo Kit', 'Robo Lan', 'Robo Bo', 'Robo Yan'],
  options: [
    { key: 'minFaan', label: 'Minimum to win', help: 'Faan a hand needs before you can declare it. 0 lets any complete hand win; 3 is the classic Hong Kong table.', choices: [[0, 'Any hand'], [1, '1 faan'], [3, '3 faan']], default: 0 },
    { key: 'timer', label: 'Timer', help: 'Time for each discard. Runs out: the tile you drew is thrown. Calling a discard always gets 12 seconds.', choices: [[0, 'Off'], [15, '15s'], [30, '30s'], [60, '1 min']], default: 0, live: true },
  ],
  again: { label: 'Next hand', waiting: 'to deal the next hand' },

  start({ players, settings, prev, rng }) {
    let s = createGame();
    for (const p of players) s = addPlayer(s, p);
    for (const k of ['minFaan', 'timer']) s = setSetting(s, k, settings[k]);
    if (prev) {
      // The night goes on: scores, wins, whose deal it is and the round wind.
      // Only for the same four seats; a new table starts fresh.
      const same = prev.players?.length === players.length && players.every((p) => prev.players.some((q) => q.id === p.id));
      if (same) {
        for (const p of players) { s.points[p.id] = prev.points?.[p.id] || 0; s.wins[p.id] = prev.wins?.[p.id] || 0; }
        s.players = prev.order ? prev.order.map((id) => s.players.find((p) => p.id === id)) : s.players;
        s.dealer = prev.dealer || 0;
        s.round = prev.round || 1;
        s.gameNumber = prev.gameNumber || 0;
      }
    }
    return startGame(s, rng);
  },
  pending,
  act,
  timeout,
  isOver: (s) => s.phase === 'over',
  rename: (s, pid, name) => renamePlayer(s, pid, name),
  setLive: (s, key, value) => setSetting(s, key, value),
  stepSeconds: (s, p, settings) => (p.kind === 'claim' ? CLAIM_SECONDS : Number(settings.timer) || 0),
  clockKey: (s, p) => (p.kind === 'claim' ? `claim:${s.gameNumber}:${Object.values(s.discards).reduce((n, d) => n + d.length, 0)}` : null),
  sanitize(a) {
    if (!a || typeof a !== 'object') return null;
    switch (a.type) {
      case 'discard': case 'kong': return isTile(a.tile) ? { type: a.type, tile: a.tile } : null;
      case 'win': case 'pass': return { type: a.type };
      case 'claim': {
        if (!CLAIMS.includes(a.claim)) return null;
        if (a.claim !== 'chow') return { type: 'claim', claim: a.claim };
        const tiles = Array.isArray(a.tiles) ? a.tiles.filter(isTile).slice(0, 2) : [];
        return tiles.length === 2 ? { type: 'claim', claim: 'chow', tiles } : null;
      }
    }
    return null;
  },
  bot: chooseBotAction,
  // The original's pace: calls are answered a little quicker than turns.
  botDelay: (s, p) => (p?.kind === 'claim' ? 650 : 1300),

  publicView,
  privateView(s, pid) {
    const v = playerView(s, pid);
    return { you: v.you, hand: v.hand, drawn: v.drawn, legal: v.legal };
  },
  cues: { table: tableCues, phone: phoneCues },
  mustAct,
  /** One line for the lobby list: points and hands won tonight. */
  /** Finishing places for tonight's standings. The winner, then whoever paid least. A drawn hand counts for nobody. */
  places: (pub) => pub.winner && placesBy(pub.players, (p) => pub.result.payments[p.id] || 0),
  tally(pub, pid) {
    const p = pub?.players?.find((x) => x.id === pid);
    if (!p || (!p.points && !p.wins)) return '';
    return `${p.points > 0 ? '+' : ''}${p.points} pts · ${p.wins} win${p.wins === 1 ? '' : 's'}`;
  },
};
