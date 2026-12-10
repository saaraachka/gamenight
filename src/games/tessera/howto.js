// "How to play" for Tessera, with real tiles. Follows the room's joker rule.

import { miniRow, shapeSvg } from './tile-view.js';
import { INITIAL_MELD_POINTS } from './sets.js';

export function howTo(settings = {}) {
  const strict = settings.strictJokers !== false;
  const colors = [['violet', 'circle'], ['coral', 'triangle'], ['teal', 'square'], ['saffron', 'diamond']];
  return `<section class="rules ts-rules">
  <h3>The goal</h3>
  <p>Be the first to get every tile off your rack and onto the table, in sets.</p>

  <h3>The tiles</h3>
  <p>Numbers 1 to 13 in four colors, two of each, plus two jokers. Each color has its own shape, so you never need to tell colors apart by color alone:</p>
  <ul class="tile-guide">${colors.map(([c, shape]) => `<li><span class="swatch c-${c}">${shapeSvg(c)}</span><b>${c[0].toUpperCase() + c.slice(1)}</b> <small>${shape}</small></li>`).join('')}
    <li>${miniRow(['Ja'])}<b>Joker</b> <small>stands in for any tile</small></li>
  </ul>

  <h3>Sets</h3>
  <ul class="combo-list">
    <li>${miniRow(['k7a', 'r7a', 'o7a'])}<span><b>Group</b>: 3 or 4 of one number, all different colors</span></li>
    <li>${miniRow(['b4a', 'b5a', 'b6a', 'b7a'])}<span><b>Run</b>: 3 or more in a row, one color (1 does not follow 13)</span></li>
    <li>${miniRow(['r9a', 'Ja', 'r11a'])}<span>A joker fills a gap. Here it is the coral 10.</span></li>
  </ul>

  <h3>Your turn</h3>
  <ol>
    <li>Drag tiles from your rack onto the table, or tap a tile and then tap where it goes. Tap the strip under the table to start a new set.</li>
    <li>Press <b>Commit</b> when every set on the table is valid. Sets with a problem turn red and say why.</li>
    <li>Can't or don't want to play? Press <b>Draw</b>: you take a tile and your turn ends. When the pool is empty it becomes <b>Pass</b>.</li>
  </ol>

  <h3>Your first meld</h3>
  <p>Your first play must be worth at least <b>${INITIAL_MELD_POINTS} points</b> (add up the numbers), using only tiles from your rack. You can't touch the sets already on the table until you've melded.</p>

  <h3>Reworking the table</h3>
  <p>After your first meld, the whole table is yours to rearrange: split runs, move tiles between sets, add to groups, as long as every set is valid when you commit and you've played at least one tile from your rack. Tiles on the table can't go back to your rack.</p>
  <ul class="combo-list">
    <li>${miniRow(['k3a', 'k4a', 'k5a', 'k6a', 'k7a'])}<span>plus your violet 5…</span></li>
    <li>${miniRow(['k3a', 'k4a', 'k5b'])}${miniRow(['k5a', 'k6a', 'k7a'])}<span>…splits into two runs.</span></li>
  </ul>
  <p>While you edit, letters show where each table tile came from, and <b>Undo</b> and <b>Reset</b> take your changes back.</p>

  <h3>Jokers on the table</h3>
  ${strict
    ? '<p>This table plays the <b>strict</b> rule: to take a joker off the table you must play, from your rack, the exact tile it stands for, and the joker must go into a set again in the same turn. You can\'t take jokers before your first meld.</p>'
    : '<p>This table plays the <b>loose</b> rule: jokers on the table move like any other tile, as long as every set is valid at the end of your turn.</p>'}

  <h3>Winning and scoring</h3>
  <p>The first player to empty their rack wins the round. Everyone else loses the value of the tiles left in their rack (joker = 30) and the winner gains the total. Play goes on to decide 2nd, 3rd and 4th place. If the pool runs out and nobody can play, the lowest rack wins.</p>
  <p><small>Timer: if it runs out, your unfinished changes are undone and you draw a tile.</small></p>
</section>`;
}
