// The "How to play" sheet for Beadlock. It follows the room's settings.
import { boardSvg, pieceSvg } from './art.js';
import { LEVELS } from './levels.js';

export function howTo(settings = {}) {
  const ex = LEVELS[0];
  return `
  <section class="rules bl-rules">
    <h3>The goal</h3>
    <p>Fit the loose pieces together so every socket holds exactly one bead. No gaps, no overlaps.</p>
    ${settings.mode === 'free'
      ? `<p>Free play is the empty board and all twelve pieces. There are lots of ways to fill it.</p>${boardSvg('.'.repeat(55), { cls: 'ex' })}`
      : settings.set === 'shapes'
        ? '<p>Shapes are smaller boards with nothing placed. You get exactly the pieces that fill them.</p>'
        : `<p>The paler pieces are locked in place. Yours fill the open side.</p>${boardSvg(ex.start, { loose: '', cls: 'ex', label: 'A puzzle with its locked pieces' })}`}

    <h3>Moving pieces</h3>
    <ul>
      <li><b>Drag</b> a piece onto the board. The sockets it will land in light up, and it snaps in when you let go. Drag it off to take it back.</li>
      <li>Or <b>tap</b> a piece to pick it, then tap a socket to put it there.</li>
      <li><b>Tap it again</b> to turn it, or use Rotate and Flip: <span class="mini-row">${pieceSvg(9, 0)}${pieceSvg(9, 1)}${pieceSvg(9, 4)}</span></li>
      <li>While you’re dragging, tap anywhere with a second finger to turn the piece in your hand.</li>
    </ul>

    <h3>With friends</h3>
    <p>Everyone gets the same puzzle on their own phone and starts together. ${settings.finish === 'first' ? 'The race ends as soon as someone solves it.' : 'The first to solve it wins, and the rest can keep going until everyone’s done.'} You see how many beads the others have down, never where. ${settings.hints ? 'Hints are on, and the results show who used them.' : 'Hints are off in races.'}</p>
    <p>Stuck in a race? <b>Give up</b> stops your board without stopping anyone else’s.</p>

    <h3>On your own</h3>
    <p>Tap <b>Puzzles</b> to pick any challenge. The ones you’ve solved are marked. <b>Hint</b> puts one piece where it belongs, or tells you when something has to come out first.</p>
  </section>`;
}
