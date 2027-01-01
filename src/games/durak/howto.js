// The "How to play" text for Durak. Plain HTML; reflects the room's settings.

export function howTo(settings = {}) {
  const deck = settings.fullDeck ? 'the full 52-card deck (2 to ace)' : 'a 36-card deck (6 to ace)';
  return `
  <section class="rules durak-rules">
    <h3>The goal</h3>
    <p>Get rid of all your cards. Nobody wins Durak: the last player still holding cards is the <b>durak</b>, the fool.</p>

    <h3>The deal</h3>
    <p>This game uses ${deck}. Everyone gets 6 cards. The next card is turned face up under the deck: its suit is <b>trumps</b> for the whole game. Aces are high.</p>
    <p>Whoever holds the lowest trump attacks first, against the player on their left.</p>

    <h3>Attacking and defending</h3>
    <ul>
      <li>The attacker leads any card.</li>
      <li>The defender beats it with a <b>higher card of the same suit</b>, or with <b>any trump</b> (a trump can only be beaten by a higher trump).</li>
      <li>Everyone else may then <b>throw in</b> more cards, but only ranks already on the table. The defender has to beat each one.</li>
      <li>An attack is never more than 6 cards, and never more cards than the defender is holding.</li>
    </ul>

    <h3>Big tables (7 to 12 players)</h3>
    <p>Two decks are shuffled together, and only the two players <b>either side of the defender</b> attack and throw in. Everyone else sits that bout out. Two identical cards don't beat each other.</p>

    <h3>Taking</h3>
    <p>If the defender can't, or won't, beat everything, they <b>take</b> every card on the table into their hand. The others may still throw in matching ranks as they pick up. Taking means losing your turn to attack: the player after you attacks next.</p>
    <p>If every card is beaten, those cards are discarded and the defender attacks next.</p>

    <h3>Drawing back up</h3>
    <p>After each attack, everyone below 6 cards draws back up from the deck, attacker first and defender last. The face-up trump is the last card drawn. Once the deck is empty, nobody draws and players who run out of cards are safe.</p>

    ${settings.transfer ? `<h3>Perevodnoy (on in this game)</h3>
    <p>Before beating anything, the defender may <b>pass the attack on</b> by adding a card of the same rank. The next player becomes the defender and has to beat all of it, or pass it on again. It only works if the new defender has enough cards to face the whole attack.</p>` : `<h3>Perevodnoy (off in this game)</h3>
    <p>With Perevodnoy on, the defender can pass an attack on to the next player by adding a card of the same rank instead of beating it.</p>`}
  </section>`;
}
