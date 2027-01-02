// Three Rows on the TV: a column per player with their three rows, face down
// until everyone has locked in, then turned over a row at a time.

import { describe, ROWS, SIZE, ROW_NAME } from './poker.js';
import { cardHtml, slotHtml, backHtml, pointsHtml, signed, names, createReveal } from './view.js';
import { catImg, moodCat } from '../../core/ui/cats.js';
import { setHtml, escapeHtml, fmtClock, plural, BOT_ICON } from '../../core/ui/html.js';

export function createTableView(root, ctx) {
  root.classList.add('tr', 'tr-table');
  root.innerHTML = `
    <header class="arena-head"><div data-r="status" class="status"></div><div data-r="clock" class="clock" hidden></div></header>
    <main data-r="cols" class="tr-cols"></main>
    <footer class="cheat"><b>Strongest first</b> Straight flush · Four of a kind · Full house · Flush · Straight · Three of a kind · Two pair · Pair · High card</footer>
    <div data-r="over" class="tr-tv-over" hidden>
      <div class="overlay-card">
        <div data-r="goIcon" class="go-mood"></div>
        <h2 data-r="goTitle"></h2>
        <table class="scores"><thead><tr><th>Player</th><th>Points</th><th>Wins tonight</th></tr></thead><tbody data-r="goRows"></tbody></table>
      </div>
    </div>`;
  const $ = (r) => root.querySelector(`[data-r="${r}"]`);
  let V = null;
  let meta = {};
  const reveal = createReveal(() => render());
  const nameOf = (pid) => V?.players.find((p) => p.id === pid)?.name ?? 'Someone';

  function column(p) {
    const step = reveal.step;
    const shown = V.phase !== 'arrange';
    const pts = V.result?.points[p.id];
    const score = V.phase === 'reveal' && step < 4 ? p.score - pts.total : p.score;
    const online = ctx.isOnline(p.id);
    const tag = !shown ? `<span class="role ${p.ready ? 'ready' : ''}">${p.ready ? 'Ready' : 'Arranging'}</span>` : step >= 4 ? pointsHtml(pts.total) : '';
    const rows = ROWS.map((r, i) => {
      const up = shown && step > i;
      const cards = up ? V.sets[p.id][r].map((c) => cardHtml(c, V.phase === 'reveal' && step < 4 ? 'fresh' : '')).join('') : (shown || p.ready ? backHtml() : slotHtml()).repeat(SIZE[r]);
      return `<div class="tr-trow"><div class="tr-cards">${cards}</div><div class="tr-cap">${up ? `<span>${escapeHtml(describe(V.sets[p.id][r]))}</span>${pointsHtml(pts[r])}` : `<span>${ROW_NAME[r]}</span>`}</div></div>`;
    }).join('');
    return `<section class="tr-col${online ? '' : ' offline'}">
      <div class="tr-who"><span class="name">${catImg(ctx.catOf?.(p.id), { cls: 'seat-cat', game: 'threerows', fallback: p.bot ? BOT_ICON : '' })}<span>${escapeHtml(p.name)}</span></span>${tag}<b class="tr-score">${signed(score, '')}</b></div>${rows}</section>`;
  }

  function render() {
    if (!V) return;
    $('cols').dataset.n = V.players.length;
    setHtml($('cols'), V.players.map(column).join(''));
    const hand = `Hand ${V.handNo} of ${V.handsTotal}`;
    let text = '';
    if (V.phase === 'arrange') text = `Waiting for <em>${names(V.waiting.map(nameOf))}</em>`;
    else if (reveal.step < 4) text = reveal.step ? `${ROW_NAME[ROWS[reveal.step - 1]]} row` : 'Cards on the table';
    else text = V.result.sweeps.length ? V.result.sweeps.map((w) => `<em>${escapeHtml(nameOf(w.by))}</em> swept ${escapeHtml(nameOf(w.over))}`).join(', ') + ' (+3)' : 'Points are in';
    setHtml($('status'), `${hand} · ${text}`);
    const over = V.phase === 'over';
    $('over').hidden = !over;
    if (!over) return;
    setHtml($('goIcon'), V.champions.map((p) => moodCat(ctx.catOf?.(p), 'delighted', 'threerows')).join(''));
    $('goTitle').textContent = V.champions.length > 1 ? `${V.champions.map(nameOf).join(' and ')} tie!` : `${nameOf(V.champions[0])} wins!`;
    setHtml($('goRows'), V.players.slice().sort((a, b) => b.score - a.score).map((p) => `<tr><td>${escapeHtml(p.name)}</td><td>${signed(p.score, '')}</td><td>${p.wins}</td></tr>`).join(''));
  }

  function renderClock() {
    const el = $('clock');
    const c = meta.clock;
    if (!V || !c || V.phase !== 'arrange') return (el.hidden = true);
    const ms = Math.max(0, c.left - (Date.now() - c.at));
    el.hidden = false;
    el.textContent = fmtClock(ms);
    el.classList.toggle('low', ms <= 10000);
  }
  const clockInterval = setInterval(renderClock, 250);

  return {
    update(v, m = {}) {
      const prev = V;
      V = v;
      meta = m;
      reveal.sync(prev, v);
      render();
      renderClock();
    },
    destroy() {
      clearInterval(clockInterval);
      reveal.stop();
      root.innerHTML = '';
      root.classList.remove('tr', 'tr-table');
    },
  };
}
