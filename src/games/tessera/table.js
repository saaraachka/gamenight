// Tessera's shared table for the TV: the whole board, sized so every set fits
// without scrolling, with the last play ringed and its sets tagged with the
// player's name; a sidebar of seats with tiles left, meld status, places and
// scores; and the places and points between rounds. Never shows a rack.
// Adapted from the tile rummy repo's table/main.js (the lobby lives in the shell).

import { tileHtml, escapeHtml, BOT_ICON } from './tile-view.js';
import { ordinal } from './cues.js';
import { INITIAL_MELD_POINTS } from './sets.js';
import { catImg } from '../../core/ui/cats.js';
import { setHtml, fmtClock } from '../../core/ui/html.js';

const REASONS = {
  out: 'Everyone but one player went out.',
  blocked: 'No tiles left to draw and nobody could play, so the rest are ranked by lowest rack value.',
  ended: 'The round was ended early; everyone still playing is ranked by lowest rack value.',
  botsOnly: 'Every person finished, so the bots still playing were ranked by lowest rack value.',
};
const medal = (place) => `<span class="medal m${place}">${ordinal(place)}</span>`;

export function createTableView(root, ctx) {
  root.classList.add('ts', 'ts-table');
  root.innerHTML = `
    <aside class="sidebar">
      <ul data-r="players" class="players"></ul>
      <div class="pool">
        <div class="pool-stack" aria-hidden="true"><i></i><i></i><i></i></div>
        <div><b data-r="pool">0</b><span>tiles to draw</span></div>
      </div>
    </aside>
    <main class="board">
      <div class="board-head">
        <div data-r="turnName" class="turn-name"></div>
        <div data-r="pendingTimer" class="pending-timer" hidden></div>
        <div data-r="clock" class="turn-clock" hidden></div>
      </div>
      <div data-r="lastPlay" class="last-play" hidden></div>
      <div data-r="inner" class="board-inner"></div>
      <div data-r="banner" class="banner" aria-live="polite"></div>
      <div data-r="celebrate" class="celebrate" hidden aria-hidden="true"></div>
    </main>
    <div class="ts-tv-over" hidden>
      <div class="overlay-card">
        <h2 data-r="roWinner"></h2>
        <p data-r="roReason" class="muted"></p>
        <table class="scores">
          <thead><tr><th>Place</th><th>Player</th><th>Finish</th><th>This round</th><th>Total</th></tr></thead>
          <tbody data-r="roRows"></tbody>
        </table>
        <p data-r="roScoring" class="muted small"></p>
      </div>
    </div>`;
  const $ = (r) => root.querySelector(`[data-r="${r}"]`);
  const overEl = root.querySelector('.ts-tv-over');

  let V = null;
  let meta = {};
  let lastBoardKey = '';
  let lastBoardIds = new Set();
  let animatedSeq = 0;
  let bannerSeq = 0;
  let bannerTimer = null;
  let celebrateTimer = null;

  const nameOf = (pid) => V?.players.find((p) => p.id === pid)?.name ?? 'Someone';

  function render() {
    if (!V || V.phase === 'lobby') return;
    renderPlayers();
    renderBoard();
    const cur = V.currentPlayerId;
    const curBot = V.players.find((p) => p.id === cur)?.bot;
    setHtml($('turnName'), !cur ? '' : curBot ? `${BOT_ICON}<span>${escapeHtml(nameOf(cur))}</span> is thinking…` : `<span>${escapeHtml(nameOf(cur))}</span>'s turn`);
    $('pool').textContent = V.poolCount;
    const pend = V.settings.pendingTimer;
    $('pendingTimer').hidden = pend == null || V.phase !== 'playing';
    $('pendingTimer').textContent = pend ? `Next turn: ${pend < 60 ? `${pend}s` : `${pend / 60} min`}` : 'Timer off next turn';
    renderOver();
  }

  function renderPlayers() {
    setHtml($('players'), V.players.map((p) => {
      const online = p.bot || ctx.isOnline(p.id);
      const current = p.id === V.currentPlayerId && V.phase === 'playing';
      const done = p.place != null;
      return `<li class="player ${current ? 'current' : ''} ${done ? 'finished' : ''}">
        <div class="row">
          ${catImg(ctx.catOf?.(p.id), { cls: 'seat-cat', game: 'tessera', fallback: p.bot ? BOT_ICON : '' })}${p.bot ? '' : `<span class="dot ${online ? 'on' : 'off'}"></span>`}
          <span class="name">${escapeHtml(p.name)}</span>
          ${done ? medal(p.place) : `<span class="count" title="${p.tileCount} tiles">${p.tileCount}<small></small></span>`}
        </div>
        <div class="meta">
          ${current ? `<span class="turn-tag">${p.bot ? 'Thinking<i class="dots"><b>.</b><b>.</b><b>.</b></i>' : 'Playing'}</span>` : ''}
          ${p.bot ? `<span class="badge">${p.bot === 'easy' ? 'Easy bot' : 'Bot'}</span>` : ''}
          ${done ? `<span>Finished ${ordinal(p.place)}</span>` : ''}
          ${online || done ? '' : '<span class="badge off">offline</span>'}
          ${p.melded || done ? '' : '<span class="badge">no meld</span>'}
          ${V.round > 1 || p.score ? `<span>${p.score} pts</span>` : ''}
        </div>
      </li>`;
    }).join(''));
  }

  function renderBoard() {
    renderLastPlay();
    const key = JSON.stringify([V.board, V.lastPlay?.turnNumber ?? null]);
    if (key === lastBoardKey) return;
    const ev = V.lastEvent;
    const animate = ev?.type === 'commit' && ev.seq !== animatedSeq;
    const newTiles = new Set(animate ? ev.played : []);
    if (animate) animatedSeq = ev.seq;
    lastBoardKey = key;
    const oldIds = lastBoardIds;
    lastBoardIds = new Set(V.board.map((s) => s.id));
    const lastTiles = new Set(V.lastPlay?.played ?? []);
    const lastBy = V.lastPlay ? nameOf(V.lastPlay.playerId) : '';
    const inner = $('inner');
    if (!V.board.length) {
      setHtml(inner, `<div class="board-empty">The table is empty. A first meld needs ${INITIAL_MELD_POINTS} points.</div>`);
      return;
    }
    setHtml(inner, V.board.map((s) => {
      const changed = animate && !oldIds.has(s.id);
      // Sets that got tiles in the last play carry the player's name until the next play.
      const owner = s.tiles.some((id) => lastTiles.has(id)) ? `<span class="set-owner">${escapeHtml(lastBy)}</span>` : '';
      const tiles = s.tiles.map((id) => tileHtml(id, [newTiles.has(id) ? 'new' : '', lastTiles.has(id) ? 'last' : ''].join(' '))).join('');
      return `<div class="set ${changed ? 'changed' : ''}">${owner}${tiles}</div>`;
    }).join(''));
    inner.querySelectorAll('.tile.new').forEach((el, i) => (el.style.animationDelay = `${i * 60}ms, ${i * 60}ms`));
    fitBoard();
  }

  /** "Last play · Sam added 3 tiles [..]", shown until the next play. */
  function renderLastPlay() {
    const lp = V.lastPlay;
    const el = $('lastPlay');
    el.hidden = !lp || V.phase !== 'playing';
    if (!lp) return;
    const n = lp.played.length;
    const shown = lp.played.slice(0, 10);
    const extra = lp.out ? ' and went out' : lp.firstMeld ? ' (first meld)' : '';
    setHtml(el, `<span class="lp-label">Last play</span><span><b>${escapeHtml(nameOf(lp.playerId))}</b> added ${n} tile${n === 1 ? '' : 's'}${extra}</span>`
      + `<span class="lp-tiles">${shown.map((id) => tileHtml(id)).join('')}</span>`
      + (n > shown.length ? `<span class="lp-more">+${n - shown.length} more</span>` : ''));
  }

  /** Largest tile size at which the whole board fits without scrolling. */
  function fitBoard() {
    const inner = $('inner');
    const avail = inner.clientHeight;
    if (!avail) return;
    let lo = 14;
    let hi = Math.max(lo, Math.min(avail / 6, inner.clientWidth / 14));
    for (let i = 0; i < 9; i++) {
      const mid = (lo + hi) / 2;
      inner.style.setProperty('--tw', `${mid}px`);
      if (inner.scrollHeight <= avail + 1 && inner.scrollWidth <= inner.clientWidth + 1) lo = mid;
      else hi = mid;
    }
    inner.style.setProperty('--tw', `${Math.floor(lo)}px`);
  }

  function renderOver() {
    const over = V.phase === 'roundOver' && !!V.result;
    overEl.hidden = !over;
    if (!over) return;
    const r = V.result;
    const winner = nameOf(r.winnerId);
    const byId = Object.fromEntries(V.players.map((p) => [p.id, p]));
    $('roWinner').textContent = `${winner} wins round ${V.round}!`;
    $('roReason').textContent = REASONS[r.reason] ?? '';
    setHtml($('roRows'), (r.placements || []).map((pl) => {
      const p = byId[pl.id];
      if (!p) return '';
      const d = r.deltas[pl.id] ?? 0;
      return `<tr class="${pl.place === 1 ? 'win' : ''}"><td class="place">${medal(pl.place)}</td>`
        + `<td>${p.bot ? `${BOT_ICON} ` : ''}${escapeHtml(p.name)}</td>`
        + `<td class="finish">${pl.how === 'out' ? 'Went out' : `${pl.rackValue} pts left`}</td>`
        + `<td class="${d > 0 ? 'pos' : d < 0 ? 'neg' : ''}">${d > 0 ? '+' : ''}${d}</td><td>${p.score}</td></tr>`;
    }).join(''));
    $('roScoring').textContent = (r.scoredAtFirstOut
      ? `Points were fixed the moment ${winner} went out: everyone else loses what was in their rack then (joker = 30), and ${winner} gets the total.`
      : `Nobody went out, so ${winner} (lowest rack) takes the points: everyone else loses their rack value (joker = 30).`)
      + ' The host deals the next round from their phone.';
  }

  function renderClock() {
    const el = $('clock');
    const c = meta.clock;
    if (!V || !c || V.phase !== 'playing') return (el.hidden = true);
    const left = Math.max(0, c.left - (Date.now() - c.at));
    el.hidden = false;
    el.textContent = fmtClock(left);
    el.classList.toggle('low', left < 10000);
  }
  const clockInterval = setInterval(renderClock, 250);

  function celebrate(pid, place) {
    const el = $('celebrate');
    setHtml(el, `${medal(place)}<span>${escapeHtml(nameOf(pid))} finished ${ordinal(place)}!</span>`);
    el.hidden = false;
    el.style.animation = 'none';
    void el.offsetWidth;
    el.style.animation = '';
    clearTimeout(celebrateTimer);
    celebrateTimer = setTimeout(() => (el.hidden = true), 2900);
  }

  function announce(prev) {
    const ev = V.lastEvent;
    if (!prev || !ev || ev.seq === bannerSeq) return;
    bannerSeq = ev.seq;
    const name = escapeHtml(nameOf(ev.playerId));
    let text = '';
    let kind = '';
    switch (ev.type) {
      case 'commit': {
        const n = ev.played.length;
        text = `${name} played ${n} tile${n === 1 ? '' : 's'}`;
        if (ev.firstMeld) text += ` · first meld, ${ev.meldPoints} points`;
        if (ev.out) { text = `${name} went out · ${ordinal(ev.place)} place!`; celebrate(ev.playerId, ev.place); }
        kind = 'good';
        break;
      }
      case 'draw': text = ev.drew ? `${name} drew a tile` : `${name} passed (no tiles left to draw)`; break;
      case 'timeout': text = `Time's up! ${name} ${ev.drew ? 'draws a tile' : 'passes'}`; kind = 'bad'; break;
      case 'roundStart': text = `Round ${V.round} · ${escapeHtml(nameOf(V.currentPlayerId))} goes first`; break;
      default: return;
    }
    const b = $('banner');
    b.className = `banner ${kind}`;
    setHtml(b, text);
    requestAnimationFrame(() => b.classList.add('show'));
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => b.classList.remove('show'), 2800);
  }

  const onResize = () => { lastBoardKey = ''; render(); };
  window.addEventListener('resize', onResize);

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
      clearTimeout(celebrateTimer);
      window.removeEventListener('resize', onResize);
      root.innerHTML = '';
      root.classList.remove('ts', 'ts-table');
    },
  };
}
