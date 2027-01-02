// The "How to play" sheet, with the room's own settings.
import { miniGrid } from './view.js';

const SHOW = [[0, 1, 'W'], [1, 1, 'H'], [2, 1, 'I'], [3, 1, 'S'], [4, 1, 'K'], [5, 1, 'E'], [6, 1, 'R'], [2, 0, 'L'], [2, 2, 'T'], [2, 3, 'T'], [2, 4, 'E'], [2, 5, 'R'], [4, 0, 'O'], [6, 2, 'U'], [6, 3, 'G']];
export function howTo(settings = {}) {
  return `<section class="rules">
    <h3>The goal</h3>
    <p>Use up all your tiles in a crossword of your own, before anyone else does. There are no turns: everyone builds at once.</p>
    <div class="lt-show">${miniGrid(SHOW)}</div>
    <h3>Playing</h3>
    <ul>
      <li>You start with <b>${settings.hand || 15} tiles</b>. Words read across or down, and they all have to join up. Move things around as much as you like.</li>
      <li>Used everything? Tap <b>Everyone draws</b>. Every player gets one more tile, ready or not.</li>
      <li>Stuck with a horrible letter? Tap it, then <b>Swap 1 for 3</b>. It goes back in the pile and you get three others.</li>
      <li>When there aren't enough tiles left to go round, the first to use everything taps <b>Finish</b> and wins.</li>
      <li>Your words are checked when you draw or finish. Any that aren't in the word list turn red.</li>
    </ul>
    <h3>Placing tiles</h3>
    <ul>
      <li>Tap a tile, then a square.</li>
      <li>Or the quick way: tap an empty square first, then tap letters and they go down in a row. Tap the square again to go down instead of across.</li>
      <li>Tap a tile in your crossword to move it, swap it with another, or take it back.</li>
    </ul>
    ${settings.timer ? `<p>There's a time limit of ${settings.timer / 60} minutes. If nobody has finished by then, fewest loose tiles wins.</p>` : ''}
  </section>`;
}
