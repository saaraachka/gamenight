// Seeded all-bot matches through the real engine: every bot move is legal,
// all 28 tiles are always accounted for, every round and every match ends.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seededRng, makeSet } from '../../src/games/kozel/tiles.js';
import { createGame, addPlayer, startGame, act, pending, timeout, nextRound, setSetting } from '../../src/games/kozel/engine.js';
import { chooseBotAction } from '../../src/games/kozel/bot.js';

const MATCHES = Number(process.env.BOT_SIM_GAMES) || 300;
const ALL = makeSet().sort().join();

test(`${MATCHES} bot matches end with every tile accounted for`, () => {
  let rounds = 0;
  let fish = 0;
  let goats = 0;
  for (let g = 0; g < MATCHES; g++) {
    const rng = seededRng(900 + g);
    const n = 2 + (g % 3);
    let s = createGame();
    for (let i = 1; i <= n; i++) s = addPlayer(s, { id: `b${i}`, name: `B${i}`, bot: 'normal' });
    if (g % 4 === 3) s = setSetting(s, 'zeroZero25', false);
    s = startGame(s, rng).state;
    let steps = 0;
    for (;;) {
      assert.ok(++steps < 20000, `match ${g} did not end`);
      const pool = [...s.bazaar, ...s.line.map((p) => p.t), ...Object.values(s.hands).flat()];
      assert.equal(pool.sort().join(), ALL, `match ${g}: tiles`);
      // The line is a chain: neighbours touch with the same number.
      for (let i = 1; i < s.line.length; i++) assert.equal(s.line[i - 1].b, s.line[i].a, `match ${g}: broken line`);
      if (s.phase === 'over') break;
      if (s.phase === 'scored') {
        rounds++;
        if (s.roundResult.kind === 'fish') fish++;
        s = nextRound(s, rng).state;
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
    }
    rounds++;
    if (s.roundResult.kind === 'fish') fish++;
    assert.ok(s.goat?.length, `match ${g}: somebody is the goat`);
    for (const p of s.goat) assert.ok(s.scores[p] >= s.settings.target);
    goats += s.goat.length;
  }
  assert.ok(goats >= MATCHES);
  assert.ok(fish > 0, 'no fish at all in many rounds');
  assert.ok(fish < rounds / 2, `too many fish (${fish} of ${rounds})`);
});
