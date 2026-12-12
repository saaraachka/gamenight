// The "How to play" sheet for Kozel. It follows the room's settings (the
// goat line and the 0-0 rule). Real mini tiles so the examples look like the game.

import { miniTile } from './tile-view.js';

const row = (ids) => `<span class="mini-row">${ids.map((t) => miniTile(t)).join('')}</span>`;

export function howTo(settings = {}) {
  const T = settings.target || 101;
  const zz = settings.zeroZero25 !== false;
  return `
  <section class="rules kz-rules">
    <h3>The goal</h3>
    <p>Get rid of your tiles. Whatever you're left holding when a round ends counts <b>against</b> you. Whoever reaches <b>${T}</b> first loses the match and is the <b>козёл</b>: the goat.</p>

    <h3>The tiles</h3>
    <p>A double-six set: 28 tiles, from ${row(['0-0'])} to ${row(['6-6'])}. Each tile is worth its pips: ${row(['3-5'])} is 8.</p>

    <h3>A round</h3>
    <ol>
      <li>Everyone gets 7 tiles. The rest go face down into the <b>bazaar</b>.</li>
      <li>Whoever holds the ${row(['1-1'])} opens with it. Nobody has it? The lowest double opens. No doubles out at all? The heaviest tile.</li>
      <li>Then take turns to the left. Lay one tile that <b>matches an open end</b> of the line, same number touching.</li>
      <li>Doubles go crosswise, and the line carries on from them. There are only ever two ends.</li>
    </ol>
    <ul class="combo-list">
      <li>Ends 3 and 5: ${row(['2-3'])} goes on the 3, ${row(['5-6'])} goes on the 5, ${row(['3-5'])} fits either (you pick).</li>
    </ul>

    <h3>Can't play?</h3>
    <p>Draw from the bazaar, one tile at a time, until something fits. If the bazaar is empty and nothing fits, you <b>pass</b>.</p>

    <h3>End of a round</h3>
    <ul>
      <li><b>Out!</b> Someone lays their last tile. Everyone else adds the pips left in their hand to their score.</li>
      <li><b>Рыба (fish)!</b> The line is blocked and nobody can play. Whoever holds the fewest pips wins the round, and everyone else adds theirs. A tie for fewest: none of the tied players score.</li>
      ${zz ? `<li>Caught holding only the ${row(['0-0'])}? It counts <b>25</b>, not 0.</li>` : ''}
    </ul>

    <h3>The goat</h3>
    <p>Scores add up from round to round. The first to <b>${T}</b> or more is the goat and the match is over. If two cross in the same round, the higher score is the goat.</p>

    <h3>Tips</h3>
    <ul>
      <li>Shed heavy tiles and doubles early: they're the ones that hurt when the round ends.</li>
      <li>Keep numbers you hold open on the line, so you can play next turn.</li>
      ${zz ? '<li>Don’t save the 0-0 for last.</li>' : ''}
      <li>On your phone, tiles that fit lift up with a green edge.</li>
    </ul>
  </section>`;
}
