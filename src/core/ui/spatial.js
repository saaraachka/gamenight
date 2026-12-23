// Which element is "next" when someone presses an arrow key. Pure geometry on
// plain rects ({left, top, right, bottom}), so it's unit-tested without a DOM.

const cx = (r) => (r.left + r.right) / 2;
const cy = (r) => (r.top + r.bottom) / 2;
const gap = (a1, a2, b1, b2) => Math.max(0, b1 - a2, a1 - b2);

/**
 * @param cur    rect of the focused element
 * @param rects  rects of the candidates
 * @param dir    'left' | 'right' | 'up' | 'down'
 * @param strict left/right only: stay on the same row
 * @returns index into `rects`, or -1
 */
export function pickNext(cur, rects, dir, { strict = false } = {}) {
  const horizontal = dir === 'left' || dir === 'right';
  const sign = dir === 'right' || dir === 'down' ? 1 : -1;
  let best = -1;
  let bestScore = Infinity;
  rects.forEach((r, i) => {
    const dx = cx(r) - cx(cur);
    const dy = cy(r) - cy(cur);
    let score;
    if (horizontal) {
      // Centres, not edges: cards in a hand overlap each other.
      if (dx * sign <= 1) return;
      const off = gap(cur.top, cur.bottom, r.top, r.bottom);
      const shared = Math.min(cur.bottom, r.bottom) - Math.max(cur.top, r.top);
      const sameRow = shared > 0.4 * Math.min(cur.bottom - cur.top, r.bottom - r.top);
      if (strict ? !sameRow : off > Math.abs(dx)) return;
      score = Math.abs(dx) + off * 3 + Math.abs(dy) * 0.3;
    } else {
      // Past the middle of the current one, so a lifted neighbour in the same
      // row of cards doesn't count as "above".
      if (sign > 0 ? r.top < cy(cur) : r.bottom > cy(cur)) return;
      const off = gap(cur.left, cur.right, r.left, r.right);
      const along = sign > 0 ? Math.max(0, r.top - cur.bottom) : Math.max(0, cur.top - r.bottom);
      score = along + off * 1.5 + Math.abs(dx) * 0.15;
    }
    if (score < bestScore) { bestScore = score; best = i; }
  });
  return best;
}

/** The candidate closest to where the focus was (its element is gone). */
export function pickNearest(cur, rects) {
  let best = -1;
  let bestD = Infinity;
  rects.forEach((r, i) => {
    const d = Math.hypot(cx(r) - cx(cur), cy(r) - cy(cur));
    if (d < bestD) { bestD = d; best = i; }
  });
  return best;
}
