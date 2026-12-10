// Seeded all-bot matches through the real engine: every bot move is legal, all
// 40 cards are always accounted for, and every match ends.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seededRng } from '../../src/games/scopa/cards.js';
import { createGame, addPlayer, startGame, act, pending, timeout, nextHand } from '../../src/games/scopa/engine.js';
import { chooseBotAction } from '../../src/games/scopa/bot.js';

const MATCHES = Number(process.env.BOT_SIM_GAMES) || 120;

test(`${MATCHES} bot matches end with every card accounted for`, () => {
  let scope = 0;
  let hands = 0;
  for (let g = 0; g < MATCHES; g++) {
    const rng = seededRng(700 + g);
    const n = 2 + (g % 3);
    let s = createGame();
    for (let i = 1; i <= n; i++) s = addPlayer(s, { id: `b${i}`, name: `B${i}`, bot: 'normal' });
    s = startGame(s, rng).state;
    let steps = 0;
    while (s.phase !== 'over') {
      assert.ok(++steps < 5000, `match ${g} did not end`);
      if (s.phase === 'scored') {
        hands++;
        assert.equal(Object.values(s.piles).flat().length, 40, `match ${g}: every card ends in a pile`);
        assert.equal(s.handResult.rows.reduce((t, r) => t + r.cards, 0), 40);
        assert.equal(s.handResult.winners.settebello != null, true);
        const pts = s.handResult.rows.reduce((t, r) => t + r.points, 0);
        assert.ok(pts >= 0 && pts <= 4 + 20);
        s = nextHand(s, rng).state;
        continue;
      }
      const p = pending(s);
      if (rng() < 0.02) s = timeout(s);
      else {
        const a = chooseBotAction(s, p.actors[0]);
        const r = act(s, p.actors[0], a);
        assert.equal(r.ok, true, `match ${g}: ${JSON.stringify(a)} -> ${r.error}`);
        s = r.state;
      }
      if (s.lastEvent.scopa) scope++;
      const all = [...s.deck, ...s.table, ...Object.values(s.hands).flat(), ...Object.values(s.piles).flat()];
      assert.equal(all.length, 40, `match ${g}: card count`);
      assert.equal(new Set(all).size, 40);
    }
    assert.ok(s.winner);
    assert.ok(s.points[s.winner] >= 11);
  }
  assert.ok(scope > hands * 0.3, `bots made very few scope (${scope} in ${hands} hands)`);
});
