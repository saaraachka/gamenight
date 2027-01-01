export const howTo = (settings = {}) => `
  <section class="rules hb-rules">
    <h3>Cough one up</h3>
    <p>You get a silly question on your phone. Write the funniest answer you can. Up to six players answer two each round; bigger groups answer one.</p>
    <h3>Vote</h3>
    <p>Two answers to the same question go head to head, without names, and everyone else votes. If you wrote one, sit back and look innocent.</p>
    <h3>Scoring</h3>
    <ul><li>Each vote shares out a pot: <b>100 points</b> in round 1, 200 in round 2, and so on.</li><li>Get every vote (two or more) for a clean sweep: <b>a quarter of the pot on top</b>.</li><li>If nobody answers against you, you get half the pot.</li><li>Same answer as your rival? That's a jinx, and nobody scores.</li></ul>
    <h3>The final</h3>
    <p>After ${settings.rounds === 1 ? 'the first round' : `${settings.rounds || 2} rounds`}, everyone answers the same question and votes for a favourite, for the biggest pot of the game.</p>
    <h3>Good to know</h3>
    <p>Once more than half the room is done, anyone who's finished can move things on.</p>
  </section>`;
