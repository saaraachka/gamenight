// Scala 40's shared table for the TV: every player's melds in their own zone
// on the felt, the deck and discard pile with the last move, and a side column
// of seats with scores, how close each is to being out, and cards in hand.
// Between hands, the scores with everyone's leftover cards. Never shows a hand.
// Adapted from the Scala 40 repo's table/main.js (the lobby lives in the shell).

import { cardLabel } from './cards.js';
import { rulesFor } from './melds.js';
import { targetLabel } from './engine.js';
import { cardHtml, backHtml, fanHtml, meldHtml, escapeHtml, BOT_ICON } from './card-view.js';
import { moodCat, catImg } from '../../core/ui/cats.js';
import { setHtml, fmtClock } from '../../core/ui/html.js';

export function createTableView(root, ctx) {
  root.classList.add('s4', 's4-table');
  root.innerHTML = `
    <main class="arena">
      <header class="arena-head">
        <div data-r="status" class="status"></div>
        <div data-r="clock" class="clock" hidden></div>
        <span data-r="rulesTag" class="rules-tag"></span>
      </header>
      <div data-r="felt" class="felt"></div>
      <div class="piles">
        <div class="pile"><div data-r="stock" class="stock"></div><span class="pile-lbl">Deck</span></div>
        <div class="pile"><div data-r="discard" class="discard"></div><span class="pile-lbl">Discard</span></div>
        <div data-r="lastMove" class="last-move" aria-live="polite"></div>
      </div>
      <div data-r="banner" class="banner" aria-live="polite"></div>
    </main>
    <aside class="side">
      <h4>Players <span data-r="targetTag" class="muted"></span></h4>
      <div data-r="seats" class="side-seats"></div>
      <div data-r="legend" class="legend"></div>
    </aside>
    <div class="s4-tv-over" hidden>
      <div class="overlay-card">
        <div data-r="hoIcon" class="go-cards"></div>
        <h2 data-r="hoTitle"></h2>
        <p data-r="hoText" class="muted"></p>
        <table class="scores">
          <thead><tr><th>Player</th><th>Left in hand</th><th>This hand</th><th>Total</th></tr></thead>
          <tbody data-r="hoRows"></tbody>
        </table>
        <p data-r="hoNext" class="muted small"></p>
      </div>
    </div>`;
  const $ = (r) => root.querySelector(`[data-r="${r}"]`);
  const overEl = root.querySelector('.s4-tv-over');

  let V = null;
  let meta = {};
  let seenCards = new Set();
  let glowMelds = new Set();
  let glowTimer = null;

  const nameOf = (pid) => V?.players.find((p) => p.id === pid)?.name ?? 'Someone';
  const online = (pid) => ctx.isOnline(pid);

  function render(prev) {
    if (!V || V.phase === 'lobby') return;
    renderSide();
    renderFelt(prev);
    renderPiles(prev);
    renderStatus();
    renderHandOver();
    const R = rulesFor(V.settings.rules);
    $('rulesTag').textContent = `${R.name} · Hand ${V.round} · ${targetLabel(V.settings.target)}`;
    setHtml($('legend'), `Open with <b>40</b> · sets 3+ · runs <b>${R.minRun}+</b> · aces 11 (1 in A-2-3) · J Q K 10 · jokers 25${R.steal ? ' · after opening you can take table cards for new melds' : ''}`);
    $('targetTag').textContent = V.settings.target ? `· out at ${V.settings.target}` : '';
  }

  function renderSide() {
    const target = V.settings.target;
    $('seats').classList.toggle('compact', V.order.length > 4);
    setHtml($('seats'), V.order.map((pid) => {
      const p = V.players.find((x) => x.id === pid);
      if (!p) return '';
      const turn = V.turn?.pid === pid;
      const on = p.bot || online(pid);
      const icon = catImg(ctx.catOf?.(p.id), { cls: 'seat-cat', game: 'scala40', fallback: p.bot ? BOT_ICON : '' }) + (p.bot ? '' : `<span class="dot ${on ? 'on' : 'off'}"></span>`);
      const badge = p.out ? '<span class="role out">Out</span>'
        : p.opened ? '<span class="role opened">✓ Opened</span>'
          : '<span class="role closed">Needs 40</span>';
      const pct = target ? Math.min(100, Math.round((p.score / target) * 100)) : 0;
      const bar = target ? `<div class="bar" title="${p.score} of ${target}"><i style="width:${pct}%"></i></div>` : '';
      const doing = turn && V.phase === 'playing' ? `<span class="doing">${V.turn.drawn ? 'melding' : 'drawing'}</span>` : '';
      return `<div class="side-seat ${turn ? 'acting' : ''} ${p.out ? 'is-out' : ''} ${on ? '' : 'offline'}">`
        + `<div class="name">${icon}<span>${escapeHtml(p.name)}</span>${doing}</div>`
        + `<div class="meta">${badge}<span class="score">${p.score}${target ? `<small>/${target}</small>` : ''} pts</span></div>`
        + bar
        + (p.out ? '' : `<div class="count-row">${fanHtml(p.count)}<span class="n">${p.count} card${p.count === 1 ? '' : 's'}</span></div>`)
        + `</div>`;
    }).join(''));
  }

  function renderFelt(prev) {
    const now = new Set(V.melds.flatMap((m) => m.cards));
    const fresh = new Set([...now].filter((c) => prev?.phase === 'playing' && prev.round === V.round && !seenCards.has(c)));
    seenCards = now;
    const e = V.lastEvent;
    if (prev && e && e.seq !== prev.lastEvent?.seq && e.type === 'turn' && e.touched?.length) {
      glowMelds = new Set(e.touched);
      clearTimeout(glowTimer);
      glowTimer = setTimeout(() => { glowMelds = new Set(); for (const el of root.querySelectorAll('.felt .meld.glow')) el.classList.remove('glow'); }, 4000);
    }
    const zones = V.active.map((pid) => {
      const p = V.players.find((x) => x.id === pid);
      const mine = V.melds.filter((m) => m.owner === pid);
      const body = mine.length
        ? mine.map((m) => meldHtml(m, { fresh, cls: glowMelds.has(m.id) ? 'glow' : '' })).join('')
        : `<div class="zone-empty">${p.opened ? 'No melds' : 'Not open yet'}</div>`;
      return `<section class="zone ${V.turn?.pid === pid ? 'acting' : ''}"><h5>${escapeHtml(p.name)}</h5><div class="zone-melds">${body}</div></section>`;
    });
    const felt = $('felt');
    felt.style.setProperty('--cols', V.active.length <= 2 ? 1 : V.active.length <= 4 ? 2 : 3);
    setHtml(felt, zones.join(''));
    fitFelt();
  }

  /** Shrink the cards until every meld fits on screen. */
  function fitFelt() {
    const felt = $('felt');
    if (!felt.clientHeight) return;
    const vh = (root.clientHeight || window.innerHeight) / 100;
    let cw = 9.5;
    felt.style.setProperty('--cardw', `${cw * vh}px`);
    while (cw > 3.6 && (felt.scrollHeight > felt.clientHeight + 2 || [...felt.querySelectorAll('.zone')].some((z) => z.scrollWidth > z.clientWidth + 2))) {
      cw -= 0.4;
      felt.style.setProperty('--cardw', `${cw * vh}px`);
    }
  }

  function renderPiles(prev) {
    const stack = Math.min(3, V.stockCount);
    setHtml($('stock'), V.stockCount
      ? Array.from({ length: stack }, (_, i) => backHtml(`s${i}`)).join('') + `<div class="count">${V.stockCount}</div>`
      : '<div class="empty-pile">Empty</div>');
    setHtml($('discard'), V.discardTop
      ? (V.discardCount > 1 ? backHtml('under') : '') + cardHtml(V.discardTop, { cls: prev?.discardTop !== V.discardTop ? 'fresh top' : 'top' })
      : '<div class="empty-pile">Empty</div>');
    setHtml($('lastMove'), lastMoveText());
  }

  function lastMoveText() {
    const e = V.lastEvent;
    if (!e) return '';
    const n = (pid) => `<b>${escapeHtml(nameOf(pid))}</b>`;
    if (e.type === 'deal') return `Hand ${e.round} dealt · ${n(e.pid)} goes first`;
    if (e.type === 'draw') return e.from === 'discard' ? `${n(e.pid)} took ${cardLabel(e.card)} from the discard pile` : `${n(e.pid)} drew from the deck`;
    if (e.type === 'putBack') return `${n(e.pid)} put ${cardLabel(e.card)} back`;
    if (e.type === 'turn') {
      const bits = [];
      if (e.opened) bits.push(`opened with ${e.openPoints} points`);
      else if (e.newMelds?.length) bits.push(`laid ${e.newMelds.length === 1 ? 'a meld' : `${e.newMelds.length} melds`}`);
      if (e.added) bits.push(`added ${e.added} card${e.added === 1 ? '' : 's'}`);
      if (e.swaps) bits.push(`swapped ${e.swaps === 1 ? 'a joker' : `${e.swaps} jokers`}`);
      if (e.taken) bits.push(`took ${e.taken} card${e.taken === 1 ? '' : 's'} from the table`);
      bits.push(`discarded ${cardLabel(e.discard)}`);
      return `${n(e.pid)} ${bits.join(', ')}${e.timedOut ? ' (time ran out)' : ''}`;
    }
    if (e.type === 'stuck') return 'The deck ran out';
    return '';
  }

  function renderStatus() {
    let s = '';
    if (V.phase === 'playing' && V.turn) {
      const who = `<em>${escapeHtml(nameOf(V.turn.pid))}</em>`;
      const p = V.players.find((x) => x.id === V.turn.pid);
      const steps = ['Draw', 'Meld', 'Discard'].map((t, i) => `<span class="st ${(V.turn.drawn ? 1 : 0) === i ? 'now' : (V.turn.drawn && i === 0) ? 'done' : ''}">${i + 1} ${t}</span>`).join('');
      const sub = V.turn.drawn && !p?.opened ? 'needs 40 to open' : '';
      s = `${who} <span class="steps-inline">${steps}</span> <span class="sub">${sub}</span>`;
    } else if (V.phase === 'roundOver') s = 'Hand over';
    else if (V.phase === 'over') s = 'Match over';
    setHtml($('status'), s);
  }

  function renderHandOver() {
    const show = V.phase === 'roundOver' || V.phase === 'over';
    overEl.hidden = !show;
    if (!show) return;
    const r = V.roundResult;
    const isOver = V.phase === 'over';
    const target = V.settings.target;
    setHtml($('hoIcon'), `<div class="go-mood">${(isOver ? V.champion : r?.winner) ? moodCat(ctx.catOf?.(isOver ? V.champion : r.winner), 'delighted', 'scala40') : ''}</div>`);
    if (isOver) {
      $('hoTitle').textContent = V.champion ? `${nameOf(V.champion)} wins!` : 'Match over';
      $('hoText').textContent = target
        ? `Last one standing under ${target}.${r?.winner ? ` ${nameOf(r.winner)} went out in the final hand.` : ''}`
        : r?.winner ? `${nameOf(r.winner)} went out first.` : 'The deck ran out.';
    } else {
      $('hoTitle').textContent = r?.winner ? `${nameOf(r.winner)} went out!` : 'The deck ran out';
      const ko = r?.knocked?.length ? ` ${r.knocked.map(nameOf).join(' and ')} reached ${target} and ${r.knocked.length > 1 ? 'are' : 'is'} out.` : '';
      $('hoText').textContent = `Hand ${r?.round ?? V.round} scores.${ko}`;
    }
    setHtml($('hoRows'), (r?.rows || []).slice().sort((a, b) => a.total - b.total).map((row) => {
      const knocked = r.knocked.includes(row.pid);
      const cards = row.why === 'never opened'
        ? `<span class="muted">never opened · ${row.hand.length} cards</span>`
        : row.hand.length && row.pid !== r.winner
          ? `<div class="left-cards">${row.hand.map((c) => cardHtml(c)).join('')}</div>`
          : `<span class="muted">${escapeHtml(row.why)}</span>`;
      return `<tr class="${row.pid === r.winner ? 'winner' : ''} ${knocked ? 'knocked' : ''} ${row.pid === V.champion ? 'champ' : ''}">`
        + `<td>${escapeHtml(nameOf(row.pid))}${knocked ? ' <small>out</small>' : ''}</td>`
        + `<td>${cards}</td>`
        + `<td>${row.pen ? `+${row.pen}` : '0'}</td><td>${row.total}</td></tr>`;
    }).join(''));
    $('hoNext').textContent = isOver ? 'The host can start a new match from their phone.' : 'The host deals the next hand from their phone.';
  }

  function renderClock() {
    const el = $('clock');
    const c = meta.clock;
    if (!V || !c || V.phase !== 'playing') return (el.hidden = true);
    const left = Math.max(0, c.left - (Date.now() - c.at));
    el.hidden = false;
    el.textContent = fmtClock(left);
    el.classList.toggle('low', left <= 10000);
  }
  const clockInterval = setInterval(renderClock, 250);

  let bannerTimer = null;
  function banner(text, tone = '') {
    const el = $('banner');
    el.textContent = text;
    el.className = `banner show ${tone}`;
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => (el.className = `banner ${tone}`), 2600);
  }

  function announce(prev) {
    const e = V.lastEvent;
    if (!prev || !e || e.seq === prev.lastEvent?.seq || V.phase === 'lobby') return;
    const n = nameOf;
    if (e.type === 'deal') banner(`Hand ${e.round} · ${n(e.pid)} goes first`, 'good');
    else if (e.type === 'turn' && !e.handOver) {
      if (e.opened) banner(`${n(e.pid)} opens with ${e.openPoints}!`, 'good');
      else if (e.swaps) banner(`${n(e.pid)} grabbed a joker!`, 'good');
      else if (e.taken) banner(`${n(e.pid)} stole from the table!`, 'good');
      else if (e.timedOut) banner(`${n(e.pid)} ran out of time`, 'bad');
    }
  }

  const onResize = () => { if (V && V.phase !== 'lobby') fitFelt(); };
  window.addEventListener('resize', onResize);

  return {
    update(v, m = {}) {
      const prev = V;
      V = v;
      meta = m;
      render(prev);
      renderClock();
      announce(prev);
    },
    destroy() {
      clearInterval(clockInterval);
      clearTimeout(glowTimer);
      clearTimeout(bannerTimer);
      window.removeEventListener('resize', onResize);
      root.innerHTML = '';
      root.classList.remove('s4', 's4-table');
    },
  };
}
