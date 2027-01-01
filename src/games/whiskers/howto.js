// The "How to play" sheet for Whiskers. It follows the room's settings (the
// target and stacking). Real mini cards so the examples look like the game.

import { miniCard, colorChip } from './card-view.js';

const row = (ids) => `<span class="mini-row">${ids.map((c) => miniCard(c)).join('')}</span>`;

export function howTo(settings = {}) {
  const T = settings.target || 200;
  const stacking = settings.stacking === true;
  return `
  <section class="rules wk-rules">
    <h3>The goal</h3>
    <p>Be the first to play all your cards. Whoever goes out scores the cards left in everyone else’s hands. First to <b>${T}</b> points wins the match.</p>

    <p>Everyone is dealt 7 cards, or 5 when nine or more are playing.</p>

    <h3>The cards</h3>
    <p>Four colours, each with its own emblem: ${colorChip('P')} ${colorChip('F')} ${colorChip('Y')} ${colorChip('M')}. Each has numbers 0 to 9 and three action cards:</p>
    <ul class="combo-list">
      <li>${row(['FNa'])} <b>Nap</b>: the next player is skipped.</li>
      <li>${row(['YZa'])} <b>Zoomies</b>: play turns round the other way. With two players it works like a nap.</li>
      <li>${row(['MDa'])} <b>Swipe +2</b>: the next player draws 2 and misses their turn.</li>
      <li>${row(['Wa'])} <b>Calico</b>: goes on anything. You pick the colour that comes next.</li>
      <li>${row(['Xa'])} <b>Calico +4</b>: goes on anything, you pick the colour, and the next player draws 4 and misses their turn.</li>
    </ul>

    <h3>Your turn</h3>
    <ol>
      <li>Play one card that matches the top of the discard by <b>colour</b> or by <b>number or symbol</b>, or play a calico.</li>
      <li>On ${row(['P7a'])}: ${row(['P2a'])} (same colour) or ${row(['M7a'])} (same number) or ${row(['Wa'])}.</li>
      <li>Or draw a card instead. If the card you drew fits, you can play it straight away, or keep it. If it doesn’t fit, your turn is over.</li>
    </ol>
    ${stacking ? `
    <h3>Stacking (on)</h3>
    <p>Hit with a ${row(['FDa'])}? Play another swipe or a calico +4 on top, and the next player has to take the lot. A calico +4 can only be stacked with another +4. Can’t stack: draw everything waiting for you, and your turn is over.</p>` : ''}

    <h3>Meow!</h3>
    <p>When you play your second-to-last card, tap <b>Meow!</b> first. Forget, and until the next player makes a move anyone can <b>catch</b> you: you draw 2. You can still save yourself by meowing late, before someone catches you.</p>

    <h3>Scoring</h3>
    <p>The round ends as soon as someone plays their last card. They score every card left in the other hands: numbers count their value, naps, zoomies and swipes 20, calicos 50. Then the next round is dealt, one seat further round.</p>

    <h3>Tips</h3>
    <ul>
      <li>Hang on to calicos for when nothing else fits.</li>
      <li>Someone down to one or two cards? Hit them with a nap or a swipe, and change the colour away from what they just played.</li>
      <li>On your phone, cards you can play lift up with a green edge.</li>
    </ul>
  </section>`;
}
