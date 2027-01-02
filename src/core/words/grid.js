// Crossword grids: letters on squares. A grid is a Map of "x,y" -> letter. Pure.

export const key = (x, y) => `${x},${y}`;
export const at = (k) => k.split(',').map(Number);

/** Every run of two or more letters, across and down: [{word, cells: [[x, y]], dir}]. */
export function runs(grid) {
  const out = [];
  for (const k of grid.keys()) {
    const [x, y] = at(k);
    for (const [dx, dy] of [[1, 0], [0, 1]]) {
      if (grid.has(key(x - dx, y - dy)) || !grid.has(key(x + dx, y + dy))) continue;
      const cells = [];
      let word = '';
      for (let i = 0; grid.has(key(x + dx * i, y + dy * i)); i++) {
        cells.push([x + dx * i, y + dy * i]);
        word += grid.get(key(x + dx * i, y + dy * i));
      }
      out.push({ word, cells, dir: dx ? 'across' : 'down' });
    }
  }
  return out;
}

/** Do all the letters hang together? */
export function inOnePiece(grid) {
  const [first] = grid.keys();
  if (first === undefined) return true;
  const seen = new Set([first]);
  const todo = [first];
  while (todo.length) {
    const [x, y] = at(todo.pop());
    for (const k of [key(x + 1, y), key(x - 1, y), key(x, y + 1), key(x, y - 1)]) {
      if (grid.has(k) && !seen.has(k)) { seen.add(k); todo.push(k); }
    }
  }
  return seen.size === grid.size;
}

/** {x0, y0, x1, y1} around every letter, or null. */
export function bounds(grid) {
  if (!grid.size) return null;
  const xs = [];
  const ys = [];
  for (const k of grid.keys()) { const [x, y] = at(k); xs.push(x); ys.push(y); }
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}
