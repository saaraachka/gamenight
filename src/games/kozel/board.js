// Draws the line of tiles into a box, for the TV and the phones alike: the
// snake from layout.js scaled to fit, the newest tile ringed, and a numbered
// marker on each open end (tappable on the phone when a tile is picked).

import { layoutLine, rowHalfWidth } from './layout.js';
import { tileSvg } from './tile-view.js';
import { setHtml, escapeHtml } from '../../core/ui/html.js';

const FRESH_MS = 1600;

/**
 * @param el     the box to draw in (position: relative; gets the tiles)
 * @param opts   maxUnit: biggest tile width in px; pad: units of margin
 */
export function createBoard(el, { maxUnit = 60, pad = 0.6 } = {}) {
  el.classList.add('kz-board');
  let X = null;
  let roundKey = null;
  let freshN = -1;
  let freshUntil = 0;
  let last = null;
  // Redraw when the box changes size (a hand growing a second row, a resize).
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => last && draw(...last)) : null;
  ro?.observe(el);

  function render(V, opts = {}) {
    last = [V, opts];
    return draw(V, opts);
  }

  function draw(V, { canEnds = [], label = null } = {}) {
    const line = V?.line || [];
    if (!line.length) {
      roundKey = null;
      return setHtml(el, label ? `<div class="kz-board-empty">${label}</div>` : '');
    }
    const W = el.clientWidth || 600;
    const H = el.clientHeight || 300;
    // Pick the row width once per round, so tiles stay put. Only a change of
    // width picks again; a change of height (the hand growing a row) rescales.
    const key = `${V.matchNumber}.${V.roundNumber}.${Math.round(W / 40)}`;
    if (key !== roundKey) { roundKey = key; X = rowHalfWidth(W, H); }
    const L = layoutLine(line, V.origin, X);
    const halfW = Math.max(-L.box.minX, L.box.maxX) + pad;
    const halfH = Math.max(-L.box.minY, L.box.maxY) + pad;
    const u = Math.min(W / (2 * halfW), H / (2 * halfH), maxUnit / 2);
    const px = (x) => (W / 2 + x * u).toFixed(1);
    const py = (y) => (H / 2 + y * u).toFixed(1);

    const lastN = V.lastPlay?.n;
    if (lastN !== undefined && lastN !== freshN) { freshN = lastN; freshUntil = Date.now() + FRESH_MS; }
    const fresh = Date.now() < freshUntil;
    const firstN = line[0].n;
    const endN = line[line.length - 1].n;

    let html = '';
    for (const t of L.tiles) {
      const upright = t.h > t.w;
      const cls = ['kz-tile', upright ? 'v' : 'h'];
      if (t.n === lastN) cls.push('last', fresh ? 'fresh' : '');
      if (t.n === firstN) cls.push('at-L');
      if (t.n === endN) cls.push('at-R');
      html += `<div class="${cls.join(' ')}" style="left:${px(t.cx - t.w / 2)}px;top:${py(t.cy - t.h / 2)}px;width:${(t.w * u).toFixed(1)}px;height:${(t.h * u).toFixed(1)}px">${tileSvg(t.v[0], t.v[1], upright)}</div>`;
    }
    // Open ends: a numbered marker just past each end.
    const ends = V.ends || { L: line[0].a, R: line[line.length - 1].b };
    for (const k of ['L', 'R']) {
      const tp = L.tips[k];
      const d = Math.max(1.1 * u, 22);
      const cx = W / 2 + (tp.x + tp.dx * 0.8) * u;
      const cy = H / 2 + (tp.y + tp.dy * 0.8) * u;
      const can = canEnds.includes(k);
      html += `<button type="button" class="kz-end ${k} ${can ? 'can' : ''}" data-end="${k}" ${can ? '' : 'tabindex="-1"'} style="left:${(cx - d / 2).toFixed(1)}px;top:${(cy - d / 2).toFixed(1)}px;width:${d.toFixed(1)}px;height:${d.toFixed(1)}px;font-size:${(d * 0.58).toFixed(1)}px" aria-label="${k === 'L' ? 'Left' : 'Right'} end, ${ends[k]}">${escapeHtml(ends[k])}</button>`;
    }
    setHtml(el, html);
    return u;
  }

  return { render, destroy: () => ro?.disconnect() };
}
