// Scopa's shared table for the TV: up to four seats around the felt with
// points, hands and captured piles; the table cards in the middle, with a
// capture shown lifted for a moment before the cards leave; and the full
// scoring between hands. Never shows a hand.
// Adapted from the Scopa repo's table/main.js (the lobby lives in the shell).

import { cardHtml, backHtml, fanHtml, pileHtml, escapeHtml, BOT_ICON, setDeckStyle, label, suitIcon } from './card-view.js';
import { moodCat, catImg } from '../../core/ui/cats.js';
import { setHtml, fmtClock } from '../../core/ui/html.js';

const LINGER_MS = 1800; // how long a capture stays lifted on the felt

export function createTableView(root, ctx) {
  root.classList.add('sc', 'sc-table');
  root.innerHTML = `
    <main class="arena">
      <header class="arena-head">
        <div data-r="status" class="status"></div>
        <div data-r="clock" class="clock" hidden></div>
        <span data-r="handInfo" class="hand-info"></span>
      </header>
      <div class="ring">
        <div data-r="seat-top" class="seat seat-top"></div>
        <div data-r="seat-left" class="seat seat-left"></div>
        <div class="felt">
          <div data-r="deck" class="deck-spot"></div>
          <div data-r="table" class="table-cards"></div>
          <div data-r="lastPlay" class="last-play"></div>
        </div>
        <div data-r="seat-right" class="seat seat-right"></div>
        <div data-r="seat-bottom" class="seat seat-bottom"></div>
      </div>
      <footer class="cheat">
        <span><b>Values</b> A=1 · 2–7 · <span data-r="cheatFaces"></span></span>
        <span><b>Capture</b> same value (alone) or cards that add up</span>
        <span><b>Points</b> Scopa · Most cards · Most <span data-r="cheatCoins"></span> · Settebello · Primiera</span>
      </footer>
      <div data-r="banner" class="banner" aria-live="polite"></div>
    </main>
    <div data-r="over" class="sc-tv-over" hidden>
      <div class="overlay-card">
        <div data-r="goCards" class="go-cards"></div>
        <h2 data-r="goTitle"></h2>
        <p data-r="goText" class="muted"></p>
        <table class="scores">
          <thead><tr><th>Player</th><th>Cards</th><th data-r="thCoins">Coins</th><th>Settebello</th><th>Primiera</th><th>Scope</th><th>This hand</th><th>Total</th></tr></thead>
          <tbody data-r="goRows"></tbody>
        </table>
        <p data-r="goNote" class="muted small"></p>
        <p data-r="goNext" class="muted small"></p>
      </div>
    </div>`;
  const $ = (r) => root.querySelector(`[data-r="${r}"]`);

  let V = null;
  let meta = {};
  let linger = null; // {table (before), card, took, pid, until}
  let lingerTimer = null;
  let lastTableKey = [];

  const nameOf = (pid) => V?.players.find((p) => p.id === pid)?.name ?? 'Someone';
  const online = (pid) => ctx.isOnline(pid);
  const showing = () => (linger && linger.until > Date.now() ? linger : null);

  function render(prev) {
    if (!V || V.phase === 'lobby') return;
    setDeckStyle(V.settings.deck);
    renderSeats();
    renderFelt();
    renderStatus();
    renderHandOver();
    $('handInfo').textContent = `Hand ${V.handNumber} · to ${V.settings.target}`;
    $('cheatFaces').textContent = V.settings.deck === 'french' ? 'J=8 Q=9 K=10' : 'Fante=8 Cavallo=9 Re=10';
    setHtml($('cheatCoins'), V.settings.deck === 'french' ? '♦' : `coins ${suitIcon('D')}`);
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
      const icon = catImg(ctx.catOf?.(p.id), { cls: 'seat-cat', game: 'scopa', fallback: p.bot ? BOT_ICON : '' }) + (p.bot ? '' : `<span class="dot ${online(pid) ? 'on' : 'off'}"></span>`);
      const tags = [];
      if (acting) tags.push('<span class="role turn">To play</span>');
      if (V.dealer === pid) tags.push('<span class="role dealer">Dealer</span>');
      const stars = p.scope ? `<span class="scope-stars" title="Scope this hand">${'★'.repeat(Math.min(p.scope, 6))}${p.scope > 6 ? `×${p.scope}` : ''}</span>` : '';
      el.className = ['seat', `seat-${spot}`, acting ? 'acting' : '', online(pid) ? '' : 'offline'].filter(Boolean).join(' ');
      setHtml(el, `<div class="who"><div class="name">${icon}<span>${escapeHtml(p.name)}</span><b class="pts">${p.points}<small>/${V.settings.target}</small></b></div>`
        + `<div class="meta">${tags.join('')}${stars}</div></div>`
        + `<div class="seat-cards">${fanHtml(p.count, 3)}${pileHtml(p.captured)}</div>`);
    }
  }

  function renderFelt() {
    const sh = showing();
    const table = sh ? sh.table : V.table || [];
    const el = $('table');
    // Size the cards so the whole table fits.
    const n = Math.max(table.length + (sh ? 1 : 0), 4);
    const perRow = n <= 6 ? n : Math.ceil(n / 2);
    const rows = n <= 6 ? 1 : 2;
    el.style.setProperty('--cardw', `min(${Math.floor(40 / rows)}vh, ${Math.floor(52 / perRow)}vw, 15vh)`);
    const fresh = new Set(table.filter((c) => !lastTableKey.includes(c)));
    if (!table.length && !sh) {
      setHtml(el, V.phase === 'playing' ? '<p class="hint">The table is empty. Whatever is played next stays here.</p>' : '');
    } else {
      setHtml(el, table.map((c) => cardHtml(c, { cls: [sh?.took.includes(c) ? 'taken' : '', !sh && fresh.has(c) ? 'fresh' : ''].join(' ') })).join('')
        + (sh ? `<div class="capture-by">${cardHtml(sh.card, { cls: 'played fresh' })}</div>` : ''));
    }
    lastTableKey = table.slice();
    el.classList.toggle('lingering', !!sh);

    setHtml($('deck'), V.deckLeft
      ? `<div class="deck-stack">${backHtml()}${backHtml()}${backHtml()}</div><span><b>${V.deckLeft}</b> left</span>`
      : '<span class="muted">Last deal</span>');

    const lp = V.lastPlay;
    if (!lp) return setHtml($('lastPlay'), `<span class="muted">${escapeHtml(nameOf(V.turn))} plays first</span>`);
    const who = `<b>${escapeHtml(nameOf(lp.pid))}</b>`;
    const took = lp.took.length ? ` and took ${lp.took.map((c) => escapeHtml(label(c))).join(' + ')}` : ', nothing to take';
    setHtml($('lastPlay'), `${who} played ${escapeHtml(label(lp.card))}${took}${lp.scopa ? ' <span class="scopa-tag">Scopa!</span>' : ''}`);
  }

  function renderStatus() {
    let s = '';
    if (V.phase === 'over') s = 'Match over';
    else if (V.phase === 'scored') s = `Hand ${V.handNumber} done`;
    else if (V.phase === 'playing') s = `<em>${escapeHtml(nameOf(V.turn))}</em> to play${V.finalPlay ? ' · last card of the hand' : ''}`;
    setHtml($('status'), s);
  }

  function renderHandOver() {
    const show = (V.phase === 'scored' || V.phase === 'over') && !!V.handResult;
    // Let the last capture play out on the felt first.
    if (show && showing()) { $('over').hidden = true; return; }
    $('over').hidden = !show;
    if (!show) return;
    const isOver = V.phase === 'over';
    const W = V.handResult.winners;
    setHtml($('goCards'), isOver ? `<div class="go-mood">${moodCat(ctx.catOf?.(V.winner), 'delighted', 'scopa')}</div>` : cardHtml('7D'));
    $('goTitle').textContent = isOver ? `${nameOf(V.winner)} wins the match!` : `Hand ${V.handNumber}`;
    const leader = V.players.slice().sort((a, b) => b.points - a.points)[0];
    $('goText').textContent = isOver
      ? `${leader.points} points. First to ${V.settings.target}.`
      : V.tiedAtTarget ? `Tied at the top past ${V.settings.target}: one more hand decides it.` : `First to ${V.settings.target} wins. ${leader.name} leads with ${leader.points}.`;
    $('thCoins').textContent = V.settings.deck === 'french' ? 'Most ♦' : 'Coins';
    const cell = (val, won) => `<td class="${won ? 'won' : ''}">${val}${won ? ' <i>+1</i>' : ''}</td>`;
    const rows = V.handResult.rows.slice().sort((a, b) => b.before + b.points - (a.before + a.points)).map((r) => {
      const p = V.players.find((x) => x.id === r.pid);
      return `<tr class="${r.pid === V.winner ? 'winner' : ''}"><td>${escapeHtml(p?.name)}</td>`
        + cell(r.cards, W.cards === r.pid)
        + cell(r.denari, W.denari === r.pid)
        + cell(r.settebello ? '★' : '–', W.settebello === r.pid)
        + cell(r.primiera ?? '–', W.primiera === r.pid)
        + `<td class="${r.scope ? 'won' : ''}">${r.scope ? `${r.scope} <i>+${r.scope}</i>` : '0'}</td>`
        + `<td>+${r.points}</td><td class="total">${r.before + r.points}</td></tr>`;
    });
    setHtml($('goRows'), rows.join(''));
    const notes = [];
    const sw = V.lastEvent?.sweep;
    if (sw) notes.push(`The last ${sw.cards.length} card${sw.cards.length === 1 ? '' : 's'} on the table went to ${nameOf(sw.pid)}, who captured last.`);
    const ties = ['cards', 'denari', 'primiera'].filter((k) => !W[k]).map((k) => ({ cards: 'most cards', denari: V.settings.deck === 'french' ? 'most diamonds' : 'most coins', primiera: 'primiera' }[k]));
    if (ties.length) notes.push(`Tied, so nobody scores: ${ties.join(', ')}.`);
    $('goNote').textContent = notes.join(' ');
    $('goNext').textContent = isOver ? 'The host can start a new match from their phone.' : 'The host deals the next hand from their phone.';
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
    if (e.type === 'start') banner(`Hand ${e.hand} · ${n(e.dealer)} deals, ${n(e.pid)} plays first`, 'good');
    else if (e.type === 'play' && e.scopa) banner(`Scopa! ${n(e.pid)} sweeps the table`, 'good');
    else if (e.type === 'play' && e.took?.includes('7D')) banner(`${n(e.pid)} took the settebello!`, 'good');
    else if (e.type === 'play' && e.timedOut) banner(`${n(e.pid)} ran out of time`);
    else if (e.type === 'play' && e.dealt) banner(`Three more each · ${e.deckLeft ? `${e.deckLeft} left in the deck` : 'last deal'}`);
  }

  return {
    update(v, m = {}) {
      const prev = V;
      V = v;
      meta = m;
      // A capture just happened: keep the old table up for a moment with the
      // taken cards lifted, so everyone sees what went where.
      const e = v.lastEvent;
      if (prev && e && e.seq !== prev.lastEvent?.seq) {
        if (e.type === 'play' && e.took?.length && prev.table) {
          linger = { table: prev.table, card: e.card, took: e.took, pid: e.pid, until: Date.now() + LINGER_MS };
          clearTimeout(lingerTimer);
          lingerTimer = setTimeout(() => render(V), LINGER_MS + 30);
        } else linger = null;
      }
      render(prev);
      renderClock();
    },
    destroy() {
      clearInterval(clockInterval);
      clearTimeout(lingerTimer);
      clearTimeout(bannerTimer);
      root.innerHTML = '';
      root.classList.remove('sc', 'sc-table');
    },
  };
}
