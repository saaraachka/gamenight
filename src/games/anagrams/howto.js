// The "How to play" sheet, with the room's own settings.
import { letterRow } from '../../core/words/tile.js';
import { POINTS } from './engine.js';
import { num } from './view.js';

const mini = (w) => letterRow(w, { cls: 'mini' });
export function howTo(settings = {}) {
  const t = settings.time || 60;
  const n = settings.letters || 6;
  return `<section class="rules">
    <h3>The goal</h3>
    <p>Everyone gets the same ${n} letters and ${t === 60 ? 'one minute' : t === 120 ? 'two minutes' : `${t} seconds`}. Find as many words in them as you can. Long ones are worth a lot more.</p>
    <p>From ${mini('PLANET')} you could make ${mini('NAP')}, ${mini('PLATE')} or ${mini('LEAPT')}.</p>
    <h3>Playing</h3>
    <ul>
      <li>Tap letters to spell a word, then <b>Enter</b>. Tap a letter in your word to take it out.</li>
      <li>Three letters or more, and each tile once per word.</li>
      <li><b>Shuffle</b> moves the letters around, which helps when you're stuck.</li>
      <li>Nobody sees your words until time's up. If two of you find the same word, you both get the points.</li>
    </ul>
    <h3>Points</h3>
    <ul>${Object.entries(POINTS).filter(([l]) => l <= n).map(([l, p]) => `<li>${l} letters: <b>${num(p)}</b></li>`).join('')}</ul>
    <p>${settings.rounds === 1 ? 'One set of letters, highest score wins.' : `${settings.rounds || 3} sets of letters. The highest total wins.`}</p>
  </section>`;
}
