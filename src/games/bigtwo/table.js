// Big Two's shared table for the TV: four seats around the felt, the play on
// top in the middle, earlier plays of the trick below it. Never shows a hand.
// Adapted from the Big Two repo's table/main.js (the lobby lives in the shell).

import { cardLabel } from './cards.js';
import { cardHtml, fanHtml, escapeHtml, BOT_ICON } from './card-view.js';
import { moodCat, catImg } from '../../core/ui/cats.js';
import { setHtml, fmtClock } from '../../core/ui/html.js';

const LINGER_MS = 2200; // how long a won trick stays up before it clears

export function createTableView(root, ctx) {
  root.classList.add('b2', 'b2-table');
  root.innerHTML = `
    <main class="arena">
      <header class="arena-head">
        <div data-r="status" class="status"></div>
        <div data-r="clock" class="clock" hidden></div>
      </header>
      <div class="ring">
        <div data-r="seat-top" class="seat seat-top"></div>
        <div data-r="seat-left" class="seat seat-left"></div>
        <div class="felt">
          <div data-r="pile" class="pile"></div>
          <div data-r="history" class="history"></div>
        </div>
        <div data-r="seat-right" class="seat seat-right"></div>
        <div data-r="seat-bottom" class="seat seat-bottom"></div>
      </div>
      <footer class="cheat">
        <span><b>Ranks</b> 3 4 5 6 7 8 9 10 J Q K A <em>2</em></span>
        <span><b>Suits</b> <i class="r">♦</i> &lt; ♣ &lt; <i class="r">♥</i> &lt; ♠</span>
        <span><b>5-card</b> Straight &lt; Flush &lt; Full house &lt; Four of a kind &lt; Straight flush</span>
      </footer>
      <div data-r="banner" class="banner" aria-live="polite"></div>
    </main>
    <div data-r="over" class="b2-tv-over" hidden>
      <div class="overlay-card">
        <div data-r="goIcon" class="go-cards"></div>
        <h2 data-r="goTitle"></h2>
        <p data-r="goText" class="muted"></p>
        <table class="scores">
          <thead><tr><th>Player</th><th>Cards left</th><th>This game</th><th>Total points</th><th>Wins</th></tr></thead>
          <tbody data-r="goRows"></tbody>
        </table>
        <p class="muted small">Points are bad: 1 per card left (×2 at 10+, ×3 at 13+). Lowest total wins the night. The host can deal again from their phone.</p>
      </div>
    </div>`;
  const $ = (r) => root.querySelector(`[data-r="${r}"]`);

  let V = null;
  let meta = {};
  let lastPileKey = '';
  let linger = null; // {trick, label, until}
  let lingerTimer = null;

  const nameOf = (pid) => V?.players.find((p) => p.id === pid)?.name ?? 'Someone';
  const online = (pid) => ctx.isOnline(pid);

  function render(prev) {
    if (!V || V.phase === 'lobby') return;
    renderSeats();
    renderFelt();
    renderStatus();
    renderOver();
    announce(prev);
  }

  /** Fixed seats: first player at the bottom, then clockwise. */
  function seatMap(order) {
    const spots = order.length === 2 ? ['bottom', 'top'] : order.length === 3 ? ['bottom', 'left', 'right'] : ['bottom', 'left', 'top', 'right'];
    return Object.fromEntries(order.map((pid, i) => [spots[i], pid]));
  }

  function renderSeats() {
    const map = seatMap(V.order);
    for (const spot of ['bottom', 'left', 'top', 'right']) {
      const el = $(`seat-${spot}`);
      const pid = map[spot];
      const p = pid && V.players.find((x) => x.id === pid);
      if (!p) { el.className = `seat seat-${spot}`; setHtml(el, ''); continue; }
      const acting = V.phase === 'playing' && V.turn === pid;
      const passed = V.passed.includes(pid);
      const icon = catImg(ctx.catOf?.(p.id), { cls: 'seat-cat', game: 'bigtwo', fallback: p.bot ? BOT_ICON : '' }) + (p.bot ? '' : `<span class="dot ${online(pid) ? 'on' : 'off'}"></span>`);
      const tags = [];
      if (acting) tags.push(`<span class="role turn">${V.last ? 'To play' : 'Leads'}</span>`);
      if (passed) tags.push('<span class="role passed">Passed</span>');
      if (V.last?.pid === pid && !acting) tags.push('<span class="role top">On top</span>');
      if (p.count === 1 && V.phase === 'playing') tags.push('<span class="role last">1 card!</span>');
      el.className = ['seat', `seat-${spot}`, acting ? 'acting' : '', passed ? 'is-passed' : '', online(pid) ? '' : 'offline'].filter(Boolean).join(' ');
      setHtml(el, `<div class="who"><div class="name">${icon}<span>${escapeHtml(p.name)}</span></div>`
        + `<div class="meta">${tags.join('')}<span class="count">${p.count} card${p.count === 1 ? '' : 's'}</span><span>· ${p.points} pts</span></div></div>`
        + fanHtml(p.count, 13));
    }
  }

  function renderFelt() {
    const lingering = linger && linger.until > Date.now() && !V.last;
    const trick = lingering ? linger.trick : V.trick || [];
    const top = trick[trick.length - 1];
    const pile = $('pile');
    pile.classList.toggle('lingering', !!lingering);
    if (!top) {
      lastPileKey = '';
      const first = V.mustInclude ? `<br><small>First play must include the ${cardLabel(V.mustInclude)}</small>` : '';
      setHtml(pile, V.phase === 'playing'
        ? `<p class="hint"><b>${escapeHtml(nameOf(V.turn))}</b> leads${V.mustInclude ? '' : ' · any single, pair, three of a kind or five-card hand'}${first}</p>`
        : '');
    } else {
      const key = top.cards.join(',');
      const fresh = key !== lastPileKey ? 'fresh' : '';
      lastPileKey = key;
      setHtml(pile, `<div class="pile-cards">${top.cards.map((c, i) => cardHtml(c, { cls: fresh, attrs: { style: `animation-delay:${i * 40}ms` } })).join('')}</div>`
        + `<div class="pile-label"><b>${escapeHtml(nameOf(top.pid))}</b> · ${escapeHtml(top.label)}</div>`
        + (lingering ? `<div class="linger-label">${escapeHtml(linger.label)}</div>` : ''));
    }
    // Earlier plays in this trick, small, newest first.
    const earlier = trick.slice(0, -1).slice(-4).reverse();
    setHtml($('history'), earlier.map((t) => `<div class="hist"><div class="hist-cards">${t.cards.map((c) => cardHtml(c)).join('')}</div><span>${escapeHtml(nameOf(t.pid))}</span></div>`).join(''));
  }

  function renderStatus() {
    let s = '';
    if (V.phase === 'over') s = 'Game over';
    else if (V.phase === 'playing') {
      const who = `<em>${escapeHtml(nameOf(V.turn))}</em>`;
      s = V.last ? `${who} to beat ${escapeHtml(V.last.label)} · or pass` : `${who} leads${V.mustInclude ? ` · must include the ${cardLabel(V.mustInclude)}` : ''}`;
    }
    setHtml($('status'), s);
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

  function renderOver() {
    const isOver = V.phase === 'over';
    $('over').hidden = !isOver;
    if (!isOver) return;
    setHtml($('goIcon'), `<div class="go-mood">${moodCat(ctx.catOf?.(V.winner), 'delighted', 'bigtwo')}</div>`);
    $('goTitle').textContent = `${nameOf(V.winner)} wins!`;
    const leader = V.players.slice().sort((a, b) => a.points - b.points)[0];
    $('goText').textContent = V.gameNumber > 1 && leader
      ? `Lowest total so far: ${leader.name} with ${leader.points} point${leader.points === 1 ? '' : 's'}.`
      : 'Out of cards first.';
    const rows = (V.result || []).slice().sort((a, b) => a.left - b.left).map((r) => {
      const p = V.players.find((x) => x.id === r.pid);
      return `<tr class="${r.pid === V.winner ? 'winner' : ''}"><td>${escapeHtml(p?.name)}</td><td>${r.left}</td><td>${r.pid === V.winner ? '—' : '+' + r.pts}</td><td>${p?.points ?? 0}</td><td>${p?.wins ?? 0}</td></tr>`;
    });
    setHtml($('goRows'), rows.join(''));
  }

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
    if (e.type === 'start') banner(`${nameOf(e.pid)} has the ${cardLabel(e.card)} and goes first`, 'good');
    else if (e.type === 'play' && e.left === 1 && !e.gameOver) banner(`${nameOf(e.pid)} is down to 1 card!`, 'bad');
    else if (e.type === 'play' && e.cards.length === 5 && e.kind !== 'straight') banner(`${nameOf(e.pid)}: ${e.label}!`, 'good');
    else if (e.timedOut) banner(`${nameOf(e.pid)} ran out of time${e.type === 'pass' ? ' and passes' : ''}`);
  }

  return {
    update(v, m = {}) {
      const prev = V;
      V = v;
      meta = m;
      // A trick was just won: keep its last play up for a moment.
      const e = v.lastEvent;
      if (prev && e && e.seq !== prev.lastEvent?.seq && e.type === 'pass' && e.trickWon && e.trick?.length) {
        linger = { trick: e.trick, label: `Everyone passed · ${nameOf(e.trickWon)} leads`, until: Date.now() + LINGER_MS };
        clearTimeout(lingerTimer);
        lingerTimer = setTimeout(() => render(V), LINGER_MS + 20);
      }
      render(prev);
      renderClock();
    },
    destroy() {
      clearInterval(clockInterval);
      clearTimeout(lingerTimer);
      clearTimeout(bannerTimer);
      root.innerHTML = '';
      root.classList.remove('b2', 'b2-table');
    },
  };
}
