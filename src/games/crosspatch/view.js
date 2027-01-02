// Bits shared by the phone and the TV.
import { key } from '../../core/words/grid.js';
import { letterTile } from '../../core/words/tile.js';
import { escapeHtml, plural } from '../../core/ui/html.js';
import { SIZE, MID, BONUS, ALL_SEVEN, bonusAt, pointsOf } from './board.js';

/** All 225 squares. `mine` are tiles being tried out; `last` the latest play. */
export function boardHtml(board, { last = null, mine = [], sel = null, cursor = null, tag = 'div' } = {}) {
  const trying = new Map(mine.map((p) => [key(p.x, p.y), p]));
  const recent = new Set((last || []).map(([x, y]) => key(x, y)));
  let html = '';
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const k = key(x, y);
      const t = board[k] || trying.get(k);
      const own = trying.has(k) && !board[k];
      const b = bonusAt(x, y);
      const mid = x === MID && y === MID;
      const cur = cursor?.x === x && cursor.y === y ? ` cur ${cursor.dir}` : '';
      const inner = t
        ? letterTile(t.l, { points: t.blank ? null : pointsOf(t.l), blank: t.blank, cls: own ? `mine ${trying.get(k).id === sel ? 'sel' : ''}` : recent.has(k) ? 'last' : '' })
        : cur ? '' : mid ? '<i class="mid"></i>' : b ? `<small>${b}</small>` : '';
      const label = t ? t.l : mid ? 'Middle square' : b ? BONUS[b].name : 'Empty square';
      html += `<${tag} class="cp-sq${b ? ` b${b}` : ''}${cur}" data-x="${x}" data-y="${y}"${tag === 'button' ? ` type="button" aria-label="${label}"` : ''}>${inner}</${tag}>`;
    }
  }
  return html;
}

export function logLine(e, nameOf) {
  const who = `<b>${escapeHtml(nameOf(e.pid))}</b>`;
  if (e.type === 'play') return `${who} played <b>${e.word}</b> for ${e.score}${e.all ? `, all seven tiles (+${ALL_SEVEN})` : ''}`;
  if (e.type === 'swap') return `${who} swapped ${plural(e.n, 'tile')}`;
  return `${who} passed`;
}
export function leftLine(ending, nameOf) {
  const out = ending?.out;
  if (!out) return 'Nobody could add a word, so the game ended. Leftover tiles came off everyone’s score.';
  return `${nameOf(out)} ${out && nameOf(out) === 'You' ? 'were' : 'was'} first out of tiles, and got everyone’s leftovers as points.`;
}
