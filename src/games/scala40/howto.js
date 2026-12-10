// The "How to play" sheet for Scala 40, written from the original repo's
// README. It follows the room's rule set (House or Classic).
// Plain HTML with real mini cards so the examples look like the game.

import { cardHtml } from './card-view.js';
import { rulesFor, OPEN_POINTS } from './melds.js';

const row = (ids) => `<span class="mini-row">${ids.map((c) => cardHtml(c, { cls: 'mini' })).join('')}</span>`;

export function howTo(settings) {
  const key = settings?.rules || 'house';
  const R = rulesFor(key);
  const house = key === 'house';
  const run = house ? ['4Ha', '5Ha', '6Ha', '7Ha'] : ['4Ha', '5Ha', '6Ha'];
  return `
  <section class="rules s4-rules">
    <h3>The goal</h3>
    <p>Get rid of your cards by laying them on the table in <b>sets</b> and <b>runs</b>. Whoever goes out first scores nothing; everyone else counts what's left in their hand. Reach the limit (101 unless the host chose otherwise) and you're out of the match. The last player left wins.</p>

    <h3>The cards</h3>
    <p>Two decks plus 4 jokers, 13 cards each. One card starts the discard pile; the rest is the deck.</p>

    <h3>Your turn</h3>
    <ol>
      <li><b>Draw</b> from the deck, or take the top card of the discard pile${house ? ' (from the turn after you open)' : ' (before you open, only if you open with it that turn)'}.</li>
      <li><b>Meld</b> if you can: lay new melds, add to any meld on the table, swap a joker.</li>
      <li><b>Discard</b> one card. That ends your turn. Discard your last card and you go out.</li>
    </ol>
    <p>Your phone plans the whole turn with you and only sends it when you discard, so you can try things and Undo.</p>

    <h3>Melds</h3>
    <ul class="combo-list">
      <li><b>Set</b> ${row(['7Sa', '7Ha', '7Ca'])} 3 or 4 of a rank, all different suits</li>
      <li><b>Run</b> ${row(run)} ${R.minRun}+ in a row, one suit</li>
      <li><b>Joker</b> ${row(['9Da', '9Ca', 'X1'])} one per meld, stands for the card it replaces</li>
    </ul>
    <p class="small-note">Aces go low (A-2-3) or high (Q-K-A), never around the corner (K-A-2).</p>

    <h3>Opening with ${OPEN_POINTS}</h3>
    <p>Your first melds must add up to at least <b>${OPEN_POINTS} points in one turn</b>, counting only your own new melds. Aces count 11 (1 in A-2-3), J Q K count 10, numbers their value, and a joker counts as the card it stands for.</p>
    <p>${row(['12Sa', '12Ha', '12Da'])} 30 + ${row(['3Ca', '4Ca', '5Ca', ...(house ? ['6Ca'] : [])])} ${house ? 18 : 12} = ${house ? 48 : 42}, enough to open.</p>
    <p>From your <b>next</b> turn on, you can add to any meld and lay melds of any value.</p>

    <h3>After you open</h3>
    <ul>
      <li><b>Swap a joker:</b> put the real card in its place and take the joker, but use it in a meld that same turn.</li>
      ${R.steal ? `<li><b>Borrow from the table:</b> take a card off any meld as long as what's left still holds (sets keep 3, runs keep ${R.minRun}). It has to go into a new meld with at least one card of your own, that same turn.</li>` : ''}
    </ul>

    <h3>Scoring</h3>
    <p>Going out scores 0. Everyone else adds up their hand: joker 25, ace 11, J Q K 10, others face value. Never opened? A flat <b>100</b>.</p>
    <p class="small-note">${R.name}${house ? ': runs of 4, borrowing from the table, discard pile after opening.' : ': runs of 3, no borrowing, discard pile any time.'} The host picks the rules in the lobby.</p>
  </section>`;
}
