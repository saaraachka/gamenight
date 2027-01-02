// Tessera's rules side of the Game Night plugin (pure apart from the bot's
// worker; the host and tests use it). The game itself (engine.js, sets.js,
// tiles.js, bot.js) is the tile rummy repo's, in Tessera's colors; this file
// adapts it to the plugin interface in PLAN.md.
//
// Each round stands alone (the engine ends in 'roundOver'); scores and the
// round count carry into the next deal through `prev`, so whoever starts
// rotates. A turn is one message: the phone edits a private copy of the board
// and sends the whole board it wants to leave, or draws.

import {
  createGame, addPlayer, startRound, commitTurn, drawTile, currentPlayerId, publicView, playerView,
  renamePlayer, setTimer, setStrictJokers, MIN_PLAYERS, MAX_PLAYERS, TIMER_OPTIONS,
} from './engine.js';
import { isTileId } from './tiles.js';
import { findMove } from './bot.js';
import { createBotRunner } from './runner.js';
import { tableCues, phoneCues, mustAct, ordinal } from './cues.js';

const MAX_SETS = 60;

/** Bots think in a Web Worker in the browser, so the host's phone never freezes. Node (tests) thinks inline. */
let runner = null;
const canWork = () => typeof Worker !== 'undefined' && typeof window !== 'undefined';

function botArgs(s, pid) {
  const level = s.players.find((p) => p.id === pid)?.bot || 'normal';
  return { board: s.board.map((b) => b.tiles), rack: s.racks[pid], hasMelded: !!s.melded[pid], strictJokers: s.settings.strictJokers !== false, level };
}
const toAction = (move) => (move?.sets ? { type: 'commit', sets: move.sets } : { type: 'draw' });

export default {
  id: 'tessera',
  kind: 'tiles',
  name: 'Tessera',
  blurb: 'Lay runs and groups of numbered tiles, rework the table, empty your rack.',
  players: { min: MIN_PLAYERS, max: MAX_PLAYERS, best: '3–4' },
  theme: { felt: '#2a2440', icon: '◆' },
  botNames: ['Robo Ada', 'Robo Bix', 'Robo Cog', 'Robo Dot', 'Robo Eko'],
  options: [
    { key: 'strictJokers', label: 'Jokers', help: 'Strict: to take a joker off the table you must play the tile it stands for from your rack, and use the joker again in the same turn. Loose: jokers on the table move like any other tile.', choices: [[true, 'Strict'], [false, 'Loose']], default: true },
    { key: 'botLevel', label: 'Bots', help: 'Easy bots only add to the table. Normal bots also split and rework sets.', choices: [['normal', 'Normal'], ['easy', 'Easy']], default: 'normal' },
    { key: 'timer', label: 'Timer', help: 'Time for each turn. Runs out: your changes are undone and you draw a tile. A change applies from the next turn.', choices: TIMER_OPTIONS.map((t) => [t, t ? (t < 60 ? `${t}s` : `${t / 60} min`) : 'Off']), default: 0, live: true },
  ],
  again: { label: 'Next round', waiting: 'to deal the next round' },

  start({ players, settings, prev, rng }) {
    let s = createGame();
    const level = settings.botLevel === 'easy' ? 'easy' : 'normal';
    for (const p of players) s = addPlayer(s, { id: p.id, name: p.name, ...(p.bot ? { bot: level } : {}) });
    s = setStrictJokers(s, settings.strictJokers !== false);
    if (TIMER_OPTIONS.includes(Number(settings.timer))) s = setTimer(s, Number(settings.timer));
    if (prev?.players) {
      // The evening goes on: scores for everyone still seated, and the round
      // count, so the first turn moves round the table.
      for (const p of s.players) p.score = prev.players.find((q) => q.id === p.id)?.score || 0;
      s.round = prev.round || 0;
    }
    try {
      return { ok: true, state: startRound(s, Math.floor(rng() * 2 ** 32) >>> 0) };
    } catch (e) {
      return { ok: false, error: e.message };
    }
  },
  pending: (s) => (s.phase === 'playing' ? { kind: 'turn', actors: [currentPlayerId(s)] } : null),
  act(s, pid, a) {
    try {
      if (a.type === 'draw') return { ok: true, state: drawTile(s, pid, 'draw').state };
      if (a.type === 'commit') {
        const r = commitTurn(s, pid, a.sets);
        return r.ok ? { ok: true, state: r.state } : { ok: false, error: r.errors[0]?.message || "That move doesn't work." };
      }
    } catch (e) {
      return { ok: false, error: e.message };
    }
    return { ok: false, error: 'Unknown move.' };
  },
  /** Time's up: unfinished changes are dropped (they only ever lived on the phone) and you draw. */
  timeout: (s) => drawTile(s, currentPlayerId(s), 'timeout').state,
  isOver: (s) => s.phase === 'roundOver',
  rename: (s, pid, name) => renamePlayer(s, pid, name),
  setLive(s, key, value) {
    if (key === 'timer' && TIMER_OPTIONS.includes(Number(value))) return setTimer(s, Number(value));
    return s;
  },
  // The engine's own timer: a change waits for the next turn (turning it off is immediate).
  stepSeconds: (s) => s.settings.timer || 0,
  // One clock per turn, so a rejected commit or a timer change mid-turn doesn't restart it.
  clockKey: (s) => `turn:${s.turnNumber}:${s.settings.timer}`,
  sanitize(a) {
    if (!a || typeof a !== 'object') return null;
    if (a.type === 'draw') return { type: 'draw' };
    if (a.type !== 'commit' || !Array.isArray(a.sets) || a.sets.length > MAX_SETS) return null;
    const sets = [];
    for (const set of a.sets) {
      if (!Array.isArray(set) || set.length > 13 || !set.every(isTileId)) return null;
      if (set.length) sets.push(set.slice());
    }
    return { type: 'commit', sets };
  },
  bot(s, pid) {
    const args = botArgs(s, pid);
    if (!canWork()) return toAction(findMove({ ...args, budgetMs: 400 }));
    runner ||= createBotRunner({ budgetMs: 1200 });
    return runner.think(args).then(toAction);
  },
  // "Thinking" for a moment before each move, like the original table.
  botDelay: () => 1200,

  publicView,
  privateView(s, pid) {
    const v = playerView(s, pid);
    return { you: v.you, rack: v.rack, hasMelded: v.hasMelded };
  },
  cues: { table: tableCues, phone: phoneCues },
  mustAct,
  /** One line for the lobby list: points tonight. */
  /** Finishing places for tonight's standings. The round's own places. */
  places: (pub) => pub.result && Object.fromEntries(pub.result.placements.map((x) => [x.id, x.place])),
  tally(pub, pid) {
    const p = pub?.players?.find((x) => x.id === pid);
    if (!p) return '';
    const place = pub.result?.placements?.find((x) => x.id === pid)?.place;
    const bits = [];
    if (p.score) bits.push(`${p.score > 0 ? '+' : ''}${p.score} pts`);
    if (place) bits.push(`${ordinal(place)} last round`);
    return bits.join(' · ');
  },
};
