// Tonight's standings, drawn the same on phones and the TV (sizes in CSS).
import { escapeHtml, setHtml, plural } from './html.js';
import { catImg } from './cats.js';
import { RULE } from '../night.js';

export const ordinal = (n) => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;

export function standingsHtml(night, { me = null, rule = true } = {}) {
  const top = night.rows[0]?.points || 1;
  const rows = night.rows.map((r) => `<li class="${r.place === 1 ? 'first' : ''}${r.dev === me ? ' me' : ''}"><span class="st-place">${r.place}</span>${catImg(r.cat, { cls: 'st-cat', fallback: '<span class="st-cat"></span>' })}<span class="st-who"><span class="st-name">${escapeHtml(r.name)}</span><span class="st-bar"><i style="width:${Math.round((r.points / top) * 100)}%"></i></span></span>${r.gain ? `<span class="st-gain">+${r.gain}</span>` : ''}<span class="st-pts"><b>${r.points}</b><small>${r.wins ? plural(r.wins, 'win') : 'no wins'}</small></span></li>`).join('');
  return `<ol class="standings${night.rows.length > 6 ? ' crowd' : ''}">${rows}</ol>${rule ? `<p class="st-rule">${RULE}</p>` : ''}`;
}
