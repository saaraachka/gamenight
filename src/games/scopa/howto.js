// The "How to play" sheet for Scopa, from the original repo. It follows the
// room's card style (Italian or French).
// Plain HTML with real mini cards so the examples look like the game.

import { cardHtml, suitIcon, getDeckStyle, setDeckStyle } from './card-view.js';

const row = (ids) => `<span class="mini-row">${ids.map((c) => cardHtml(c, { cls: 'mini' })).join('')}</span>`;

export function howTo(settings) {
  if (settings?.deck) setDeckStyle(settings.deck);
  const fr = getDeckStyle() === 'french';
  const faces = fr ? '<b>J</b> = 8, <b>Q</b> = 9, <b>K</b> = 10' : '<b>Fante</b> (F) = 8, <b>Cavallo</b> (C) = 9, <b>Re</b> (R) = 10';
  const coins = fr ? `diamonds ${suitIcon('D')}` : `coins (Denari ${suitIcon('D')})`;
  return `
  <section class="rules sc-rules">
    <h3>The goal</h3>
    <p>Capture cards from the table. Points come from <b>sweeping the table clean</b> and from what's in your pile at the end of each hand. First to <b>11</b> wins the match (the host can set 16 or 21).</p>

    <h3>The deck</h3>
    <p>40 cards: ace to 7, plus three face cards in each suit. Every card has a value: ace = 1, numbers as printed, ${faces}.</p>
    <p class="order-line suits">${suitIcon('D')} ${suitIcon('C')} ${suitIcon('S')} ${suitIcon('B')}</p>
    ${fr ? '' : '<p class="small-note">Coins, cups, swords and clubs.</p>'}

    <h3>A hand</h3>
    <ol>
      <li>Four cards go face up on the table. Everyone gets three.</li>
      <li>On your turn, play <b>one card</b>. It either <b>captures</b> or gets <b>laid down</b> on the table.</li>
      <li>When everyone's out of cards, three more each, until the deck runs out.</li>
      <li>Cards still on the table at the end go to whoever captured last.</li>
    </ol>

    <h3>Capturing</h3>
    <ul class="combo-list">
      <li><b>Same value:</b> ${row(['7S'])} takes ${row(['7B'])}</li>
      <li><b>Adds up:</b> ${row(['7S'])} takes ${row(['3C', '4D'])}</li>
    </ul>
    <ul>
      <li>If a card of the <b>same value</b> is on the table, you must take that one on its own, not a sum. ${row(['5S'])} on ${row(['5C', '2D', '3B'])} takes only the ${row(['5C'])}</li>
      <li>If you <i>can</i> capture, you <b>have to</b>. Two choices? You pick.</li>
      <li>Can't capture? Your card stays on the table, and someone else may grab it.</li>
    </ul>

    <h3>Scopa!</h3>
    <p>Take <b>every card</b> on the table in one go and that's a <b>scopa</b>: 1 point, right away. (Except with the very last card of the hand.)</p>

    <h3>Scoring at the end of each hand</h3>
    <ul class="combo-list">
      <li><b>Scope</b> 1 point each</li>
      <li><b>Most cards</b> 1 point</li>
      <li><b>Most ${coins}</b> 1 point</li>
      <li><b>Settebello</b> the 7 of ${fr ? 'diamonds' : 'coins'} ${row(['7D'])} 1 point</li>
      <li><b>Primiera</b> 1 point (see below)</li>
    </ul>
    <p>A tie means nobody gets that point.</p>

    <h3>Primiera</h3>
    <p>Take your best card in each suit and add up their primiera values. Highest total wins. You need at least one card in every suit to count.</p>
    <p class="order-line"><b>7</b>=21 · 6=18 · A=16 · 5=15 · 4=14 · 3=13 · 2=12 · faces=10</p>
    <p>So it's really about <b>sevens</b>, then sixes and aces.</p>

    <h3>Tips</h3>
    <ul>
      <li>Watch what you leave behind. If the table adds up to 10 or less, the next player can sweep it with one card.</li>
      <li>Coins and sevens are worth grabbing even in small captures.</li>
      <li>Laying down a face card is usually safest: it's hard to build onto.</li>
      <li>Stuck? Tap <b>💡 Hint</b> on your phone.</li>
    </ul>
  </section>`;
}
