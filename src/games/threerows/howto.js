// The "How to play" sheet, with real mini cards and the room's own settings.
import { cardHtml } from './view.js';

const row = (ids) => `<span class="mini-row">${ids.split(' ').map((c) => cardHtml(c, 'mini')).join('')}</span>`;

export function howTo(settings = {}) {
  return `
  <section class="rules tr-rules">
    <h3>The goal</h3>
    <p>Split your 13 cards into three poker hands that beat everyone else's.</p>

    <h3>Your three rows</h3>
    <ul>
      <li><b>Front</b>, 3 cards: your weakest ${row('14S 14D 11C')}</li>
      <li><b>Middle</b>, 5 cards ${row('8C 7D 6S 5H 4C')}</li>
      <li><b>Back</b>, 5 cards: your strongest ${row('13H 13S 13D 9S 9C')}</li>
    </ul>
    <p>Each row has to be at least as strong as the one in front of it. When you're happy, tap <b>Lock in</b>. Once everyone has, all the cards go down.</p>

    <h3>Which hand is stronger?</h3>
    <ol class="ladder">
      <li><b>Straight flush</b> in a row, one suit ${row('9H 8H 7H 6H 5H')}</li>
      <li><b>Four of a kind</b> ${row('9S 9H 9C 9D 4S')}</li>
      <li><b>Full house</b> three and a pair ${row('13H 13S 13D 9S 9C')}</li>
      <li><b>Flush</b> one suit ${row('13C 11C 8C 6C 2C')}</li>
      <li><b>Straight</b> five in a row ${row('8C 7D 6S 5H 4C')}</li>
      <li><b>Three of a kind</b> ${row('7S 7H 7D 12C 3S')}</li>
      <li><b>Two pair</b> ${row('11S 11D 5H 5C 14S')}</li>
      <li><b>Pair</b> ${row('10S 10H 13D 7C 2S')}</li>
      <li><b>High card</b> ${row('14H 12C 9D 6S 3H')}</li>
    </ol>
    <p>Same kind? Higher cards win. Suits never break a tie. Aces are high, but A-2-3-4-5 counts as the lowest straight. The front row can only be three of a kind, a pair or a high card.</p>

    <h3>Scoring</h3>
    <ul>
      <li>Your front is compared with each other player's front, middle with middle, back with back. <b>1 point</b> for each one you win, taken from that player. Ties are worth nothing.</li>
      <li>Win <b>all three rows</b> against someone and you take <b>3 more</b> from them.</li>
      ${settings.bonuses ? `<li>Bonuses are <b>on</b>. Winning a row with one of these pays extra: three of a kind in front <b>+2</b>, full house in the middle <b>+1</b>, four of a kind in the middle or back <b>+3</b>, straight flush in the middle or back <b>+4</b>.</li>` : ''}
      <li>Most points after ${settings.hands === 1 ? 'the hand' : `${settings.hands || 5} hands`} wins. Scores can go below zero.</li>
    </ul>

    <h3>Tips</h3>
    <ul>
      <li>Build the back first, then the middle, and see what's left for the front.</li>
      <li>Don't put everything at the back. A pair in front wins a lot of rows.</li>
      <li>Not sure? <b>Suggest</b> lays out one good way, and you can change it.</li>
    </ul>
  </section>`;
}
