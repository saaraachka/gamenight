// Durak's shared table for the TV: attacker at the bottom, defender at the top,
// everyone else down the side, the bout in the middle. Never shows a hand.
// Adapted from the Durak repo's table/main.js (the lobby lives in the shell).

import { cardLabel, SUIT_SYMBOL, SUIT_NAME, RED } from './cards.js';
import { cardHtml, backHtml, fanHtml, escapeHtml, BOT_ICON } from './card-view.js';
import { ordinal } from './cues.js';
import { moodCat, catImg } from '../../core/ui/cats.js';
import { setHtml, fmtClock } from '../../core/ui/html.js';

const LINGER_MS = 2600;

export function createTableView(root, ctx) {
  root.classList.add('dk', 'dk-table');
  root.innerHTML = `
    <main class="arena">
      <header class="arena-head">
        <div data-r="status" class="status"></div>
        <div data-r="clock" class="clock" hidden></div>
        <span data-r="rules" class="rules-tag"></span>
      </header>
      <div data-r="seatTop" class="seat seat-top"></div>
      <div class="felt">
        <div class="deck-zone">
          <div data-r="deck" class="deck"></div>
          <div data-r="trumpInfo" class="trump-info"></div>
        </div>
        <div data-r="table" class="table-cards"></div>
        <div class="discard-zone"><div data-r="discard" class="discard"></div></div>
      </div>
      <div data-r="seatBottom" class="seat seat-bottom"></div>
      <div data-r="banner" class="banner" aria-live="polite"></div>
    </main>
    <aside data-r="side" class="side-seats"></aside>
    <div data-r="over" class="dk-tv-over" hidden>
      <div class="overlay-card">
        <div data-r="goIcon" class="go-cards"></div>
        <h2 data-r="goTitle"></h2>
        <p data-r="goText" class="muted"></p>
        <table class="scores">
          <thead><tr><th>Finished</th><th>Player</th><th>Times durak</th></tr></thead>
          <tbody data-r="goRows"></tbody>
        </table>
        <p class="muted small">The host can deal again from their phone.</p>
      </div>
    </div>`;
  const $ = (r) => root.querySelector(`[data-r="${r}"]`);

  let V = null;
  let meta = {};
  let lastTableCards = new Set();
  let linger = null;
  let lingerTimer = null;

  const nameOf = (pid) => V?.players.find((p) => p.id === pid)?.name ?? 'Someone';
  const online = (pid) => ctx.isOnline(pid);

  function render(prev) {
    if (!V || V.phase === 'lobby') return;
    renderSeats();
    renderFelt();
    renderStatus();
    $('rules').textContent = `${V.settings.transfer ? 'Perevodnoy' : 'Podkidnoy'} · ${V.bigTable ? '2 × ' : ''}${V.settings.fullDeck ? '52' : '36'} cards`;
    renderOver();
    announce(prev);
  }

  function roleBadges(pid) {
    const b = [];
    const place = V.out.indexOf(pid);
    if (place >= 0) return `<span class="role out">Out · ${ordinal(place + 1)}</span>`;
    if (pid === V.attacker) b.push('<span class="role att">Attacking</span>');
    if (pid === V.defender) b.push(V.taking ? '<span class="role take">Taking</span>' : '<span class="role def">Defending</span>');
    if (V.done.includes(pid)) b.push('<span class="role done">✓ Done</span>');
    return b.join('');
  }

  function seat(pid, cls = '') {
    const p = V.players.find((x) => x.id === pid);
    if (!p) return { cls, html: '' };
    const icon = catImg(ctx.catOf?.(p.id), { cls: 'seat-cat', game: 'durak', fallback: p.bot ? BOT_ICON : '' }) + (p.bot ? '' : `<span class="dot ${online(pid) ? 'on' : 'off'}"></span>`);
    const acting = !!V.pending?.actors.includes(pid);
    const count = p.count ? `${p.count} card${p.count === 1 ? '' : 's'}` : 'no cards';
    return {
      cls: [cls, acting ? 'acting' : '', online(pid) ? '' : 'offline', V.out.includes(pid) ? 'is-out' : ''].filter(Boolean).join(' '),
      html: `<div class="who"><div class="name">${icon}<span>${escapeHtml(p.name)}</span></div>`
        + `<div class="meta">${roleBadges(pid)}<span>${count}</span>${p.losses ? `<span>· durak ×${p.losses}</span>` : ''}</div></div>`
        + fanHtml(p.count),
    };
  }

  function renderSeats() {
    const bottom = seat(V.attacker);
    const top = seat(V.defender);
    $('seatBottom').className = `seat seat-bottom ${bottom.cls}`;
    setHtml($('seatBottom'), bottom.html);
    $('seatTop').className = `seat seat-top ${top.cls}`;
    setHtml($('seatTop'), top.html);
    const n = V.order.length;
    const start = V.order.indexOf(V.defender);
    const others = [];
    for (let k = 1; k < n; k++) {
      const pid = V.order[(start + k) % n];
      if (pid !== V.attacker && pid !== V.defender) others.push(pid);
    }
    $('side').classList.toggle('compact', others.length > 4);
    setHtml($('side'), others.length
      ? '<h4>Around the table</h4>' + others.map((pid) => {
        const s = seat(pid);
        return `<div class="side-seat ${s.cls}">${s.html}</div>`;
      }).join('')
      : '');
  }

  function renderFelt() {
    const trump = V.trump;
    let deck = '';
    if (V.deckCount > 0) {
      deck += cardHtml(V.trumpCard, { trump, cls: 'trump-card' });
      const stack = Math.min(3, V.deckCount - 1);
      for (let i = 0; i < stack; i++) deck += backHtml('stack');
      deck += `<div class="count">${V.deckCount}</div>`;
    } else {
      deck = '<div class="empty-deck">Deck<br>empty</div>';
    }
    setHtml($('deck'), deck);
    const red = RED.has(trump);
    setHtml($('trumpInfo'), `<span class="suit ${red ? 'red' : 'black'}">${SUIT_SYMBOL[trump]}</span><span>Trump<b>${SUIT_NAME[trump]}</b></span>`);

    const lingering = linger && linger.until > Date.now() && !V.table.length;
    const shown = lingering ? linger.pairs : V.table;
    const now = new Set();
    const pairs = shown.map((x) => {
      now.add(x.a);
      if (x.d) now.add(x.d);
      const fa = lastTableCards.has(x.a) ? '' : 'fresh';
      const fd = x.d && !lastTableCards.has(x.d) ? 'fresh' : '';
      return `<div class="pair">${cardHtml(x.a, { cls: `att ${fa}` })}${x.d ? cardHtml(x.d, { cls: `def ${fd}` }) : ''}</div>`;
    });
    lastTableCards = now;
    const el = $('table');
    el.classList.toggle('taking', !!V.taking);
    el.classList.toggle('lingering', !!lingering);
    if (lingering) setHtml(el, pairs.join('') + `<div class="linger-label">${escapeHtml(linger.label)}</div>`);
    else if (!pairs.length && V.phase === 'playing') setHtml(el, `<p class="hint"><b>${escapeHtml(nameOf(V.attacker))}</b> leads against <b>${escapeHtml(nameOf(V.defender))}</b></p>`);
    else setHtml(el, pairs.join(''));

    const d = Math.min(3, Math.ceil(V.discard / 4));
    setHtml($('discard'), V.discard
      ? Array.from({ length: d }, () => backHtml()).join('') + `<div class="lbl">Bito · ${V.discard}</div>`
      : '<div class="lbl">Bito</div>');
  }

  function renderStatus() {
    const p = V.pending;
    const A = `<em>${escapeHtml(nameOf(V.attacker))}</em>`;
    const D = `<em>${escapeHtml(nameOf(V.defender))}</em>`;
    const list = (ids) => ids.map((a) => `<em>${escapeHtml(nameOf(a))}</em>`).join(', ');
    let s = '';
    if (V.phase === 'over') s = 'Game over';
    else if (!p) s = '';
    else if (p.kind === 'lead') s = `${A} leads the attack on ${D}`;
    else if (p.kind === 'defend') s = `${D} is defending · ${V.bigTable ? 'the players either side' : 'others'} can throw in matching ranks`;
    else if (p.kind === 'throw') s = `All covered · waiting for ${list(p.actors)} to throw in or tap Done`;
    else s = `${D} is taking · waiting for ${list(p.actors)} to add extras or tap Done`;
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
    const durak = V.durak;
    setHtml($('goIcon'), `<div class="go-mood">${V.order.filter((pid) => pid !== durak).map((pid) => moodCat(ctx.catOf?.(pid), durak ? 'delighted' : 'side-eye', 'durak')).join('')}${durak ? moodCat(ctx.catOf?.(durak), 'disappointed', 'durak') : ''}</div>`);
    $('goTitle').textContent = durak ? `${nameOf(durak)} is the durak!` : 'A draw: nobody is the durak';
    $('goText').textContent = durak ? 'Last one holding cards.' : 'The last players went out on the same bout.';
    const losses = (pid) => V.players.find((p) => p.id === pid)?.losses ?? 0;
    const rows = V.out.map((pid, i) => `<tr><td>${ordinal(i + 1)}</td><td>${escapeHtml(nameOf(pid))}</td><td>${losses(pid)}</td></tr>`);
    if (durak) rows.push(`<tr class="durak"><td>Durak</td><td>${escapeHtml(nameOf(durak))}</td><td>${losses(durak)}</td></tr>`);
    $('over').classList.toggle('crowd', rows.length > 6);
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
    switch (e.type) {
      case 'start':
        banner(`${nameOf(e.pid)} leads · ${e.trump ? 'lowest trump' : 'lowest card'} ${cardLabel(e.card)}`, 'good');
        break;
      case 'transfer':
        banner(`${nameOf(e.pid)} transfers to ${nameOf(e.to)}!`, 'good');
        break;
      case 'take':
        banner(e.timedOut ? `${nameOf(e.pid)} ran out of time and takes` : `${nameOf(e.pid)} takes`, 'bad');
        break;
      case 'beaten':
      case 'took':
        if (!e.gameOver && e.out?.length) banner(`${e.out.map(nameOf).join(' and ')} ${e.out.length > 1 ? 'are' : 'is'} out of cards!`, 'good');
        break;
    }
  }

  return {
    update(v, m = {}) {
      const prev = V;
      V = v;
      meta = m;
      const e = v.lastEvent;
      if (prev && e && e.seq !== prev.lastEvent?.seq && (e.type === 'beaten' || e.type === 'took') && !e.gameOver && prev.table?.length) {
        linger = { pairs: prev.table, label: e.type === 'beaten' ? `Bito: ${nameOf(e.pid)} beat it all` : `${nameOf(e.pid)} takes ${e.cards.length}`, until: Date.now() + LINGER_MS };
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
      root.classList.remove('dk', 'dk-table');
    },
  };
}
