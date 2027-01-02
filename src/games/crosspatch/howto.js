// The "How to play" sheet.
import { letterTile } from '../../core/words/tile.js';
import { TILES, BONUS, ALL_SEVEN, RACK } from './board.js';

export function howTo(settings = {}) {
  const worth = {};
  for (const [l, [, p]] of Object.entries(TILES)) if (l !== '?') (worth[p] ||= []).push(l);
  return `<section class="rules cp-rules">
    <h3>The goal</h3>
    <p>Everyone builds one crossword together. Each word you add scores points, and the most points wins.</p>
    <h3>Your turn</h3>
    <ul>
      <li>You always have <b>${RACK} tiles</b>. Put some down in one line to make a word, then tap <b>Play</b>. You get new ones from the bag.</li>
      <li>The first word goes through the middle. After that, every word has to join one on the board.</li>
      <li>Every new word you make counts, including the little ones sideways, and they all have to be in the word list. If one isn't, you'll be told and can try something else.</li>
      <li>Can't find anything? <b>Swap</b> some tiles or <b>Pass</b>. Both use up your turn.</li>
    </ul>
    <h3>Placing tiles</h3>
    <ul>
      <li>Tap a tile, then a square. Or tap a square first, then the letters in order; tap the square again to go down instead of across.</li>
      <li>You can try things out while you wait for your turn. Nobody sees them.</li>
      <li>The two blank tiles can be any letter, for no points.</li>
    </ul>
    <h3>Points</h3>
    <ul class="cp-worth">${Object.entries(worth).sort((a, b) => a[0] - b[0]).map(([p, ls]) => `<li><b>${p}</b><span>${ls.map((l) => letterTile(l, { cls: 'mini' })).join('')}</span></li>`).join('')}</ul>
    <p class="cp-key">${Object.entries(BONUS).map(([b, o]) => `<span><i class="cp-sq b${b}"><small>${b}</small></i>${o.name}</span>`).join('')}</p>
    <p>A bonus square counts once, for the tile that first lands on it. The middle doubles the first word. Using all ${RACK} tiles at once is worth <b>${ALL_SEVEN} more</b>.</p>
    <h3>The end</h3>
    <p>It's over when the bag is empty and someone has used their last tile, or when everyone passes or swaps twice in a row. Tiles you're left with come off your score, and go to whoever went out.</p>
    ${settings.timer ? `<p>You have ${settings.timer / 60} minute${settings.timer === 60 ? '' : 's'} a turn. If it runs out, you pass.</p>` : ''}
  </section>`;
}
