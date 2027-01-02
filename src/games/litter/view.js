// Bits shared by the phone and the TV.

/** Someone's whole crossword, as big as its box allows. `grid` is [[x, y, letter]]. */
export function miniGrid(grid, min = 7) {
  if (!grid.length) return '<div class="lt-mini empty"></div>';
  const xs = grid.map((c) => c[0]);
  const ys = grid.map((c) => c[1]);
  let x0 = Math.min(...xs);
  let y0 = Math.min(...ys);
  let w = Math.max(...xs) - x0 + 1;
  let h = Math.max(...ys) - y0 + 1;
  if (w < min) { x0 -= (min - w) / 2; w = min; }
  if (h < min - 3) { y0 -= (min - 3 - h) / 2; h = min - 3; }
  return `<svg class="lt-mini" viewBox="-0.06 -0.06 ${w + 0.12} ${h + 0.2}" role="img" aria-label="Crossword">${grid.map(([x, y, l]) => `<g transform="translate(${x - x0} ${y - y0})"><rect x=".04" y=".1" width=".92" height=".92" rx=".17" fill="#292036"/><rect x=".04" y=".03" width=".92" height=".92" rx=".17" fill="#FFFDF8" stroke="#292036" stroke-width=".06"/><text x=".5" y=".72" text-anchor="middle" font-size=".64">${l}</text></g>`).join('')}</svg>`;
}
