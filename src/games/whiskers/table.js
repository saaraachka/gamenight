// Whiskers' shared table for the TV: the pile and the discard (the last few
// cards fanned, the current colour glowing round it, the direction of play
// swirling behind), everyone's seat (cat, cards left, score) and a
// scoreboard climbing towards the target. Between rounds it shows every hand
// and what it was worth. Never shows a hand while a round is on.

import { cardFace, backHtml, fanHtml, colorChip, escapeHtml, BOT_ICON, HUE } from './card-view.js';
import { label, sortHand, isWild, COLOR_NAME } from './cards.js';
import { catImg } from '../../core/ui/cats.js';
import { setHtml, fmtClock, plural } from '../../core/ui/html.js';

const SETTLE_MS = 1500; // the last card stays on view before the scores come up

export function createTableView(root, ctx) {
  root.classList.add('wk', 'wk-table');
  root.innerHTML = `
    <main class="arena">
      <header class="arena-head">
        <div data-r="status" class="status"></div>
        <div data-r="clock" class="clock" hidden></div>
        <span data-r="roundInfo" class="round-info"></span>
      </header>
      <div class="mid">
        <div data-r="felt" class="felt">
          <div data-r="swirl" class="swirl"></div>
          <div class="piles">
            <div class="pile-col"><div class="pile">${backHtml()}${backHtml('under')}${backHtml('under2')}</div><span data-r="pileN" class="pile-n"></span></div>
            <div data-r="discard" class="discard"></div>
          </div>
          <div data-r="now" class="now"></div>
        </div>
        <aside class="side">
          <div class="scoreboard">
            <h3>Score <span data-r="target" class="muted"></span></h3>
            <ol data-r="scores"></ol>
          </div>
        </aside>
      </div>
      <div data-r="seats" class="seats"></div>
      <div data-r="banner" class="banner" aria-live="polite"></div>
    </main>
    <div data-r="over" class="wk-tv-over" hidden>
      <div class="overlay-card">
        <div data-r="goIcon" class="go-icon"></div>
        <h2 data-r="goTitle"></h2>
        <p data-r="goText" class="muted"></p>
        <table class="scores">
          <thead><tr><th>Player</th><th>Left in hand</th><th>Worth</th><th>Total</th><th></th></tr></thead>
          <tbody data-r="goRows"></tbody>
        </table>
        <p data-r="goNext" class="muted small"></p>
      </div>
    </div>`;
  const $ = (r) => root.querySelector(`[data-r="${r}"]`);

  let V = null;
  let meta = {};
  let holdUntil = 0;
  let holdTimer = null;

  const nameOf = (pid) => V?.players.find((p) => p.id === pid)?.name ?? 'Someone';
  const player = (pid) => V?.players.find((p) => p.id === pid);
  const face = (pid, cls = 'seat-cat') => {
    const p = player(pid);
    return catImg(ctx.catOf?.(pid), { cls, game: 'whiskers', fallback: p?.bot ? BOT_ICON : `<span class="dot ${ctx.isOnline(pid) ? 'on' : 'off'}"></span>` });
  };

  function render(prev) {
    if (!V || V.phase === 'lobby') return;
    renderStatus();
    renderFelt();
    renderSeats();
    renderSide();
    renderOver();
    $('roundInfo').textContent = `Round ${V.roundNumber} · play to ${V.settings.target}`;
    announce(prev);
  }

  function renderStatus() {
    let s = '';
    if (V.phase === 'over') s = `<em>${escapeHtml(nameOf(V.champion))}</em> wins the match!`;
    else if (V.phase === 'scored') s = `Round ${V.roundNumber} over`;
    else if (V.stack) s = `<em>${escapeHtml(nameOf(V.turn))}</em>: stack it or draw ${V.stack}`;
    else if (V.deciding === V.turn) s = `<em>${escapeHtml(nameOf(V.turn))}</em> drew a card that fits…`;
    else s = `<em>${escapeHtml(nameOf(V.turn))}</em> to play`;
    setHtml($('status'), s);
  }

  function renderFelt() {
    const n = V.recent.length;
    setHtml($('discard'), V.recent.map((c, i) => cardFace(c, `${i === n - 1 ? 'top' : ''} f${n - 1 - i}`)).join(''));
    $('felt').style.setProperty('--hue', HUE[V.color]);
    $('pileN').textContent = `${V.pile} in the pile`;
    const swirl = $('swirl');
    swirl.classList.toggle('ccw', V.dir === -1);
    setHtml($('now'), `${colorChip(V.color, 'big')}${isWild(V.top) ? '<span class="picked">picked</span>' : ''}<span class="dir">${V.dir === 1 ? '↻ clockwise' : '↺ anticlockwise'}</span>${V.stack ? `<span class="stack">+${V.stack} waiting</span>` : ''}`);
  }

  function renderSeats() {
    const e = V.lastEvent;
    const html = V.order.map((pid) => {
      const p = player(pid);
      const acting = V.phase === 'playing' && V.turn === pid;
      const tags = [];
      if (acting) tags.push(`<span class="tag turn">${V.deciding === pid ? 'Deciding' : 'To play'}</span>`);
      if (V.dealer === pid) tags.push('<span class="tag deal">Dealer</span>');
      if (V.exposed === pid) tags.push('<span class="tag bad">Forgot to meow!</span>');
      else if (p.count === 1 && V.phase === 'playing') tags.push('<span class="tag meow">Meow!</span>');
      if (e?.skipped === pid && V.phase === 'playing') tags.push(`<span class="tag bad">${e.drew ? `+${e.drew.n}, skipped` : 'Skipped'}</span>`);
      if (p.wins) tags.push(`<span class="tag win">won ×${p.wins}</span>`);
      const off = !p.bot && !ctx.isOnline(pid) ? ' offline' : '';
      const cls = ['seat', acting ? 'acting' : '', V.champion === pid ? 'champ' : '', p.count === 1 ? 'last' : '', off].filter(Boolean).join(' ');
      return `<div class="${cls}">${face(pid)}<div class="who"><div class="name"><span>${escapeHtml(p.name)}</span><b class="pts">${p.score}</b></div>`
        + `<div class="meta">${fanHtml(p.count, 9)}<span class="count">${plural(p.count, 'card')}</span>${tags.join('')}</div></div></div>`;
    });
    setHtml($('seats'), html.join(''));
    $('seats').style.setProperty('--n', V.order.length);
    root.classList.toggle('crowd', V.order.length > 8);
  }

  function renderSide() {
    const T = V.settings.target;
    $('target').textContent = `· to ${T}`;
    const rows = V.order.map(player).slice().sort((a, b) => b.score - a.score).map((p) => {
      const pct = Math.min(100, (p.score / T) * 100);
      return `<li class="${V.champion === p.id ? 'champ' : ''}"><span class="nm">${escapeHtml(p.name)}</span><b>${p.score}</b><span class="bar"><i style="width:${pct.toFixed(1)}%"></i></span></li>`;
    });
    setHtml($('scores'), rows.join(''));
  }

  function renderOver() {
    const R = V.roundResult;
    const done = (V.phase === 'scored' || V.phase === 'over') && !!R;
    const holding = done && Date.now() < holdUntil;
    $('over').hidden = !done || holding;
    if (!done || holding) return;
    const isOver = V.phase === 'over';
    const T = V.settings.target;
    $('over').classList.toggle('champ-time', isOver);
    if (isOver) {
      setHtml($('goIcon'), `<div class="champ-cat">${face(V.champion, 'champ-face')}</div>`);
      $('goTitle').textContent = `${nameOf(V.champion)} wins the match!`;
      $('goText').textContent = `${V.scores?.[V.champion] ?? player(V.champion).score} points after ${plural(V.roundNumber, 'round')}. The last round was worth ${R.points}.`;
    } else {
      setHtml($('goIcon'), cardFace(V.top, 'big'));
      $('goTitle').textContent = `${nameOf(R.winner)} is out!`;
      $('goText').textContent = `Round ${V.roundNumber}: ${R.points} points from everyone’s cards. ${nameOf(R.winner)} is on ${R.after} of ${T}.`;
    }
    const rows = R.rows.slice().sort((a, b) => player(b.pid).score - player(a.pid).score).map((r) => {
      const won = r.pid === R.winner;
      const cards = r.hand.length ? sortHand(r.hand).map((c) => cardFace(c, 'mini')).join('') : '<span class="muted">out</span>';
      const total = player(r.pid).score;
      const pct = Math.min(100, (total / T) * 100);
      return `<tr class="${won ? 'won' : ''}"><td class="pl">${face(r.pid, 'row-cat')}${escapeHtml(nameOf(r.pid))}</td><td class="hand">${cards}</td>`
        + `<td>${won ? `<span class="win">+${R.points}</span>` : r.value}</td><td class="total">${total}</td>`
        + `<td class="barcell"><span class="bar"><i style="width:${pct.toFixed(1)}%"></i></span></td></tr>`;
    });
    setHtml($('goRows'), rows.join(''));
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
    if (!prev || !e || e.seq === prev.lastEvent?.seq || e.roundOver) return;
    const n = nameOf;
    if (e.type === 'start') banner(`Round ${e.round} · ${n(e.pid)} starts on the ${label(e.card)}`, 'good');
    else if (e.type === 'caught') banner(`${n(e.by)} caught ${n(e.pid)} without a meow! +${e.n}`, 'bad');
    else if (e.type === 'meow') banner(`${n(e.pid)}: Meow!`, 'good');
    else if (e.type === 'take') banner(`${n(e.pid)} takes ${e.n}`, 'bad');
    else if (e.type === 'draw' && e.timedOut) banner(`${n(e.pid)} ran out of time`);
    else if (e.type === 'play') {
      if (e.drew) banner(`${n(e.drew.pid)} draws ${e.drew.n} and misses a turn`, 'bad');
      else if (e.stack) banner(`Stacked! +${e.stack} for ${n(V.turn)}`, 'bad');
      else if (e.reversed && !e.skipped) banner('Zoomies! Play turns round', 'good');
      else if (e.skipped) banner(`${n(e.skipped)} is napping: skipped`, 'bad');
      else if (isWild(e.card)) banner(`${n(e.pid)} picks ${COLOR_NAME[e.color]}`, 'good');
      else if (e.left === 1) banner(e.meow ? `${n(e.pid)}: Meow! One card left` : `${n(e.pid)} has one card left…`, 'good');
    }
  }

  function onEvent(prev, v) {
    const e = v.lastEvent;
    if (!prev || !e || e.seq === prev.lastEvent?.seq || !e.roundOver) return;
    // Let the last card land before the scores.
    holdUntil = Date.now() + SETTLE_MS;
    clearTimeout(holdTimer);
    holdTimer = setTimeout(() => render(null), SETTLE_MS + 30);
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
      root.innerHTML = '';
      root.classList.remove('wk', 'wk-table');
    },
  };
}
