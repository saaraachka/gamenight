// Seeded all-bot hands through the real engine: every bot move is legal, no
// tile is lost or duplicated, and every hand ends.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seededRng } from '../../src/games/mahjong/tiles.js';
import { createGame, addPlayer, startGame, act, pending, timeout, setSetting } from '../../src/games/mahjong/engine.js';
import { chooseBotAction } from '../../src/games/mahjong/bot.js';

const GAMES = Number(process.env.BOT_SIM_GAMES) || 60;

function allTiles(s) {
  const t = [...s.wall];
  for (const p of s.order) {
    t.push(...s.hands[p], ...s.flowers[p]);
    for (const m of s.melds[p]) t.push(...m.tiles.slice(0, m.tiles.length - (m.from ? 1 : 0)));
    for (const d of s.discards[p]) t.push(d.t); // a claimed tile stays in the pond (marked taken) and in the meld; counted once here
  }
  return t;
}

test(`${GAMES} bot hands end with every tile accounted for`, () => {
  const stats = { wins: 0, draws: 0, self: 0, claims: {}, faan: {} };
  let s = createGame();
  for (let i = 1; i <= 4; i++) s = addPlayer(s, { id: `b${i}`, name: `B${i}`, bot: 'normal' });
  for (let g = 0; g < GAMES; g++) {
    const rng = seededRng(900 + g);
    s = setSetting(s, 'minFaan', g % 3 === 2 ? 1 : 0);
    s = startGame(s, rng).state;
    assert.equal(allTiles(s).length, 144);
    let steps = 0;
    while (s.phase === 'playing') {
      assert.ok(++steps < 3000, `hand ${g} did not end`);
      const p = pending(s);
      if (rng() < 0.01) { s = timeout(s); continue; }
      for (const pid of p.actors.slice()) {
        if (s.phase !== 'playing' || !pending(s)?.actors.includes(pid)) continue;
        const a = chooseBotAction(s, pid);
        const r = act(s, pid, a);
        assert.equal(r.ok, true, `hand ${g}: ${pid} ${JSON.stringify(a)} -> ${r.error}`);
        s = r.state;
        if (s.lastEvent.type === 'claim') stats.claims[s.lastEvent.claim] = (stats.claims[s.lastEvent.claim] || 0) + 1;
      }
      if (s.phase === 'playing') {
        assert.equal(allTiles(s).length, 144, `hand ${g}: tile count`);
        for (const pid of s.order) {
          const sets = s.melds[pid].length;
          const n = s.hands[pid].length + sets * 3;
          const expect = s.stage === 'discard' && s.turn === pid ? 14 : 13;
          assert.equal(n, expect, `hand ${g}: ${pid} holds ${n}`);
        }
      }
    }
    if (s.winner) { stats.wins++; if (s.result.selfDrawn) stats.self++; stats.faan[s.result.faan] = (stats.faan[s.result.faan] || 0) + 1; }
    else stats.draws++;
    const total = Object.values(s.points).reduce((a, b) => a + b, 0);
    assert.equal(total, 0, 'scores always sum to zero');
  }
  console.log(JSON.stringify(stats));
  assert.ok(stats.wins > GAMES * 0.4, `bots should win most hands (${stats.wins}/${GAMES})`);
  for (const k of ['pung', 'chow']) assert.ok(stats.claims[k] > 0, `bots never called ${k}`);
});
