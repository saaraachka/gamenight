// The "How to play" sheet for Big Two, from the original repo.
// Plain HTML with real mini cards so the examples look like the game.

import { cardHtml } from './card-view.js';

const row = (ids) => `<span class="mini-row">${ids.map((c) => cardHtml(c, { cls: 'mini' })).join('')}</span>`;

export function howTo() {
  return `
  <section class="rules b2-rules">
    <h3>The goal</h3>
    <p>Be the first to get rid of all your cards.</p>

    <h3>Card order</h3>
    <p class="order-line"><b>3</b> 4 5 6 7 8 9 10 J Q K A <b>2</b></p>
    <p>2 is the <b>highest</b> rank, 3 is the lowest. When two cards have the same rank, the suit decides:</p>
    <p class="order-line suits"><span class="r">♦</span> &lt; <span>♣</span> &lt; <span class="r">♥</span> &lt; <span>♠</span></p>
    <p>So ${row(['3D'])} is the lowest card in the game and ${row(['15S'])} is the highest.</p>

    <h3>What you can play</h3>
    <ul class="combo-list">
      <li><b>Single</b> ${row(['9H'])}</li>
      <li><b>Pair</b> two of a rank ${row(['9C', '9S'])}</li>
      <li><b>Three of a kind</b> ${row(['6D', '6H', '6S'])}</li>
      <li><b>Five-card hand</b> (see below)</li>
    </ul>
    <p>No four-card plays: four of a kind only counts as a five-card hand, with any fifth card.</p>

    <h3>Taking turns</h3>
    <ol>
      <li>Whoever has the ${row(['3D'])} goes first, and their first play must include it.</li>
      <li>Each next player must play the <b>same number of cards</b>, and it has to be <b>higher</b>. Singles beat singles, pairs beat pairs, and so on.</li>
      <li>Can't beat it, or don't want to? <b>Pass.</b> You can still play on your next turn.</li>
      <li>When everyone else passes, the last person who played clears the table and <b>leads anything</b> they like.</li>
    </ol>

    <h3>Which is higher?</h3>
    <ul>
      <li><b>Singles:</b> higher rank wins; same rank, higher suit wins. ${row(['7S'])} beats ${row(['7H'])}</li>
      <li><b>Pairs:</b> higher rank; same rank, whichever pair has the ♠ (or highest suit). ${row(['9C', '9S'])} beats ${row(['9D', '9H'])}</li>
      <li><b>Three of a kind:</b> higher rank.</li>
    </ul>

    <h3>Five-card hands, low to high</h3>
    <ol class="ladder">
      <li><b>Straight</b> five in a row, any suits ${row(['4D', '5S', '6H', '7C', '8D'])}<small>Runs from 3-4-5-6-7 up to 10-J-Q-K-A. No 2s in straights. Ties: highest card wins.</small></li>
      <li><b>Flush</b> five of one suit ${row(['3H', '7H', '9H', '11H', '13H'])}<small>Ties: highest card wins.</small></li>
      <li><b>Full house</b> three + a pair ${row(['8D', '8C', '8S', '4H', '4S'])}<small>Ties: the higher three of a kind wins.</small></li>
      <li><b>Four of a kind</b> + any card ${row(['12D', '12C', '12H', '12S', '5D'])}</li>
      <li><b>Straight flush</b> a straight in one suit ${row(['5C', '6C', '7C', '8C', '9C'])}</li>
    </ol>
    <p>Any five-card hand beats any lower kind: a flush beats every straight, a full house beats every flush.</p>

    <h3>Scoring</h3>
    <p>When someone goes out, everyone else scores <b>1 point per card</b> left in their hand (×2 with 10 or more, ×3 with 13 or more). Points are bad: lowest total wins the night.</p>

    <h3>Tips</h3>
    <ul>
      <li>2s and aces are your trump cards. Save them to win a trick when you need the lead.</li>
      <li>Getting rid of five cards at once is huge. Look for straights and flushes early.</li>
      <li>Watch for anyone down to <b>1 card</b>: don't lead a low single into them.</li>
      <li>Stuck? Tap <b>Hint</b> on your phone to see a play that works.</li>
    </ul>
  </section>`;
}
