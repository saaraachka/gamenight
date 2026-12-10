// The "How to play" sheet for Mahjong, from the original repo. It mentions
// the room's minimum faan when there is one.
// Plain HTML with real mini tiles so the examples look like the game.

import { tileHtml } from './tile-view.js';
import { basePoints } from './hand.js';
import { CLAIM_SECONDS } from './engine.js';

const row = (ids) => `<span class="mini-row">${ids.map((t) => tileHtml(t, { cls: 'mini' })).join('')}</span>`;
const range = (s) => [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => s + n);

export function howTo(settings) {
  const min = Number(settings?.minFaan) || 0;
  return `
  <section class="rules mj-rules">
    <h3>The goal</h3>
    <p>Be the first to make a complete hand: <b>four sets and one pair</b> (14 tiles). Then call <b>Mahjong!</b></p>
    <p>${row(['c2', 'c3', 'c4'])}${row(['d7', 'd7', 'd7'])}${row(['b5', 'b6', 'b7'])}${row(['h1', 'h1', 'h1'])}${row(['w2', 'w2'])}</p>

    <h3>The tiles</h3>
    <ul class="tile-guide">
      <li><b>Dots</b> 1 to 9 ${row(range('d'))}</li>
      <li><b>Bamboo</b> 1 to 9 (the 1 is a bird) ${row(range('b'))}</li>
      <li><b>Characters</b> 1 to 9 (the top is the number; 萬 means ten thousand) ${row(range('c'))}</li>
      <li><b>Winds</b> East, South, West, North ${row(['w1', 'w2', 'w3', 'w4'])}</li>
      <li><b>Dragons</b> Red, Green, White ${row(['h1', 'h2', 'h3'])}</li>
      <li><b>Bonus tiles</b> flowers and seasons ${row(['f1', 'f2', 's3', 's4'])}<br><small>These are never played. When you draw one it's set aside for you automatically and replaced. Your own number (East 1, South 2, West 3, North 4) is worth a bonus.</small></li>
    </ul>
    <p>There are four of every tile (one of each bonus tile). The small number in the corner is there to help you read them.</p>

    <h3>Sets</h3>
    <ul class="combo-list">
      <li><b>Chow</b> three in a row, same suit ${row(['b3', 'b4', 'b5'])}</li>
      <li><b>Pung</b> three the same ${row(['c8', 'c8', 'c8'])}</li>
      <li><b>Kong</b> four the same (counts as a pung; you draw an extra tile) ${row(['w1', 'w1', 'w1', 'w1'])}</li>
      <li><b>Pair</b> two the same, you need exactly one ${row(['h3', 'h3'])}</li>
    </ul>
    <p>Winds and dragons can't make chows, only pungs, kongs and pairs.</p>

    <h3>A turn</h3>
    <ol>
      <li>You draw a tile automatically. Now you have 14.</li>
      <li><b>Tap a tile</b> to pick it, then <b>Discard</b> (or tap it a second time). Your new tile sits on the right, slightly apart.</li>
      <li>If the new tile completes your hand, the big <b>Mahjong!</b> button lights up instead.</li>
    </ol>

    <h3>Calling a discard</h3>
    <p>When someone discards a tile you can use, your phone buzzes and shows buttons. You have ${CLAIM_SECONDS} seconds.</p>
    <ul>
      <li><b>Mahjong!</b> if it completes your hand. Anyone can.</li>
      <li><b>Pung</b> or <b>Kong</b> if you hold two (or three) of it. Anyone can, even out of turn.</li>
      <li><b>Chow</b> if it finishes a run, but only when you're the <b>next player</b> after the discarder.</li>
    </ul>
    <p>The set goes face up in front of you, then you discard. Mahjong beats Pung/Kong, which beats Chow. Calling skips the players in between.</p>
    <p>You can also make a kong from your own tiles right after drawing: four in your hand, or a fourth tile for a pung you already called.</p>

    <h3>Scoring (faan)</h3>
    <p>A winning hand is worth <b>faan</b> (points of value). Some tables need a minimum, like 1 or 3 faan, before you're allowed to call Mahjong. ${min ? `<b>This table needs ${min} faan.</b>` : 'This table lets any complete hand win.'}</p>
    <ul class="faan-list">
      <li><span>Self-drawn (you drew the winning tile)</span><b>1</b></li>
      <li><span>Concealed hand (you called no sets)</span><b>1</b></li>
      <li><span>No bonus tiles · your own flower · your own season</span><b>1 each</b></li>
      <li><span>Pung of dragons</span><b>1 each</b></li>
      <li><span>Pung of your seat wind · of the round wind</span><b>1 each</b></li>
      <li><span>All chows</span><b>1</b></li>
      <li><span>Winning on the last tile · on a kong draw</span><b>1</b></li>
      <li><span>All pungs</span><b>3</b></li>
      <li><span>Mixed one suit (one suit plus winds/dragons)</span><b>3</b></li>
      <li><span>Seven pairs (concealed)</span><b>4</b></li>
      <li><span>Small three dragons (two pungs + a pair)</span><b>5</b></li>
      <li><span>Pure one suit (no winds or dragons)</span><b>7</b></li>
      <li><span>Big three dragons</span><b>8</b></li>
      <li><span>All honors · all terminals (1s and 9s) · small four winds</span><b>10</b></li>
      <li><span>Thirteen orphans · big four winds</span><b>13 (limit)</b></li>
    </ul>
    <p>Faan turn into points: 0 faan = ${basePoints(0)}, 1 = ${basePoints(1)}, 2 = ${basePoints(2)}, 3 = ${basePoints(3)}, 4 = ${basePoints(4)}, 5 = ${basePoints(5)}, 6 = ${basePoints(6)}, 7 = ${basePoints(7)}… up to ${basePoints(13)}. If you win on a discard, the discarder pays you <b>double</b>. If you draw it yourself, <b>everyone</b> pays you. Highest total wins the night.</p>

    <h3>Dealer and winds</h3>
    <p>The dealer is East (東) and starts with 14 tiles. Seats go East, South, West, North in turn order. The dealer keeps the deal after winning or a drawn hand; otherwise it moves to the next player. After everyone has dealt, the round wind moves on (East round, then South…).</p>
    <p>If the wall runs out before anyone wins, the hand is a draw. Nobody pays.</p>

    <h3>Tips</h3>
    <ul>
      <li>Tap <b>💡 Hint</b> for a suggested discard and how close you are.</li>
      <li>Once you're one tile away, your phone lists exactly which tiles would win.</li>
      <li>Throw away lonely winds and dragons early, unless you have a pair of them.</li>
      <li>Watch the discards (on the TV, or on your phone's table view): if three of a tile are already out, don't wait on the fourth.</li>
    </ul>
  </section>`;
}
