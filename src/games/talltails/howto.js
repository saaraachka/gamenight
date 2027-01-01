export const howTo = (settings = {}) => `
  <section class="rules tt-rules">
    <h3>Write a bluff</h3>
    <p>Everyone gets the same true fact with a piece missing. Make up an ending that sounds real.</p>
    <h3>Find the truth</h3>
    <p>All the bluffs are mixed in with the real answer. Tap the one you believe, then confirm. You can't pick your own.</p>
    <h3>Scoring</h3>
    <ul><li><b>2 points</b> for finding the truth.</li><li><b>1 point</b> for every person who falls for your bluff.</li><li>The last of the ${settings.questions || 5} questions counts double.</li></ul>
    <h3>Good to know</h3>
    <ul><li>If two people write the same bluff, both score from it.</li><li>If you happen to write the real answer, you'll be asked for another.</li><li>Once more than half the room is done, anyone who's finished can move things on.</li></ul>
  </section>`;
