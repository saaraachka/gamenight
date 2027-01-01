// Seeded all-bot matches through the real engine: every bot move is legal,
// all 108 cards are always accounted for, every round and every match ends.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seededRng, makeDeck } from '../../src/games/whiskers/cards.js';
import { createGame, addPlayer, startGame, act, pending, timeout, nextRound, setSetting } from '../../src/games/whiskers/engine.js';
import { chooseBotAction } from '../../src/games/whiskers/bot.js';

const MATCHES = Number(process.env.BOT_SIM_GAMES) || 200;
const ALL = makeDeck().sort().join();

test(`${MATCHES} bot matches end with every card accounted for`, () => {
  let rounds = 0;
  let caught = 0;
  let stacked = 0;
  let reshuffles = 0;
  for (let g = 0; g < MATCHES; g++) {
    const rng = seededRng(500 + g);
    const n = 2 + (g % 11);
    let s = createGame();
    for (let i = 1; i <= n; i++) s = addPlayer(s, { id: `b${i}`, name: `B${i}`, bot: 'normal' });
    if (g % 3 === 1) s = setSetting(s, 'stacking', true);
    s = setSetting(s, 'target', g % 2 ? 100 : 200);
    s = startGame(s, rng).state;
    let steps = 0;
    for (;;) {
      assert.ok(++steps < 50000, `match ${g} did not end`);
      const pool = [...s.pile, ...s.discard, ...Object.values(s.hands).flat()];
      assert.equal(pool.sort().join(), ALL, `match ${g}: cards`);
      if (s.phase === 'over') break;
      if (s.phase === 'scored') {
        rounds++;
        reshuffles += s.reshuffles || 0;
        s = nextRound(s, rng).state;
        continue;
      }
      const p = pending(s);
      if (rng() < 0.01) { s = timeout(s); continue; }
      const a = chooseBotAction(s, p.actors[0]);
      const r = act(s, p.actors[0], a);
      assert.equal(r.ok, true, `match ${g}: ${JSON.stringify(a)} -> ${r.error}`);
      if (r.state.lastEvent.type === 'caught') caught++;
      if (r.state.stack > 2) stacked++;
      s = r.state;
    }
    rounds++;
    assert.ok(s.champion, `match ${g}: somebody won`);
    assert.ok(s.scores[s.champion] >= s.settings.target);
  }
  assert.ok(caught > 0, 'bots never caught a missed meow');
  assert.ok(stacked > 0, 'nobody ever stacked');
  assert.ok(rounds >= MATCHES);
  assert.ok(reshuffles > 0, 'the pile never ran out');
});
