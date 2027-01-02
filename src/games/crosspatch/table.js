// Crosspatch on the TV: the board as tall as the screen, with the scores and
// the latest words beside it.
import { boardHtml, logLine, leftLine } from './view.js';
import { BONUS } from './board.js';
import { catImg, moodCat } from '../../core/ui/cats.js';
import { setHtml, escapeHtml, fmtClock, plural, BOT_ICON } from '../../core/ui/html.js';

export function createTableView(root, ctx) {
  root.classList.add('cp', 'cp-table');
  root.innerHTML = `
    <div data-r="board" class="cp-board"></div>
    <aside class="cp-side">
      <header class="arena-head"><div data-r="status" class="status"></div><div data-r="clock" class="clock" hidden></div></header>
      <ul data-r="seats" class="cp-seats"></ul>
      <ol data-r="log" class="cp-log"></ol>
      <footer class="cp-key">${Object.entries(BONUS).map(([b, o]) => `<span><i class="cp-sq b${b}"><small>${b}</small></i>${o.name}</span>`).join('')}</footer>
    </aside>`;
  const $ = (r) => root.querySelector(`[data-r="${r}"]`);
  let V = null;
  let meta = {};
  const nameOf = (pid) => V.players.find((p) => p.id === pid)?.name ?? 'Someone';

  function render() {
    if (!V) return;
    const over = V.phase === 'over';
    setHtml($('board'), boardHtml(V.board, { last: V.last }));
    const won = V.champions.map((p) => escapeHtml(nameOf(p)));
    setHtml($('status'), over ? `<em>${won.join(' and ')}</em> ${won.length > 1 ? 'tie!' : 'wins!'}` : `<em>${escapeHtml(nameOf(V.turn))}</em>’s turn`);
    const list = over ? V.players.slice().sort((a, b) => b.score - a.score) : V.players;
    setHtml($('seats'), list.map((p) => `<li class="${p.id === V.turn || (over && V.champions.includes(p.id)) ? 'up' : ''}${ctx.isOnline(p.id) ? '' : ' offline'}">${over && V.champions.includes(p.id) ? moodCat(ctx.catOf?.(p.id), 'delighted', 'crosspatch', 'seat-cat') : catImg(ctx.catOf?.(p.id), { cls: 'seat-cat', game: 'crosspatch', fallback: p.bot ? BOT_ICON : '' })}<span class="name">${escapeHtml(p.name)}</span><small>${over ? '' : V.bag ? '' : plural(p.tiles, 'tile')}</small><b>${p.score}</b></li>`).join(''));
    setHtml($('log'), over ? `<li>${escapeHtml(leftLine(V.ending, nameOf))}</li>` : V.log.slice(-4).reverse().map((e) => `<li>${logLine(e, nameOf)}</li>`).join('') + `<li class="bag">${V.bag ? `${plural(V.bag, 'tile')} left in the bag` : 'The bag is empty'}</li>`);
    renderClock();
  }
  function renderClock() {
    const c = meta.clock;
    $('clock').hidden = !V || V.phase !== 'playing' || !c;
    if ($('clock').hidden) return;
    const ms = Math.max(0, c.left - (Date.now() - c.at));
    $('clock').textContent = fmtClock(ms);
    $('clock').classList.toggle('low', ms <= 15000);
  }
  const timer = setInterval(renderClock, 250);
  return {
    update(v, m = {}) { V = v; meta = m; render(); },
    destroy() { clearInterval(timer); root.innerHTML = ''; root.classList.remove('cp', 'cp-table'); },
  };
}
