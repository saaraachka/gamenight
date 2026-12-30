// Beadlock's pieces, solver and challenges: every piece keeps its shape however
// it's turned, and every challenge can be finished around its locked pieces.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PIECES, LETTERS, W, H, linksOf, turned, flipped, cellsAt, locate, solve } from '../../src/games/beadlock/pieces.js';
import { LEVELS, TIERS } from '../../src/games/beadlock/levels.js';
import { gridOf, solutionKey } from '../../src/games/beadlock/engine.js';

const key = (cells) => cells.map(String).sort().join(' ');

test('twelve different pieces, 55 beads, joined along rows and columns only', () => {
  assert.equal(PIECES.length, 12);
  assert.equal(PIECES.reduce((n, p) => n + p.n, 0), 55);
  assert.equal(new Set(PIECES.map((p) => p.or.map((o) => key(o.cells)).sort()[0])).size, 12);
  for (const p of PIECES) for (const { cells, w, h } of p.or) {
    assert.equal(new Set(cells.map(String)).size, p.n, p.name);
    assert.ok(cells.every(([x, y]) => x >= 0 && y >= 0 && x < w && y < h));
    const seen = new Set([0]);
    for (let k = 0; k < p.n; k++) for (const [a, b] of linksOf(cells)) if (seen.has(a) || seen.has(b)) { seen.add(a); seen.add(b); }
    assert.equal(seen.size, p.n, `${p.name} falls apart`);
  }
});

test('turning is 90 degrees clockwise, flipping mirrors what is on screen', () => {
  for (const p of PIECES) for (let o = 0; o < 8; o++) {
    const { cells, w, h } = p.or[o];
    assert.equal(key(p.or[turned(o)].cells), key(cells.map(([x, y]) => [h - 1 - y, x])), `${p.name} turn ${o}`);
    assert.equal(key(p.or[flipped(o)].cells), key(cells.map(([x, y]) => [w - 1 - x, y])), `${p.name} flip ${o}`);
    // The beads keep their order, so the drawn piece turns instead of jumping.
    assert.deepEqual(p.or[turned(o)].off.map((c) => c.map((v) => v + 0)), p.or[o].off.map(([x, y]) => [-y + 0, x + 0]));
    assert.deepEqual(p.or[flipped(o)].off.map((c) => c.map((v) => v + 0)), p.or[o].off.map(([x, y]) => [-x + 0, y + 0]));
  }
});

test('locate finds the placement for the sockets a piece covers', () => {
  for (let i = 0; i < 12; i++) for (let o = 0; o < 8; o++) {
    const c = cellsAt(i, o, 2, 1);
    if (!c) continue;
    assert.deepEqual(cellsAt(i, ...locate(i, c)).sort(), c.slice().sort());
  }
  assert.equal(cellsAt(0, 0, 8, 0), null, 'off the board');
});

test('ten challenges a set, all of them solvable around their locked pieces', () => {
  assert.equal(LEVELS.length, 50);
  for (const [tier] of TIERS) assert.equal(LEVELS.filter((l) => l.tier === tier).length, 10);
  for (const l of LEVELS) {
    const board = [...LETTERS].map((L, i) => (l.loose.includes(L) ? locate(i, [...l.solution].flatMap((c, j) => (c === L ? [j] : []))) : null));
    const full = gridOf(l, board);
    assert.ok(full && full.every((v) => v >= 0), `${l.id}: the stored solution fits`);
    const grid = gridOf(l, []);
    const free = [...l.loose].map((c) => LETTERS.indexOf(c));
    const r = solve(grid, free, { max: 2 });
    assert.ok(r.sols.length, `${l.id} has a solution`);
    if (l.tier !== 'shapes' && free.length <= 8) assert.ok(r.done && r.sols.length === 1, `${l.id} has exactly one`);
    for (const s of r.sols) for (let j = 0; j < 55; j++) if (grid[j] >= 0) assert.equal(s[j], grid[j], 'locked pieces stay put');
  }
});

test('the open side is one block on the right, so no gap gives a piece away', () => {
  for (const l of LEVELS.filter((x) => x.tier !== 'shapes')) {
    for (let y = 0; y < H; y++) assert.match(l.start.slice(y * W, y * W + W), /^[A-L]*\.+$/, `${l.id} row ${y + 1}`);
  }
});

test('the solver proves when there is no way to finish', () => {
  const grid = new Array(55).fill(-1);
  // The plus in the corner leaves a single socket nothing can reach.
  for (const j of cellsAt(11, 0, 0, 0)) grid[j] = 11;
  const r = solve(grid, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.deepEqual([r.sols.length, r.done], [0, true]);
});

test('turned or mirrored boards count as the same solution', () => {
  const s = LEVELS.find((l) => l.tier === 'expert').solution;
  const rows = s.match(/.{11}/g);
  assert.equal(solutionKey(s), solutionKey(rows.map((r) => [...r].reverse().join('')).join('')));
  assert.equal(solutionKey(s), solutionKey(rows.slice().reverse().join('')));
});
