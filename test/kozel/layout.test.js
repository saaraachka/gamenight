// The snake layout: tiles never overlap, neighbours touch where their numbers
// meet, rows stay inside the width, and nothing moves as the line grows.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { layoutLine, rowHalfWidth } from '../../src/games/kozel/layout.js';
import { seededRng } from '../../src/games/kozel/tiles.js';
import { createGame, addPlayer, startGame, act, pending, nextRound } from '../../src/games/kozel/engine.js';
import { chooseBotAction } from '../../src/games/kozel/bot.js';

const overlap = (p, q) => {
  const e = 1e-9;
  return Math.abs(p.cx - q.cx) < (p.w + q.w) / 2 - e && Math.abs(p.cy - q.cy) < (p.h + q.h) / 2 - e;
};

/** Every line state from many bot rounds, with the line after each play. */
function* lines(count) {
  for (let g = 0; g < count; g++) {
    const rng = seededRng(4000 + g);
    let s = createGame();
    for (let i = 1; i <= 2 + (g % 3); i++) s = addPlayer(s, { id: `b${i}`, name: `B${i}` });
    s = startGame(s, rng).state;
    let rounds = 0;
    while (s.phase !== 'over' && rounds < 3) {
      if (s.phase === 'scored') { rounds++; s = nextRound(s, rng).state; continue; }
      const p = pending(s).actors[0];
      s = act(s, p, chooseBotAction(s, p)).state;
      if (s.lastEvent.type === 'play') yield { line: s.line, origin: s.origin };
    }
  }
}

test('no overlaps, inside the row width, neighbours touch, numbers face each other', () => {
  let checked = 0;
  for (const X of [5, 7, 10, 14]) {
    for (const { line, origin } of lines(40)) {
      const L = layoutLine(line, origin, X);
      assert.equal(L.tiles.length, line.length);
      const byN = new Map(L.tiles.map((t) => [t.n, t]));
      for (let i = 0; i < L.tiles.length; i++) {
        for (let j = i + 1; j < L.tiles.length; j++) assert.equal(overlap(L.tiles[i], L.tiles[j]), false, `X=${X} tiles ${L.tiles[i].t} and ${L.tiles[j].t} overlap`);
        const t = L.tiles[i];
        // (a double at a turn may stick out half a unit)
        assert.ok(t.cx - t.w / 2 >= -X - 0.5 - 1e-9 && t.cx + t.w / 2 <= X + 0.5 + 1e-9, `X=${X} ${t.t} outside the row`);
      }
      // Neighbours in the line are close (touching or with a small gap at a turn).
      for (let i = 1; i < line.length; i++) {
        const p = byN.get(line[i - 1].n);
        const q = byN.get(line[i].n);
        const gx = Math.abs(p.cx - q.cx) - (p.w + q.w) / 2;
        const gy = Math.abs(p.cy - q.cy) - (p.h + q.h) / 2;
        assert.ok(Math.max(gx, gy) <= 0.5 + 1e-9, `X=${X} ${p.t}→${q.t} too far apart`);
        assert.ok(Math.min(gx, gy) < 0, `X=${X} ${p.t}→${q.t} only meet at a corner`);
        // The halves facing each other show the number they join on.
        const join = line[i - 1].b;
        assert.equal(line[i].a, join);
        for (const [t, u] of [[p, q], [q, p]]) {
          if (t.v[0] === t.v[1]) continue;
          const halves = t.w > t.h ? [[t.cx - 0.5, t.cy], [t.cx + 0.5, t.cy]] : [[t.cx, t.cy - 0.5], [t.cx, t.cy + 0.5]];
          const d = halves.map(([hx, hy]) => Math.hypot(hx - u.cx, hy - u.cy));
          assert.equal(t.v[d[0] <= d[1] ? 0 : 1], join, `X=${X} ${t.t} shows the wrong half towards ${u.t}`);
        }
      }
      // Reading values: a horizontal non-double shows both numbers of its tile.
      for (const t of L.tiles) {
        const [a, b] = t.t.split('-').map(Number);
        assert.deepEqual(t.v.slice().sort(), [a, b].sort());
      }
      checked++;
    }
  }
  assert.ok(checked > 1000);
});

test('tiles stay put as the line grows', () => {
  for (const X of [6, 11]) {
    let before = null;
    for (const { line, origin } of lines(10)) {
      const L = layoutLine(line, origin, X);
      const at = new Map(L.tiles.map((t) => [t.n, `${t.cx},${t.cy},${t.w}`]));
      if (before && line.length > 1) {
        for (const [n, pos] of before) if (at.has(n) && line.length === before.size + 1) assert.equal(at.get(n), pos);
      }
      before = at;
    }
  }
});

test('row width follows the shape of the space', () => {
  assert.ok(rowHalfWidth(1600, 600) > rowHalfWidth(800, 800));
  assert.ok(rowHalfWidth(360, 300) >= 5);
});
