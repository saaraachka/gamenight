// Seeded all-bot games through the real engine: every bot move is legal, no
// card is lost or duplicated, and every game ends.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seededRng } from '../../src/games/bigtwo/cards.js';
import { createGame, addPlayer, startGame, act, pending, timeout } from '../../src/games/bigtwo/engine.js';
import { chooseBotAction } from '../../src/games/bigtwo/bot.js';

const GAMES = Number(process.env.BOT_SIM_GAMES) || 150;

test(`${GAMES} bot games end with every card accounted for`, () => {
  const kinds = {};
  for (let g = 0; g < GAMES; g++) {
    const rng = seededRng(500 + g);
    const n = 2 + (g % 3);
    let s = createGame();
    for (let i = 1; i <= n; i++) s = addPlayer(s, { id: `b${i}`, name: `B${i}`, bot: 'normal' });
    s = startGame(s, rng).state;
    const start = Object.values(s.hands).flat().length;
    let played = 0;
    let steps = 0;
    while (s.phase === 'playing') {
      assert.ok(++steps < 2000, `game ${g} did not end`);
      const p = pending(s);
      if (rng() < 0.02) { s = timeout(s); }
      else {
        const a = chooseBotAction(s, p.actors[0]);
        const r = act(s, p.actors[0], a);
        assert.equal(r.ok, true, `game ${g}: ${JSON.stringify(a)} -> ${r.error}`);
        s = r.state;
      }
      if (s.lastEvent.type === 'play') { played += s.lastEvent.cards.length; kinds[s.lastEvent.kind] = (kinds[s.lastEvent.kind] || 0) + 1; }
      const held = Object.values(s.hands).flat();
      assert.equal(held.length + played, start, `game ${g}: card count`);
      assert.equal(new Set(held).size, held.length);
    }
    assert.ok(s.winner);
  }
  for (const k of ['single', 'pair', 'straight']) assert.ok(kinds[k] > 0, `bots never played a ${k}`);
});
