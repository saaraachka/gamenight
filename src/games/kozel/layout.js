// Where every tile of the line goes, as a snake that wraps. Pure geometry in
// "units": a tile is 2 long and 1 wide.
//
// The first tile played sits at (0, 0). The right arm grows to the right,
// then turns down at the edge and comes back the other way, and so on; the
// left arm mirrors it, growing left and turning up. A tile's position depends
// only on the tiles before it in its arm, so nothing moves once it's down.
// Doubles lie crosswise in a run; a tile at a turn stands upright.
//
// x grows to the right, y grows downwards.

/**
 * @param line    [{t, a, b, n}] left to right (a faces the left end)
 * @param origin  index of the first tile played
 * @param X       half-width of a row in units (how far a row may reach)
 * @returns {tiles: [{n, t, cx, cy, w, h, v: [first, second], arm}], tips: {L, R}, box}
 *          v is the values in reading order: left→right, or top→bottom when
 *          the tile is upright (h > w). tips are the open ends: the point on the
 *          tile's edge and the outward direction.
 */
export function layoutLine(line, origin, X = 10) {
  const tiles = [];
  const tips = {};
  if (!line.length) return { tiles, tips, box: { minX: 0, maxX: 0, minY: 0, maxY: 0 } };
  const o = line[origin];
  const oDouble = o.a === o.b;
  tiles.push({ n: o.n, t: o.t, cx: 0, cy: 0, w: oDouble ? 1 : 2, h: oDouble ? 2 : 1, v: [o.a, o.b], arm: 'O' });

  const right = line.slice(origin + 1).map((p) => ({ p, near: p.a, far: p.b }));
  const left = line.slice(0, origin).reverse().map((p) => ({ p, near: p.b, far: p.a }));
  const half = oDouble ? 0.5 : 1;
  tips.R = walk(right, +1, half, 'R');
  tips.L = walk(left, -1, -half, 'L');

  function walk(list, side, startX, arm) {
    let dir = side; // +1 right, -1 left
    const vstep = side; // right arm wraps downwards, left arm upwards
    let x = startX; // leading edge of the run
    let y = 0; // row centre
    let rowStart = false; // just came round a turn: row y not fixed yet
    let lastBottom = 0; // outer edge of the tile at the last turn
    let prevDouble = oDouble;
    let tip = { x: startX, y: 0, dx: side, dy: 0 };
    for (const { p, near, far } of list) {
      const dbl = near === far;
      const len = dbl ? 1 : 2;
      if (rowStart) {
        // First tile after a turn: a double needs a little more room.
        y = lastBottom + vstep * (dbl ? 1 : 0.5);
        rowStart = false;
      }
      const over = dir > 0 ? x + len > X : x - len < -X;
      if (over) {
        // The turn: this tile goes round the corner, under (or over) the end
        // of the last one.
        const top = y + vstep * (prevDouble ? 1 : 0.5);
        if (dbl) {
          const cy = top + vstep * 0.5;
          // Crosswise, centred under the half it joins (sticks out half a unit).
          tiles.push({ n: p.n, t: p.t, cx: x - dir * 0.5, cy, w: 2, h: 1, v: [near, far], arm });
          lastBottom = top + vstep;
          tip = { x: x - dir * 0.5, y: lastBottom, dx: 0, dy: vstep };
        } else {
          const cy = top + vstep;
          tiles.push({ n: p.n, t: p.t, cx: x - dir * 0.5, cy, w: 1, h: 2, v: vstep > 0 ? [near, far] : [far, near], arm });
          lastBottom = top + vstep * 2;
          tip = { x: x - dir * 0.5, y: lastBottom, dx: 0, dy: vstep };
        }
        dir = -dir;
        rowStart = true;
        prevDouble = dbl;
        continue;
      }
      if (dbl) {
        tiles.push({ n: p.n, t: p.t, cx: x + dir * 0.5, cy: y, w: 1, h: 2, v: [near, far], arm });
      } else {
        tiles.push({ n: p.n, t: p.t, cx: x + dir, cy: y, w: 2, h: 1, v: dir > 0 ? [near, far] : [far, near], arm });
      }
      x += dir * len;
      tip = { x, y, dx: dir, dy: 0 };
      prevDouble = dbl;
    }
    return tip;
  }

  const box = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
  for (const t of tiles) {
    box.minX = Math.min(box.minX, t.cx - t.w / 2);
    box.maxX = Math.max(box.maxX, t.cx + t.w / 2);
    box.minY = Math.min(box.minY, t.cy - t.h / 2);
    box.maxY = Math.max(box.maxY, t.cy + t.h / 2);
  }
  // Leave room for the end markers just past each open end.
  for (const k of ['L', 'R']) {
    const tp = tips[k];
    const bx = tp.x + tp.dx * 0.8;
    const by = tp.y + tp.dy * 0.8;
    box.minX = Math.min(box.minX, bx - 0.6);
    box.maxX = Math.max(box.maxX, bx + 0.6);
    box.minY = Math.min(box.minY, by - 0.6);
    box.maxY = Math.max(box.maxY, by + 0.6);
  }
  return { tiles, tips, box };
}

/**
 * How wide a row should be for a space of this shape: picks the half-width
 * whose full-set snake comes closest to the space's aspect ratio.
 */
export function rowHalfWidth(widthPx, heightPx) {
  const aspect = Math.max(0.5, widthPx / Math.max(1, heightPx));
  let best = 8;
  let bestErr = Infinity;
  for (let X = 5; X <= 22; X++) {
    // About 27 tiles (a few doubles) split over two arms of ~26 units each.
    const rowsPerArm = Math.ceil(26 / (2 * X));
    const h = 2 * rowsPerArm * 3 + 2;
    const w = 2 * X + 2;
    const err = Math.abs(Math.log(w / h / aspect));
    if (err < bestErr) { bestErr = err; best = X; }
  }
  return best;
}
