// Hairball on the TV: who's still writing, then the question with its answers
// side by side, then who wrote them and who voted for what.
import { catImg } from '../../core/ui/cats.js';
import { setHtml, escapeHtml, fmtClock, plural } from '../../core/ui/html.js';
import { verdict, roundName } from './phone.js';

export function createTableView(root, ctx) {
  root.classList.add('hb', 'hb-table');
  root.innerHTML = '<header><b data-r="title"></b><span data-r="clock" class="hb-clock" hidden></span><span data-r="no"></span></header><p data-r="q" class="hb-q"></p><div data-r="main" class="hb-main"></div><div data-r="seats" class="hb-seats"></div>';
  const $ = (r) => root.querySelector(`[data-r="${r}"]`);
  let V = null; let meta = {};
  const P = (pid) => V.players.find((p) => p.id === pid);
  const cat = (pid) => catImg(ctx.catOf?.(pid), { cls: 'hb-cat', game: 'hairball', fallback: '' });
  const name = (pid) => escapeHtml(P(pid)?.name ?? 'Someone');

  function render() {
    const over = V.phase === 'over';
    const shown = V.phase === 'result';
    root.dataset.phase = V.phase;
    $('title').textContent = {
      write: 'Answer on your phone',
      vote: V.final ? 'Vote for the funniest' : 'Which is funnier?',
      result: (shown && verdict(V)) || 'The votes are in',
      over: V.champions.length ? `${V.champions.map((p) => P(p)?.name).join(' and ')} ${V.champions.length > 1 ? 'tie for the win!' : 'wins!'}` : 'Nobody coughed anything up',
    }[V.phase];
    $('no').textContent = over ? '' : `${roundName(V)} · ${V.phase === 'write' || V.final ? `${V.pot} points${V.final ? '' : ' a question'}` : `${V.duel} of ${V.duels}`}`;
    $('q').hidden = over;
    $('q').textContent = V.prompt || (V.round === 1 ? 'Cough up something funny' : 'Cough up something funnier');
    const n = V.choices.length;
    const best = shown ? Math.max(...V.choices.map((c) => c.points)) : 0;
    root.classList.toggle('mid', n > 3 && n <= 6);
    root.classList.toggle('many', n > 6);
    root.classList.toggle('crowd', V.players.length > 9);
    setHtml($('main'), n ? `<div class="hb-list" style="--cols:${n <= 3 ? n : n === 4 ? 2 : n <= 9 ? 3 : 4}">${V.choices.map((c, i) => `<div class="hb-answer${best && c.points === best ? ' best' : ''}" style="--tilt:${i % 2 ? 0.8 : -0.8}deg"><span class="hb-text">${escapeHtml(c.text)}</span>${shown ? `<div class="hb-by">${c.by.map((p) => `${cat(p)}<b>${name(p)}</b>`).join('')}<i>+${c.points}</i></div>${n > 6 ? '' : `<div class="hb-votes">${plural(c.votes.length, 'vote')}${c.votes.map(cat).join('')}</div>`}` : ''}</div>`).join('')}</div>` : '');
    const order = over || shown ? V.players.slice().sort((a, b) => b.score - a.score) : V.players;
    setHtml($('seats'), order.map((p) => `<div class="hb-seat${p.in ? ' in' : ''}${V.champions.includes(p.id) ? ' champ' : ''}${p.gone || !ctx.isOnline(p.id) ? ' off' : ''}">${cat(p.id)}<span>${escapeHtml(p.name)}</span>${p.in ? '<i>✓</i>' : ''}${p.gain ? `<small>+${p.gain}</small>` : ''}<b>${p.score}</b></div>`).join(''));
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
    destroy() { clearInterval(t); root.innerHTML = ''; root.classList.remove('hb', 'hb-table', 'mid', 'many', 'crowd'); delete root.dataset.phase; },
  };
}
