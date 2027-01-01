// Tall Tails on the TV: the question big, who's still thinking, then every
// answer with who wrote it and who fell for it.
import { catImg } from '../../core/ui/cats.js';
import { setHtml, escapeHtml, fmtClock } from '../../core/ui/html.js';
import { questionHtml } from './phone.js';

export function createTableView(root, ctx) {
  root.classList.add('tt', 'tt-table');
  root.innerHTML = '<header><b data-r="title"></b><span data-r="clock" class="tt-clock" hidden></span><span data-r="no"></span></header><p data-r="q" class="tt-q"></p><div data-r="main" class="tt-main"></div><div data-r="seats" class="tt-seats"></div>';
  const $ = (r) => root.querySelector(`[data-r="${r}"]`);
  let V = null; let meta = {};
  const P = (pid) => V.players.find((p) => p.id === pid);
  const cat = (pid) => catImg(ctx.catOf?.(pid), { cls: 'tt-cat', game: 'talltails', fallback: '' });
  const who = (ids) => ids.map((p) => escapeHtml(P(p)?.name ?? 'Someone')).join(', ');

  function render() {
    const over = V.phase === 'over';
    const shown = V.phase === 'reveal';
    root.dataset.phase = V.phase;
    $('title').textContent = { write: 'Make up an ending on your phone', pick: 'Which one is true?', reveal: 'The truth is out', over: `${V.champions.map((p) => P(p)?.name).join(' and ')} ${V.champions.length > 1 ? 'tie for the win!' : 'wins!'}` }[V.phase];
    $('no').textContent = over ? '' : `${V.no} of ${V.total}${V.double ? ' · double points' : ''}`;
    $('q').hidden = over;
    const truth = V.choices.find((c) => c.truth);
    setHtml($('q'), questionHtml(V.question, truth ? truth.text : null));
    let main = '';
    if (V.phase === 'pick' || shown) {
      main = `<div class="tt-list" style="--cols:${V.choices.length > 8 ? 3 : 2}">${V.choices.map((c, i) => `<div class="tt-choice${c.truth ? ' truth' : ''}" style="--i:${i}">${escapeHtml(c.text)}${shown ? `<small>${c.truth ? 'The truth' : c.by.length ? `by ${who(c.by)}` : 'House bluff'}${c.picked.length ? ` · ${c.truth ? 'found by' : 'fooled'} ${who(c.picked)}` : ''}</small>` : ''}</div>`).join('')}</div>`;
    }
    setHtml($('main'), main);
    const order = over || shown ? V.players.slice().sort((a, b) => b.score - a.score) : V.players;
    setHtml($('seats'), order.map((p) => `<div class="tt-seat${p.in ? ' in' : ''}${V.champions.includes(p.id) ? ' champ' : ''}${p.gone || !ctx.isOnline(p.id) ? ' off' : ''}">${cat(p.id)}<span>${escapeHtml(p.name)}</span>${p.in ? '<i>✓</i>' : ''}${p.gain && shown ? `<small>+${p.gain}</small>` : ''}<b>${p.score}</b></div>`).join(''));
  }
  function renderClock() {
    const el = $('clock'); const c = meta.clock;
    if (!V || !c || !V.waiting.length) return (el.hidden = true);
    const left = Math.max(0, c.left - (Date.now() - c.at));
    el.hidden = false; el.textContent = fmtClock(left); el.classList.toggle('low', left <= 10000);
  }
  const t = setInterval(renderClock, 250);
  return {
    update(v, m = {}) { V = v; meta = m; render(); renderClock(); },
    destroy() { clearInterval(t); root.innerHTML = ''; root.classList.remove('tt', 'tt-table'); delete root.dataset.phase; },
  };
}
