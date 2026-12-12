// Kozel's shared table for the TV: the snaking line with both open ends
// marked, everyone's seat (cat, tiles left, score), the bazaar and a
// scoreboard climbing towards the goat line. Between rounds it shows every
// hand and the scores; a blocked round gets the fish, and the end of the
// match gets the goat. Never shows a hand while a round is on.

import { createBoard } from './board.js';
import { backsHtml, backSvg, miniTile, escapeHtml, BOT_ICON } from './tile-view.js';
import { GOAT_SVG, FISH_SVG } from './art.js';
import { label } from './tiles.js';
import { catImg } from '../../core/ui/cats.js';
import { setHtml, fmtClock, plural } from '../../core/ui/html.js';

const SETTLE_MS = 1500; // the last tile stays on view before the scores come up
const FISH_MS = 2900; // the fish swims across first

export function createTableView(root, ctx) {
  root.classList.add('kz', 'kz-table');
  root.innerHTML = `
    <main class="arena">
      <header class="arena-head">
        <div data-r="status" class="status"></div>
        <div data-r="clock" class="clock" hidden></div>
        <span data-r="roundInfo" class="round-info"></span>
      </header>
      <div class="mid">
        <div class="felt">
          <div data-r="ends" class="ends-strip"></div>
          <div data-r="board" class="board-box"></div>
        </div>
        <aside class="side">
          <div data-r="bazaar" class="bazaar"></div>
          <div class="scoreboard">
            <h3>Score <span data-r="target" class="muted"></span></h3>
            <ol data-r="scores"></ol>
          </div>
        </aside>
      </div>
      <div data-r="seats" class="seats"></div>
      <div data-r="banner" class="banner" aria-live="polite"></div>
    </main>
    <div data-r="fish" class="kz-fish" hidden>
      <div class="fish-swim">${FISH_SVG}</div>
      <div class="fish-word"><b>Рыба!</b><span>Fish · nobody can play</span></div>
    </div>
    <div data-r="over" class="kz-tv-over" hidden>
      <div class="overlay-card">
        <div data-r="goIcon" class="go-icon"></div>
        <h2 data-r="goTitle"></h2>
        <p data-r="goText" class="muted"></p>
        <table class="scores">
          <thead><tr><th>Player</th><th>Left in hand</th><th>Pips</th><th>This round</th><th>Total</th><th></th></tr></thead>
          <tbody data-r="goRows"></tbody>
        </table>
        <p data-r="goNote" class="muted small"></p>
        <p data-r="goNext" class="muted small"></p>
      </div>
    </div>`;
  const $ = (r) => root.querySelector(`[data-r="${r}"]`);
  const board = createBoard($('board'), { maxUnit: 150, pad: 0.5 });

  let V = null;
  let meta = {};
  let holdUntil = 0; // overlay waits while the last tile (or the fish) shows
  let holdTimer = null;

  const nameOf = (pid) => V?.players.find((p) => p.id === pid)?.name ?? 'Someone';
  const player = (pid) => V?.players.find((p) => p.id === pid);
  const face = (pid, cls = 'seat-cat') => {
    const p = player(pid);
    return catImg(ctx.catOf?.(pid), { cls, game: 'kozel', fallback: p?.bot ? BOT_ICON : `<span class="dot ${ctx.isOnline(pid) ? 'on' : 'off'}"></span>` });
  };

  function render(prev) {
    if (!V || V.phase === 'lobby') return;
    renderStatus();
    renderBoard();
    renderSeats();
    renderSide();
    renderOver();
    $('roundInfo').textContent = `Round ${V.roundNumber} · goat at ${V.settings.target}`;
    announce(prev);
  }

  function renderStatus() {
    let s = '';
    if (V.phase === 'over') s = `Козёл! <em>${escapeHtml((V.goat || []).map(nameOf).join(' & '))}</em>`;
    else if (V.phase === 'scored') s = `Round ${V.roundNumber} over`;
    else if (!V.line.length) s = `<em>${escapeHtml(nameOf(V.turn))}</em> leads with the ${escapeHtml(label(V.lead.tile))}`;
    else if (V.drawing?.pid === V.turn) s = `<em>${escapeHtml(nameOf(V.turn))}</em> is drawing from the bazaar…`;
    else s = `<em>${escapeHtml(nameOf(V.turn))}</em> to play`;
    setHtml($('status'), s);
  }

  function renderBoard() {
    const why = { 'one-one': 'holds the 1·1', double: 'has the lowest double', highest: 'has the heaviest tile (no doubles out)' }[V.lead?.reason] || '';
    board.render(V, {
      label: V.phase === 'playing' && V.lead
        ? `<div class="lead-tile">${miniTile(V.lead.tile)}</div><p><b>${escapeHtml(nameOf(V.lead.pid))}</b> ${why} and opens the round.</p>`
        : '',
    });
    const E = V.ends;
    setHtml($('ends'), E
      ? `<span class="end-chip L"><small>Left end</small><b>${E.L}</b></span><span class="end-chip R"><small>Right end</small><b>${E.R}</b></span>`
      : '');
  }

  function renderSeats() {
    const html = V.order.map((pid) => {
      const p = player(pid);
      const acting = V.phase === 'playing' && V.turn === pid;
      const tags = [];
      if (acting && !V.line.length) tags.push('<span class="tag turn">Leads</span>');
      else if (acting) tags.push('<span class="tag turn">To play</span>');
      if (V.drawing?.pid === pid) tags.push(`<span class="tag draw">Drew ${V.drawing.count}</span>`);
      if (V.passed?.includes(pid)) tags.push('<span class="tag pass">Passed</span>');
      if (p.goats) tags.push(`<span class="tag goat">козёл ×${p.goats}</span>`);
      const off = !p.bot && !ctx.isOnline(pid) ? ' offline' : '';
      const cls = ['seat', acting ? 'acting' : '', V.goat?.includes(pid) ? 'is-goat' : '', off].filter(Boolean).join(' ');
      return `<div class="${cls}">${face(pid)}<div class="who"><div class="name"><span>${escapeHtml(p.name)}</span><b class="pts">${p.score}</b></div>`
        + `<div class="meta">${backsHtml(p.count, 9)}<span class="count">${plural(p.count, 'tile')}</span>${tags.join('')}</div></div></div>`;
    });
    setHtml($('seats'), html.join(''));
    $('seats').style.setProperty('--n', V.order.length);
  }

  function renderSide() {
    const n = V.bazaar ?? 0;
    const stack = Math.min(n, 5);
    setHtml($('bazaar'), `<div class="bz-stack" style="--k:${stack}">${Array.from({ length: Math.max(stack, 1) }, () => `<span class="kz-tile h back">${backSvg(false)}</span>`).join('')}</div>`
      + `<div class="bz-text"><b>${n}</b><span>${n ? 'in the bazaar' : 'Bazaar empty'}</span></div>`);
    $('bazaar').classList.toggle('empty', !n);
    const T = V.settings.target;
    $('target').textContent = `· goat at ${T}`;
    const rows = V.order.map(player).slice().sort((a, b) => b.score - a.score).map((p) => {
      const pct = Math.min(100, (p.score / T) * 100);
      const hot = p.score >= T * 0.8 ? 'hot' : '';
      return `<li class="${hot} ${V.goat?.includes(p.id) ? 'is-goat' : ''}"><span class="nm">${escapeHtml(p.name)}</span><b>${p.score}</b><span class="bar"><i style="width:${pct.toFixed(1)}%;--p:${pct.toFixed(0)}"></i></span></li>`;
    });
    setHtml($('scores'), rows.join(''));
  }

  function renderOver() {
    const R = V.roundResult;
    const done = (V.phase === 'scored' || V.phase === 'over') && !!R;
    const holding = done && Date.now() < holdUntil;
    $('over').hidden = !done || holding;
    const showFish = done && R.kind === 'fish' && holding && holdUntil - Date.now() <= FISH_MS + 50;
    $('fish').hidden = !showFish;
    if (!done || holding) return;
    const isOver = V.phase === 'over';
    const T = V.settings.target;
    const winners = R.winners.map(nameOf);
    const over = $('over');
    over.classList.toggle('goat-time', isOver);
    if (isOver) {
      const goats = V.goat || [];
      setHtml($('goIcon'), `<div class="goat-stage">${goats.map((pid) => `<div class="goat-on">${face(pid, 'goat-cat')}<div class="goat-pop">${GOAT_SVG}</div></div>`).join('')}</div>`);
      $('goTitle').innerHTML = `<span class="ru">Козёл!</span> ${escapeHtml(goats.map(nameOf).join(' & '))} ${goats.length > 1 ? 'are the goats' : 'is the goat'}`;
      $('goText').textContent = `Over ${T} after ${plural(V.roundNumber, 'round')}. ${R.kind === 'fish' ? 'The last round was a fish.' : `${winners[0]} went out in the last round.`}`;
    } else {
      setHtml($('goIcon'), R.kind === 'fish' ? `<div class="mini-fish">${FISH_SVG}</div>` : miniTile(V.lastPlay?.tile || '6-6', 'big'));
      $('goTitle').textContent = R.kind === 'fish'
        ? `Fish! ${winners.join(' & ')} ${winners.length > 1 ? 'tie' : 'wins'} with the fewest pips`
        : `${winners[0]} is out!`;
      const lead = V.players.slice().sort((a, b) => b.score - a.score)[0];
      $('goText').textContent = `Round ${V.roundNumber}. ${lead.name} is closest to the goat with ${lead.score} of ${T}.`;
    }
    const sideOf = new Map(R.sides.map((s) => [s.side, s]));
    const rows = R.rows.slice().sort((a, b) => sideOf.get(b.side).after - sideOf.get(a.side).after).map((r) => {
      const sd = sideOf.get(r.side);
      const won = sd.won;
      const tiles = r.hand.length ? r.hand.map((t) => miniTile(t)).join('') : '<span class="muted">out</span>';
      const zz = r.value === 25 && r.hand.length === 1 ? ' <i class="zz">0-0 = 25</i>' : '';
      const pct = Math.min(100, (sd.after / T) * 100);
      return `<tr class="${won ? 'won' : ''} ${V.goat?.includes(r.pid) ? 'goat-row' : ''}"><td class="pl">${face(r.pid, 'row-cat')}${escapeHtml(nameOf(r.pid))}</td><td class="hand">${tiles}</td>`
        + `<td>${r.value}${zz}</td><td>${won ? '<span class="win">won</span>' : `+${sd.added}`}</td><td class="total">${sd.after}</td>`
        + `<td class="barcell"><span class="bar"><i style="width:${pct.toFixed(1)}%;--p:${pct.toFixed(0)}"></i></span></td></tr>`;
    });
    setHtml($('goRows'), rows.join(''));
    $('goNote').textContent = R.kind === 'fish' && winners.length > 1 ? 'Tied for fewest pips: none of them score.' : 'Everyone except the winner adds the pips left in their hand.';
    $('goNext').textContent = isOver ? 'The host can deal a new match from their phone.' : 'The host deals the next round from their phone.';
  }

  function renderClock() {
    const el = $('clock');
    const c = meta.clock;
    if (!V || !c || V.phase !== 'playing') return (el.hidden = true);
    const left = Math.max(0, c.left - (Date.now() - c.at));
    el.hidden = false;
    el.textContent = fmtClock(left);
    el.classList.toggle('low', left <= 5000);
  }
  const clockInterval = setInterval(renderClock, 250);

  let bannerTimer = null;
  function banner(text, tone = '') {
    const el = $('banner');
    el.textContent = text;
    el.className = `banner show ${tone}`;
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => (el.className = `banner ${tone}`), 2400);
  }

  function announce(prev) {
    const e = V.lastEvent;
    if (!prev || !e || e.seq === prev.lastEvent?.seq) return;
    const n = nameOf;
    if (e.roundOver) return;
    if (e.type === 'start') banner(`Round ${e.round} · ${n(e.pid)} leads with the ${label(e.tile)}`, 'good');
    else if (e.type === 'play' && e.timedOut) banner(`${n(e.pid)} ran out of time`);
    else if (e.type === 'play' && e.drew >= 3) banner(`${n(e.pid)} drew ${e.drew} to find a ${label(e.tile)}`);
    else if (e.type === 'pass') banner(`${n(e.pid)} can't go and passes`, 'bad');
    else if (e.type === 'play' && e.left === 1) banner(`${n(e.pid)} has one tile left!`, 'good');
  }

  function onEvent(prev, v) {
    const e = v.lastEvent;
    if (!prev || !e || e.seq === prev.lastEvent?.seq || !e.roundOver) return;
    // Let the last tile land (and the fish swim) before the scores.
    holdUntil = Date.now() + (e.fish ? SETTLE_MS + FISH_MS : SETTLE_MS);
    clearTimeout(holdTimer);
    const tick = () => {
      render(null);
      if (Date.now() < holdUntil) holdTimer = setTimeout(tick, Math.min(400, holdUntil - Date.now() + 30));
    };
    holdTimer = setTimeout(tick, SETTLE_MS - 20);
  }

  const onResize = () => V && render(null);
  window.addEventListener('resize', onResize);

  return {
    update(v, m = {}) {
      const prev = V;
      V = v;
      meta = m;
      onEvent(prev, v);
      render(prev);
      renderClock();
    },
    destroy() {
      clearInterval(clockInterval);
      clearTimeout(bannerTimer);
      clearTimeout(holdTimer);
      window.removeEventListener('resize', onResize);
      board.destroy();
      root.innerHTML = '';
      root.classList.remove('kz', 'kz-table');
    },
  };
}
