// A letter tile, the same piece in all the word games.
export const letterTile = (l, { id = null, points = null, cls = '', tag = 'span', blank = false } = {}) => `<${tag} class="ltile ${blank ? 'blank ' : ''}${cls}"${id === null ? '' : ` data-tile="${id}"`}${tag === 'button' ? ` type="button" aria-label="${l === '?' ? 'Blank tile' : l}"` : ''}>${l === '?' ? '' : l}${points === null ? '' : `<i>${points}</i>`}</${tag}>`;
export const letterRow = (word, o = {}) => `<span class="lrow">${[...word.toUpperCase()].map((l) => letterTile(l, o)).join('')}</span>`;
