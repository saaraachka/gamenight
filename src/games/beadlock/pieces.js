// Beadlock's geometry: the one definition of the 12 pieces, their turns and
// flips, and the solver. Pure; the rules, the views, the hints and the tests
// all read from here.

export const W = 11;
export const H = 5;
export const N = W * H;
export const LETTERS = 'ABCDEFGHIJKL';

// 1 is a bead. 55 beads in all, exactly one per socket.
const SHAPES = [
  ['peach', ['1111', '0100']],
  ['dark blue', ['11', '01', '01', '01']],
  ['purple', ['1111']],
  ['red', ['110', '111']],
  ['dark teal', ['0111', '1100']],
  ['yellow', ['11', '01', '11']],
  ['cream', ['10', '11']],
  ['light green', ['11', '11']],
  ['hot pink', ['110', '011', '001']],
  ['orange', ['111', '001']],
  ['light cyan', ['100', '100', '111']],
  ['gray', ['010', '111', '010']],
];

/** Pairs of beads that sit side by side (never diagonally). */
export function linksOf(cells) {
  const out = [];
  cells.forEach((a, i) => cells.forEach((b, j) => {
    if (j > i && Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) === 1) out.push([i, j]);
  }));
  return out;
}

// Orientation o is 0..7: o % 4 quarter turns, mirrored first when o >= 4.
const orient = (cells, o) => {
  let q = cells.map(([x, y]) => [o >= 4 ? -x : x, y]);
  for (let r = 0; r < o % 4; r++) q = q.map(([x, y]) => [-y, x]);
  const mx = Math.min(...q.map((c) => c[0]));
  const my = Math.min(...q.map((c) => c[1]));
  return q.map(([x, y]) => [x - mx, y - my]);
};
/** A quarter turn clockwise, and a left-right mirror as seen on screen. */
export const turned = (o) => (o >= 4 ? 4 : 0) + ((o + 1) % 4);
export const flipped = (o) => (o >= 4 ? 0 : 4) + ((4 - (o % 4)) % 4);

export const PIECES = SHAPES.map(([name, rows]) => {
  const cells = rows.flatMap((r, y) => [...r].flatMap((v, x) => (v === '1' ? [[x, y]] : [])));
  const or = Array.from({ length: 8 }, (_, o) => {
    const c = orient(cells, o);
    const w = Math.max(...c.map((p) => p[0])) + 1;
    const h = Math.max(...c.map((p) => p[1])) + 1;
    // off: the same beads measured from the piece's centre, for drawing.
    return { cells: c, w, h, off: c.map(([x, y]) => [x - (w - 1) / 2, y - (h - 1) / 2]) };
  });
  return { name, n: cells.length, links: linksOf(cells), or };
});

/** The sockets piece i covers with its box's corner at x, y; null if off the board. */
export function cellsAt(i, o, x, y) {
  const P = PIECES[i]?.or[o];
  if (!P || x < 0 || y < 0 || x + P.w > W || y + P.h > H) return null;
  return P.cells.map(([a, b]) => (y + b) * W + x + a);
}

/** The placement [o, x, y] that covers exactly these sockets. */
export function locate(i, list) {
  const want = new Set(list);
  const x = Math.min(...list.map((c) => c % W));
  const y = Math.min(...list.map((c) => Math.floor(c / W)));
  for (let o = 0; o < 8; o++) {
    const c = cellsAt(i, o, x, y);
    if (c && c.length === want.size && c.every((j) => want.has(j))) return [o, x, y];
  }
  return null;
}

// Every legal placement of every piece, once each.
const ALL = PIECES.map((P, p) => {
  const seen = new Set();
  const out = [];
  for (let o = 0; o < 8; o++) {
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const c = cellsAt(p, o, x, y);
        if (!c) continue;
        const key = c.slice().sort((a, b) => a - b).join();
        if (seen.has(key)) continue;
        seen.add(key);
        let lo = 0;
        let hi = 0;
        for (const j of c) { if (j < 28) lo |= 1 << j; else hi |= 1 << (j - 28); }
        out.push({ p, c, lo, hi });
      }
    }
  }
  return out;
});

/**
 * Fill the open sockets (below 0) with every piece in `free`, by exact cover.
 * Returns {sols, done}: `done` means the whole search finished, so no
 * solutions with done === true proves there are none.
 */
export function solve(grid, free, { max = 1, ms = 1e9, rng = null } = {}) {
  const end = Date.now() + ms;
  const sols = [];
  const b = [...grid];
  const used = new Array(12).fill(false);
  let done = true;
  let n = 0;
  if (b.filter((v) => v < 0).length !== free.reduce((s, p) => s + PIECES[p].n, 0)) return { sols, done };
  (function rec(list, left) {
    if (!left) { sols.push([...b]); return; }
    if ((++n & 63) === 0 && Date.now() > end) { done = false; return; }
    const cnt = new Int32Array(N + 12);
    for (const a of list) { for (const j of a.c) cnt[j]++; cnt[N + a.p]++; }
    // The socket or piece with the fewest ways to go decides the next step.
    let col = -1;
    let few = Infinity;
    for (let j = 0; j < N; j++) if (b[j] < 0 && cnt[j] < few) { few = cnt[j]; col = j; }
    for (const p of free) if (!used[p] && cnt[N + p] < few) { few = cnt[N + p]; col = N + p; }
    if (!few) return;
    const opts = list.filter((a) => (col < N ? a.c.includes(col) : a.p === col - N));
    if (rng) for (let i = opts.length; i > 1;) { const j = Math.floor(rng() * i--); [opts[i], opts[j]] = [opts[j], opts[i]]; }
    for (const a of opts) {
      for (const j of a.c) b[j] = a.p;
      used[a.p] = true;
      rec(list.filter((q) => q.p !== a.p && !(q.lo & a.lo) && !(q.hi & a.hi)), left - 1);
      used[a.p] = false;
      for (const j of a.c) b[j] = -1;
      if (sols.length >= max) done = false;
      if (!done) return;
    }
  })(free.flatMap((p) => ALL[p]).filter((a) => a.c.every((j) => b[j] < 0)), free.length);
  return { sols, done };
}
