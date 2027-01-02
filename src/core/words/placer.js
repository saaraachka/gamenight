// Putting letter tiles on squares by tapping, for every game with a grid.
// Two ways, and you can mix them:
//   tile first    tap a tile, tap a square. Tap a tile that's down to pick it
//                 up again; tap another tile to swap the two.
//   square first  tap an empty square to put a cursor there, then tap tiles:
//                 they go down one after the other. Tap the cursor again to
//                 turn it from across to down, and once more to drop it.
// Nothing here touches the DOM.
import { key } from './grid.js';

export function createPlacer({ fixed = () => false, inside = () => true, onDown = () => {} } = {}) {
  let down = new Map(); // tile id -> {x, y, as?}
  let sel = null;
  let cursor = null; // {x, y, dir}

  const idAt = (x, y) => { for (const [id, p] of down) if (p.x === x && p.y === y) return id; return null; };
  const free = (x, y) => inside(x, y) && !fixed(x, y) && idAt(x, y) === null;

  function put(id, x, y) {
    const was = down.get(id);
    down.set(id, { x, y, ...(was?.as ? { as: was.as } : {}) });
    onDown(id, x, y);
  }
  function advance() {
    const [dx, dy] = cursor.dir === 'across' ? [1, 0] : [0, 1];
    let { x, y } = cursor;
    do { x += dx; y += dy; } while (inside(x, y) && !free(x, y));
    cursor = inside(x, y) ? { ...cursor, x, y } : null;
  }

  return {
    get down() { return down; },
    get sel() { return sel; },
    get cursor() { return cursor; },
    idAt,
    /** A tile in the rack. */
    tapTile(id) {
      if (sel === id) { sel = null; return 'drop'; }
      if (sel !== null && down.has(sel)) { // swap with the one picked up from the grid
        const p = down.get(sel);
        down.delete(sel);
        sel = null;
        put(id, p.x, p.y);
        return 'put';
      }
      if (sel === null && cursor) {
        put(id, cursor.x, cursor.y);
        advance();
        return 'put';
      }
      sel = id;
      return 'pick';
    },
    /** A square. Returns what happened, or null when nothing did. */
    tapSquare(x, y) {
      if (!inside(x, y) || fixed(x, y)) return null;
      const there = idAt(x, y);
      if (there !== null) {
        cursor = null;
        if (sel === null) { sel = there; return 'pick'; }
        if (sel === there) { sel = null; return 'drop'; }
        const from = down.get(sel);
        const mover = sel;
        sel = null;
        down.delete(there);
        put(mover, x, y);
        if (from) put(there, from.x, from.y);
        return 'put';
      }
      if (sel !== null) {
        const id = sel;
        sel = null;
        cursor = null;
        put(id, x, y);
        return 'put';
      }
      if (cursor?.x === x && cursor.y === y) cursor = cursor.dir === 'across' ? { x, y, dir: 'down' } : null;
      else cursor = { x, y, dir: cursor?.dir || 'across' };
      return 'cursor';
    },
    /** Back to the rack: the picked-up tile, or all of them. */
    take(id) { down.delete(id); if (sel === id) sel = null; },
    clear() { down = new Map(); sel = null; cursor = null; },
    letter(id, as) { const p = down.get(id); if (p) p.as = as; },
    load(entries) { down = new Map(entries); sel = null; cursor = null; },
    /** Forget tiles you no longer have, and ones whose square was taken. */
    keepOnly(ids) {
      for (const [id, p] of down) if (!ids.has(id) || fixed(p.x, p.y)) down.delete(id);
      if (sel !== null && !ids.has(sel)) sel = null;
      if (cursor && !free(cursor.x, cursor.y)) cursor = null;
    },
    deselect() { sel = null; cursor = null; },
    /** "x,y" -> letter for the tiles that are down. */
    grid(letterOf) { return new Map([...down].map(([id, p]) => [key(p.x, p.y), p.as || letterOf(id)])); },
  };
}
