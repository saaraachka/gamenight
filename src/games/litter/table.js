// Letter Litter on the TV: everyone's crossword growing at the same time.
import { miniGrid } from './view.js';
import { catImg, moodCat } from '../../core/ui/cats.js';
import { setHtml, escapeHtml, fmtClock, plural, BOT_ICON } from '../../core/ui/html.js';

export function createTableView(root, ctx) {
  root.classList.add('lt', 'lt-table');
  root.innerHTML = '<header class="arena-head"><div data-r="status" class="status"></div><div data-r="pile" class="lt-pile"></div><div data-r="clock" class="clock" hidden></div></header><main data-r="seats" class="lt-seats"></main>';
  const $ = (r) => root.querySelector(`[data-r="${r}"]`);
  let V = null;
  let meta = {};

  function render() {
    if (!V) return;
    const over = V.phase === 'over';
    const name = (pid) => escapeHtml(V.players.find((p) => p.id === pid)?.name ?? 'Someone');
    const e = V.lastEvent;
    setHtml($('status'), over
      ? `<em>${V.champions.map(name).join(' and ')}</em> ${V.champions.length > 1 ? 'tie!' : V.timeUp ? 'wins with fewest loose tiles!' : 'used every tile and wins!'}`
      : V.lastLap ? 'Last lap: first to use everything wins'
      : e?.type === 'draw' ? `<em>${name(e.pid)}</em> used everything. Everyone draws!`
      : e?.type === 'swap' ? `<em>${name(e.pid)}</em> swapped one tile for three` : 'Build your crossword!');
    setHtml($('pile'), over ? '' : `<b>${V.pile}</b> ${V.pile === 1 ? 'tile' : 'tiles'} left`);
    $('seats').dataset.n = V.players.length;
    setHtml($('seats'), V.players.map((p) => `<section class="lt-seat${over && V.champions.includes(p.id) ? ' won' : ''}${ctx.isOnline(p.id) ? '' : ' offline'}"><div class="who">${over && V.champions.includes(p.id) ? moodCat(ctx.catOf?.(p.id), 'delighted', 'litter', 'seat-cat') : catImg(ctx.catOf?.(p.id), { cls: 'seat-cat', game: 'litter', fallback: p.bot ? BOT_ICON : '' })}<span class="name">${escapeHtml(p.name)}</span><span class="n${p.left ? '' : ' done'}">${p.left ? plural(p.left, 'loose tile') : 'All used'}</span></div><div class="box">${miniGrid(p.grid, 9)}</div></section>`).join(''));
    renderClock();
  }
  function renderClock() {
    const c = meta.clock;
    $('clock').hidden = !V || V.phase !== 'play' || !c || !V.settings.timer;
    if ($('clock').hidden) return;
    const ms = Math.max(0, c.left - (Date.now() - c.at));
    $('clock').textContent = fmtClock(ms);
    $('clock').classList.toggle('low', ms <= 30000);
  }
  const timer = setInterval(renderClock, 250);
  return {
    update(v, m = {}) { V = v; meta = m; render(); },
    destroy() { clearInterval(timer); root.innerHTML = ''; root.classList.remove('lt', 'lt-table'); },
  };
}
