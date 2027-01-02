// Bits shared by the phone and the TV.
import { pointsFor } from './engine.js';

export const num = (n) => Number(n || 0).toLocaleString('en-US');
/** Words in columns by what they're worth, best first. */
export function wordList(words, max = 999) {
  if (!words?.length) return '<p class="muted">None this time</p>';
  const more = words.length - max;
  return `<ul class="an-words">${words.slice(0, max).map((w) => `<li class="w${w.length}"><b>${w.toUpperCase()}</b><span>${num(pointsFor(w))}</span></li>`).join('')}${more > 0 ? `<li class="more">and ${more} more</li>` : ''}</ul>`;
}
