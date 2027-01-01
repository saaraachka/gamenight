// Beadlock on the TV: the puzzle everyone is racing on, and each player's cat
// with how many beads they have down. Where the beads are stays secret until
// the race is over; then every board is shown.

import { boardSvg } from './art.js';
import { levelById } from './levels.js';
import { lettersOf } from './engine.js';
import { LETTERS } from './pieces.js';
import { ordinal, fmtTime } from './phone.js';
import { catImg } from '../../core/ui/cats.js';
import { setHtml, escapeHtml, fmtClock, plural } from '../../core/ui/html.js';

const SETTLE_MS = 1200;

export function createTableView(root, ctx) {
  root.classList.add('bl', 'bl-table');
  root.innerHTML = `
    <main class="arena">
      <header class="arena-head"><div data-r="status" class="status"></div><div data-r="clock" class="clock" hidden></div><span data-r="roundInfo" class="round-info"></span></header>
      <div data-r="board" class="board"></div>
      <div data-r="seats" class="seats"></div>
      <div data-r="banner" class="banner" aria-live="polite"></div>
    </main>
    <div data-r="over" class="bl-tv-over" hidden><div class="overlay-card">
      <h2 data-r="goTitle"></h2><p data-r="goText" class="muted"></p>
      <div data-r="goRows" class="go-rows"></div>
      <p class="muted small">The host starts the next puzzle from their phone.</p>
    </div></div>`;
  const $ = (r) => root.querySelector(`[data-r="${r}"]`);
  let V = null;
  let meta = {};
  let holdUntil = 0;
  let holdTimer = null;
  let bannerTimer = null;
  const nameOf = (pid) => V.players.find((p) => p.id === pid)?.name ?? 'Someone';
  const cat = (pid, cls) => catImg(ctx.catOf?.(pid), { cls, game: 'beadlock', fallback: '<span class="dot on"></span>' });
  const outText = (r) => ({ gaveUp: 'Gave up', left: 'Left', time: 'Out of time' }[r.out]);

  function render() {
    if (!V) return;
    const first = V.players.find((p) => p.result?.place === 1);
    const going = V.players.filter((p) => !p.result).length;
    setHtml($('status'), first ? `<em>${escapeHtml(first.name)}</em> solved it${V.phase === 'playing' ? `, ${going} still going` : ''}` : V.phase === 'over' ? 'Nobody solved it' : V.race ? 'First to fill every socket wins' : 'Fill every socket');
    $('roundInfo').textContent = V.level.name;
    setHtml($('board'), boardSvg(V.level.start, { loose: '', label: V.level.name }));
    setHtml($('seats'), V.players.map((p) => {
      const r = p.result;
      const off = !r && !ctx.isOnline(p.id) ? ' offline' : '';
      const tag = r?.place ? `<span class="tag done">${ordinal(r.place)} · ${fmtTime(r.ms)}</span>` : r ? `<span class="tag">${outText(r)}</span>` : `<b class="n">${p.filled}/${V.total}</b>`;
      return `<div class="seat${r?.place === 1 ? ' champ' : ''}${r && !r.place ? ' out' : ''}${off}">${cat(p.id, 'seat-cat')}<div class="who"><div class="name"><span>${escapeHtml(p.name)}</span>${tag}</div><span class="bar"><i style="width:${Math.round((p.filled / V.total) * 100)}%"></i></span></div></div>`;
    }).join(''));
    root.classList.toggle('crowd', V.players.length > 8);
    const showing = V.phase === 'over' && Date.now() >= holdUntil;
    $('over').hidden = !showing;
    if (!showing) return;
    $('goTitle').textContent = first ? `${first.name} ${V.race ? 'wins the race!' : 'solved it!'}` : 'Nobody solved this one';
    $('goText').textContent = `${V.level.name}${first ? ` in ${fmtTime(first.result.ms)}${first.hints ? ` with ${plural(first.hints, 'hint')}` : ''}` : ''}.`;
    const L = levelById(V.level.id);
    const rank = (p) => (p.result?.place || 100) * 100 - p.filled;
    setHtml($('goRows'), V.players.slice().sort((a, b) => rank(a) - rank(b)).map((p) => `<div class="go-one${p.result?.place === 1 ? ' won' : ''}">${boardSvg(lettersOf(L, p.board), { loose: p.result?.place ? LETTERS : L.loose, label: `${p.name}’s board` })}<div class="go-name">${cat(p.id, 'row-cat')}<b>${escapeHtml(p.name)}</b><span>${p.result?.place ? `${ordinal(p.result.place)} · ${fmtTime(p.result.ms)}` : `${p.filled}/${V.total}`}</span></div></div>`).join(''));
    $('goRows').style.setProperty('--n', V.players.length > 8 ? 6 : Math.min(4, V.players.length));
  }
  function renderClock() {
    const el = $('clock'); const c = meta.clock;
    if (!V || !c || V.phase !== 'playing') return (el.hidden = true);
    const left = Math.max(0, c.left - (Date.now() - c.at));
    el.hidden = false; el.textContent = fmtClock(left); el.classList.toggle('low', left <= 15000);
  }
  const clockInterval = setInterval(renderClock, 250);
  function banner(text, tone) {
    const el = $('banner');
    el.textContent = text; el.className = `banner show ${tone}`;
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => (el.className = `banner ${tone}`), 2400);
  }
  return {
    update(v, m = {}) {
      const prev = V;
      V = v; meta = m;
      const e = v.lastEvent;
      if (prev && e && e.seq !== prev.lastEvent?.seq) {
        if (e.type === 'win') banner(`${nameOf(e.pid)} solved it!`, 'good');
        else if (e.type === 'finish') banner(`${nameOf(e.pid)} is ${ordinal(e.place)}`, 'good');
        if (v.phase === 'over') { holdUntil = Date.now() + SETTLE_MS; clearTimeout(holdTimer); holdTimer = setTimeout(render, SETTLE_MS + 30); }
      }
      render(); renderClock();
    },
    destroy() {
      clearInterval(clockInterval); clearTimeout(bannerTimer); clearTimeout(holdTimer);
      root.innerHTML = ''; root.classList.remove('bl', 'bl-table');
    },
  };
}
