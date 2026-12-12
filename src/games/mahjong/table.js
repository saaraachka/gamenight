// Mahjong's shared table for the TV: four seats around the felt in turn order
// (counterclockwise, like a real table), each with their tile backs, called
// sets and flowers, and each player's discards in front of them. The latest
// discard sits in the middle with the wall count. After a hand: the winning
// hand, its faan, and who paid what. Never shows a concealed hand.
// Adapted from the Mahjong repo's table/main.js (the lobby lives in the shell).

import { tileName, WIND_NAME, WIND_CHAR } from './tiles.js';
import { tileHtml, meldHtml, wallRowHtml, escapeHtml, BOT_ICON } from './tile-view.js';
import { CLAIM_SECONDS } from './engine.js';
import { catImg } from '../../core/ui/cats.js';
import { setHtml, fmtClock } from '../../core/ui/html.js';

const CLAIM_LABEL = { win: 'MAHJONG!', pung: 'PUNG!', kong: 'KONG!', chow: 'CHOW!' };
/** Fixed spots in turn order: first player at the bottom, then right, top, left. */
const SPOTS = ['bottom', 'right', 'top', 'left'];

export function createTableView(root, ctx) {
  root.classList.add('mj', 'mj-table');
  root.innerHTML = `
    <main class="arena">
      <header class="arena-head">
        <div data-r="status" class="status"></div>
        <div data-r="clock" class="clock" hidden></div>
        <span data-r="roundInfo" class="round-info"></span>
      </header>
      <div class="ring">
        <div data-r="seat-top" class="seat seat-top"></div>
        <div data-r="seat-left" class="seat seat-left"></div>
        <div class="felt">
          <div data-r="pond-top" class="pond pond-top"></div>
          <div data-r="pond-left" class="pond pond-left"></div>
          <div data-r="center" class="center"></div>
          <div data-r="pond-right" class="pond pond-right"></div>
          <div data-r="pond-bottom" class="pond pond-bottom"></div>
        </div>
        <div data-r="seat-right" class="seat seat-right"></div>
        <div data-r="seat-bottom" class="seat seat-bottom"></div>
      </div>
      <footer class="cheat">
        <span><b>Win</b> 4 sets + 1 pair</span>
        <span><b>Chow</b> 3 in a row · only from the player before you</span>
        <span><b>Pung</b> 3 the same · <b>Kong</b> 4 the same · from anyone</span>
        <span><b>Mahjong</b> &gt; Pung/Kong &gt; Chow</span>
      </footer>
      <div data-r="banner" class="banner" aria-live="polite"></div>
    </main>
    <div class="mj-tv-over" hidden>
      <div class="overlay-card">
        <h2 data-r="goTitle"></h2>
        <p data-r="goText" class="muted"></p>
        <div data-r="goHand" class="go-hand"></div>
        <ul data-r="goFaan" class="go-faan"></ul>
        <table class="scores">
          <thead><tr><th>Player</th><th>This hand</th><th>Total</th><th>Wins</th></tr></thead>
          <tbody data-r="goRows"></tbody>
        </table>
        <p data-r="goNext" class="muted small"></p>
      </div>
    </div>`;
  const $ = (r) => root.querySelector(`[data-r="${r}"]`);
  const overEl = root.querySelector('.mj-tv-over');

  let V = null;
  let meta = {};
  let lastCenterKey = '';

  const nameOf = (pid) => V?.players.find((p) => p.id === pid)?.name ?? 'Someone';
  const spotOf = (pid) => SPOTS[V.order.indexOf(pid)];

  function render() {
    if (!V || V.phase === 'lobby' || !V.order) return;
    for (const pid of V.order) renderSeat(pid);
    renderPonds();
    renderCenter();
    renderStatus();
    setHtml($('roundInfo'), `<span class="wind">${WIND_CHAR[V.round - 1]}</span> ${WIND_NAME[V.round - 1]} round · Hand ${V.gameNumber}`);
    renderOver();
  }

  function renderSeat(pid) {
    const spot = spotOf(pid);
    const el = $(`seat-${spot}`);
    const p = V.players.find((x) => x.id === pid);
    if (!el || !p) return;
    const acting = V.phase === 'playing' && V.stage === 'discard' && V.turn === pid;
    const on = p.bot || ctx.isOnline(pid);
    const w = V.seatWind[pid];
    const icon = catImg(ctx.catOf?.(p.id), { cls: 'seat-cat', game: 'mahjong', fallback: p.bot ? BOT_ICON : '' }) + (p.bot ? '' : `<span class="dot ${on ? 'on' : 'off'}"></span>`);
    const tags = [];
    if (acting) tags.push('<span class="role turn">To discard</span>');
    if (V.dealer === pid) tags.push('<span class="role dealer">Dealer</span>');
    const melds = V.melds[pid] || [];
    const flowers = V.flowers[pid] || [];
    el.className = ['seat', `seat-${spot}`, acting ? 'acting' : '', on ? '' : 'offline'].filter(Boolean).join(' ');
    setHtml(el, `<div class="who"><div class="name"><span class="wind ${V.dealer === pid ? 'dealer' : ''}" title="${WIND_NAME[w - 1]} seat">${WIND_CHAR[w - 1]}</span>${icon}<span class="pname">${escapeHtml(p.name)}</span></div>`
      + `<div class="meta">${tags.join('')}<span>${p.points} pts</span></div></div>`
      + `<div class="hold">${wallRowHtml(p.count, 14)}</div>`
      + (melds.length || flowers.length ? `<div class="sets">${melds.map((m) => meldHtml(m)).join('')}${flowers.length ? `<div class="flowers">${flowers.map((f) => tileHtml(f)).join('')}</div>` : ''}</div>` : ''));
  }

  function renderPonds() {
    for (const pid of V.order) {
      const d = V.discards[pid] || [];
      const last = V.lastDiscard?.pid === pid ? d.length - 1 : -1;
      setHtml($(`pond-${spotOf(pid)}`), d.map((x, i) => tileHtml(x.t, { cls: [x.taken ? 'taken' : '', i === last ? 'latest' : ''].join(' ') })).join(''));
    }
  }

  function renderCenter() {
    const ld = V.lastDiscard;
    const wall = `<div class="wall-count"><b>${V.wallCount}</b> tiles left in the wall</div>`;
    let main = '';
    if (ld && V.phase === 'playing') {
      const key = `${ld.pid}:${ld.tile}:${V.discards[ld.pid].length}`;
      const fresh = key !== lastCenterKey ? 'fresh' : '';
      lastCenterKey = key;
      main = `<div class="last">${tileHtml(ld.tile, { cls: fresh })}<div class="last-label"><b>${escapeHtml(nameOf(ld.pid))}</b> discarded<br>${escapeHtml(tileName(ld.tile))}</div></div>`
        + (V.stage === 'claim' ? '<div class="calling">Anyone calling?</div>' : '');
    } else if (V.phase === 'playing') {
      main = `<div class="last empty"><p><b>${escapeHtml(nameOf(V.turn))}</b> to discard</p></div>`;
    }
    setHtml($('center'), main + wall);
  }

  function renderStatus() {
    let s = '';
    if (V.phase === 'over') s = V.winner ? `${escapeHtml(nameOf(V.winner))} wins the hand` : 'Draw game';
    else if (V.stage === 'claim') s = `${escapeHtml(tileName(V.claimTile?.tile || V.lastDiscard?.tile || ''))} is up for grabs…`;
    else s = `<em>${escapeHtml(nameOf(V.turn))}</em> to discard`;
    setHtml($('status'), s);
  }

  function renderOver() {
    const over = V.phase === 'over' && !!V.result;
    overEl.hidden = !over;
    if (!over) return;
    const r = V.result;
    if (r.draw) {
      $('goTitle').textContent = 'Draw game';
      $('goText').textContent = 'The wall ran out before anyone won. Nobody pays.';
      setHtml($('goHand'), '');
      setHtml($('goFaan'), '');
    } else {
      $('goTitle').textContent = `${nameOf(r.winner)} wins!`;
      $('goText').textContent = r.selfDrawn
        ? `Self-drawn ${tileName(r.winTile)} · everyone pays ${r.base}`
        : `On ${nameOf(r.from)}'s ${tileName(r.winTile)} · ${nameOf(r.from)} pays ${r.base * 2}`;
      setHtml($('goHand'), `<div class="go-concealed">${r.hand.map((t) => tileHtml(t)).join('')}${tileHtml(r.winTile, { cls: 'win-tile' })}</div>`
        + r.melds.map((m) => meldHtml(m)).join('')
        + (r.flowers?.length ? `<div class="flowers">${r.flowers.map((f) => tileHtml(f)).join('')}</div>` : ''));
      setHtml($('goFaan'), r.items.map((i) => `<li><span>${escapeHtml(i.name)}</span><b>${i.faan}</b></li>`).join('')
        + `<li class="total"><span>Total${r.limit ? ' (limit)' : ''}</span><b>${r.faan} faan</b></li>`);
    }
    const rows = V.order.map((pid) => ({ p: V.players.find((x) => x.id === pid), d: r.payments[pid] || 0 }))
      .filter((x) => x.p)
      .sort((a, b) => b.p.points - a.p.points)
      .map(({ p, d }) => `<tr class="${p.id === V.winner ? 'winner' : ''}"><td>${escapeHtml(p.name)}</td><td class="${d > 0 ? 'plus' : d < 0 ? 'minus' : ''}">${d > 0 ? '+' : ''}${d || '—'}</td><td>${p.points}</td><td>${p.wins}</td></tr>`);
    setHtml($('goRows'), rows.join(''));
    const nd = nameOf(V.nextDealer);
    const deal = r.dealerStays ? `${nd} keeps the deal.`
      : r.roundChanged ? `${nd} deals next, and the ${WIND_NAME[V.round - 1]} round begins.` : `The deal passes to ${nd}.`;
    $('goNext').textContent = `${deal} The host deals the next hand from their phone.`;
  }

  function renderClock() {
    const el = $('clock');
    const c = meta.clock;
    if (!V || !c || V.phase !== 'playing') return (el.hidden = true);
    const left = Math.max(0, c.left - (Date.now() - c.at));
    // During a claim, only show the clock once someone is still deciding, so bots' quick passes don't flash it.
    if (V.pending?.kind === 'claim' && left > (CLAIM_SECONDS - 2) * 1000) return (el.hidden = true);
    el.hidden = false;
    el.textContent = fmtClock(left);
    el.classList.toggle('low', left <= 5000);
    el.title = V.pending?.kind === 'claim' ? 'Time to call the discard' : V.settings.timer ? '' : 'Waiting on a disconnected player';
  }
  const clockInterval = setInterval(renderClock, 250);

  let bannerTimer = null;
  function banner(text, tone = '') {
    const el = $('banner');
    el.textContent = text;
    el.className = `banner show ${tone}`;
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => (el.className = `banner ${tone}`), 2200);
  }

  function announce(prev) {
    const e = V.lastEvent;
    if (!prev || !e || e.seq === prev.lastEvent?.seq || V.phase === 'lobby') return;
    const n = nameOf;
    if (e.type === 'start') banner(`${WIND_NAME[V.round - 1]} round · ${n(e.dealer)} deals`, 'good');
    else if (e.type === 'claim') banner(`${n(e.pid)}: ${CLAIM_LABEL[e.claim]}`, 'good');
    else if (e.type === 'kong') banner(`${n(e.pid)}: KONG!`, 'good');
    else if (e.type === 'win') banner(`${n(e.pid)}: MAHJONG!`, 'win');
    else if (e.type === 'discard' && e.timedOut) banner(`${n(e.pid)} ran out of time`);
    else if (e.bonus) banner(`${n(e.bonus.pid)} drew a bonus tile`);
  }

  return {
    update(v, m = {}) {
      const prev = V;
      V = v;
      meta = m;
      render();
      renderClock();
      announce(prev);
    },
    destroy() {
      clearInterval(clockInterval);
      clearTimeout(bannerTimer);
      root.innerHTML = '';
      root.classList.remove('mj', 'mj-table');
    },
  };
}
