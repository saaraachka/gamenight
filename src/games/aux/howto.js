export const howTo = (settings = {}) => `
  <section class="rules">
    <h3>Pick a song</h3>
    <p>Everyone gets the same prompt. Search for a song, tap it, then lock it in. You can change your mind until the last person is in.</p>
    <h3>Listen</h3>
    <p>A clip of every song plays, without saying who picked it. The host taps Next to go to the next one. Music plays on the TV, or on the host's phone if there's no TV. Playing from somewhere else? Turn on “Play here” to hear it on your own phone.</p>
    <h3>Vote</h3>
    <p>Tap your favorite, then confirm. You can't vote for your own.</p>
    <h3>Scoring</h3>
    <ul><li><b>1 point</b> for each vote your song gets.</li><li><b>2 more</b> for the most votes of the round. Ties all get it.</li><li>The last of the ${settings.rounds || 3} rounds counts double.</li><li>If two people pick the same song, it plays once and both score.</li></ul>
    <h3>Good to know</h3>
    <ul><li>Clips are about 30 seconds, and the music service chooses which part.</li><li>Dropped out? Open the room again and your points are still there. New people can join at any time.</li><li>Once more than half the room is done, anyone who's finished can move things on.</li></ul>
  </section>`;
