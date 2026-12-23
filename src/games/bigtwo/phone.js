// Big Two on a phone: your hand, a live verdict on what you've picked, the
// play on top, and everyone's card counts, so a phone is all you need.
// Adapted from the Big Two repo's play/main.js.
//
// The shell gives us a root element and a context:
//   ctx.send(action) -> Promise<boolean>   ctx.cue({sound, haptic})
//   ctx.store                              ctx.isOnline(pid)

import { cardLabel, sortBySuit, sortByRank } from './cards.js';
import { classify, whyNot, playableCombos } from './combos.js';
import { cardHtml, escapeHtml, BOT_ICON } from './card-view.js';
import { mustAct } from './cues.js';
import { catImg, moodCat } from '../../core/ui/cats.js';
import { icon } from '../../core/ui/icons.js';
import { setHtml, fmtClock } from '../../core/ui/html.js';

export function createPhoneView(root, ctx) {
  root.classList.add('b2', 'b2-phone');
  root.innerHTML = `
    <div class="b2-play">
      <header class="b2-top">
        <div class="turn"><b data-r="turn"></b><span data-r="sub" class="muted"></span></div>
        <span data-r="timer" class="b2-timer" hidden></span>
      </header>
      <div data-r="others" class="others"></div>
      <main class="table-area"><div data-r="table" class="table-cards"></div></main>
      <div data-r="info" class="info" aria-live="polite"></div>
      <section class="hand-area">
        <div class="hand-tools">
          <button data-r="sort" class="chip" type="button">Sort by suit</button>
          <button data-r="hint" class="chip hint-chip" type="button">${icon('bulb')}Hint</button>
          <button data-r="clear" class="chip" type="button" hidden>Clear</button>
          <span data-r="count" class="muted hand-count"></span>
        </div>
        <div data-r="hand" class="hand"></div>
      </section>
      <footer data-r="actions" class="actions"></footer>
    </div>
    <div class="b2-over" data-scroll hidden>
      <div class="over-card">
        <div data-r="overIcon" class="over-icon"></div>
        <h2 data-r="overTitle"></h2>
        <p data-r="overText" class="muted"></p>
        <ul data-r="overList" class="over-list"></ul>
        <p class="muted small">Points are bad: lowest total wins the night.</p>
      </div>
    </div>`;
  const $ = (r) => root.querySelector(`[data-r="${r}"]`);
  const play = root.querySelector('.b2-play');
  const over = root.querySelector('.b2-over');

  let S = null; // latest view (public + your hand)
  let meta = {};
  let sel = [];
  let sortMode = ctx.store?.get('bigtwo:sort') || 'rank';
  let hintIndex = -1;
  let hintSeq = -1;
  let message = null;
  let messageTimer = null;
  let sentAt = 0;
  let lastTopKey = '';

  // ---------------------------------------------------------------- helpers

  const nameOf = (pid) => (pid === S?.you ? 'You' : S?.players.find((p) => p.id === pid)?.name ?? 'Someone');
  const legal = () => S?.legal || { myTurn: false, toBeat: null, canPass: false, mustInclude: null };
  const busy = () => sentAt && Date.now() - sentAt < 3000;
  const myTurn = () => !!legal().myTurn && !busy();

  /** Live verdict on the current selection: {ok, text}. */
  function verdict() {
    if (!sel.length) return null;
    const L = legal();
    const combo = classify(sel);
    if (!L.myTurn) return combo ? { ok: true, text: combo.label } : { ok: false, text: whyNot(sel, null) };
    const why = whyNot(sel, L.toBeat);
    if (why) return { ok: false, text: why };
    if (L.mustInclude && !sel.includes(L.mustInclude)) return { ok: false, text: `Your first play has to include the ${cardLabel(L.mustInclude)}.` };
    return { ok: true, text: L.toBeat ? `${combo.label} · beats it ✓` : `${combo.label} ✓` };
  }

  async function send(action) {
    if (busy()) return;
    sentAt = Date.now();
    if (action.type === 'play') { sel = []; ctx.cue({ sound: 'snap', haptic: 'tick' }); }
    else ctx.cue({ haptic: 'tick' });
    render();
    const ok = await ctx.send(action);
    if (!ok) {
      sentAt = 0;
      say('Not connected right now. Try again in a moment.', 'err');
      render();
    }
    setTimeout(() => { if (sentAt && Date.now() - sentAt >= 2900) { sentAt = 0; render(); } }, 3000);
  }

  function say(text, tone = 'note', ms = 3500) {
    message = { text, tone };
    clearTimeout(messageTimer);
    messageTimer = setTimeout(() => { message = null; renderInfo(); }, ms);
    renderInfo();
  }

  function noticeFromEvent(prev, v) {
    const e = v.lastEvent;
    if (!prev || !e || e.seq === prev.lastEvent?.seq || v.phase !== 'playing') return;
    if (e.type === 'start') say(e.pid === v.you ? `You have the ${cardLabel(e.card)}, so you go first. Your play must include it.` : `${nameOf(e.pid)} has the ${cardLabel(e.card)} and goes first.`);
    else if (e.type === 'pass' && e.trickWon === v.you) say('Everyone passed. You lead: play anything!');
    else if (e.type === 'pass' && e.trickWon) say(`Everyone passed. ${nameOf(e.trickWon)} leads.`);
    else if (e.type === 'pass' && e.timedOut && e.pid === v.you) say('Time ran out, so you passed.', 'err');
    else if (e.type === 'play' && e.timedOut && e.pid === v.you) say('Time ran out, so your lowest card was played.', 'err');
    else if (e.type === 'play' && e.left === 1 && e.pid !== v.you) say(`${nameOf(e.pid)} has 1 card left! Don't lead a low single.`, 'err', 5000);
  }

  // ---------------------------------------------------------------- render

  function render() {
    if (!S) return;
    const isOver = S.phase === 'over';
    play.hidden = isOver;
    over.hidden = !isOver;
    if (isOver) return renderOver();
    renderGame();
  }

  function renderOver() {
    const me = S.you;
    const won = S.winner === me;
    const mine = S.result?.find((r) => r.pid === me);
    setHtml($('overIcon'), moodCat(ctx.catOf?.(me), won ? 'delighted' : 'disappointed', 'bigtwo'));
    $('overTitle').textContent = won ? 'You win!' : `${nameOf(S.winner)} wins`;
    $('overText').textContent = won
      ? 'Out of cards first. Zero points for you.'
      : mine ? `You had ${mine.left} card${mine.left === 1 ? '' : 's'} left: +${mine.pts} point${mine.pts === 1 ? '' : 's'}.` : '';
    const rows = S.players.slice().sort((a, b) => a.points - b.points)
      .map((p) => `<li class="${p.id === me ? 'me' : ''}">${escapeHtml(nameOf(p.id))}<span class="right">${p.points} pts · ${p.wins} win${p.wins === 1 ? '' : 's'}</span></li>`);
    setHtml($('overList'), rows.join(''));
  }

  function renderGame() {
    const L = legal();
    play.classList.toggle('must-act', !!L.myTurn);
    let title;
    let sub;
    if (L.myTurn) {
      if (!L.toBeat) { title = 'Your lead'; sub = L.mustInclude ? `Play anything that includes the ${cardLabel(L.mustInclude)}` : 'Play any single, pair, three or five-card hand'; }
      else { title = 'Your turn'; sub = `Beat ${S.last.label} with ${S.last.cards.length} card${S.last.cards.length === 1 ? '' : 's'}, or pass`; }
    } else {
      title = `${nameOf(S.turn)}'s turn`;
      sub = S.last ? `${S.last.label} is on top` : `${nameOf(S.turn)} is leading`;
    }
    $('turn').textContent = title;
    $('sub').textContent = sub;
    renderOthers();
    renderTable();
    renderInfo();
    renderHand();
    renderActions();
    renderTimer();
  }

  function renderOthers() {
    const n = S.order.length;
    const start = Math.max(0, S.order.indexOf(S.you));
    const html = [];
    for (let k = 1; k < n; k++) {
      const pid = S.order[(start + k) % n];
      const pl = S.players.find((x) => x.id === pid);
      if (!pl) continue;
      const tags = [];
      if (S.turn === pid) tags.push('<span class="tag turn">turn</span>');
      if (S.passed.includes(pid)) tags.push('<span class="tag">passed</span>');
      if (pl.count === 1) tags.push('<span class="tag warn">1 card!</span>');
      const off = !pl.bot && !ctx.isOnline(pid) ? ' offline' : '';
      html.push(`<div class="opp ${S.turn === pid ? 'acting' : ''} ${S.passed.includes(pid) ? 'out' : ''}${off}">${catImg(ctx.catOf?.(pid), { cls: 'opp-cat', game: 'bigtwo', fallback: pl.bot ? BOT_ICON : '' })}${escapeHtml(pl.name)} <span class="n">${pl.count}</span>${tags.join('')}</div>`);
    }
    setHtml($('others'), html.join(''));
  }

  function renderTable() {
    const el = $('table');
    const vw = Math.min(root.clientWidth || window.innerWidth, 560);
    el.style.setProperty('--cw', `${Math.max(44, Math.min(72, Math.floor((vw - 70) / 5.3)))}px`);
    if (!S.last) {
      lastTopKey = '';
      return setHtml(el, `<div class="table-empty">${legal().myTurn ? '<b>The table is clear.</b><br>You lead: play anything.' : `Waiting for <b>${escapeHtml(nameOf(S.turn))}</b> to lead.`}</div>`);
    }
    const key = S.last.cards.join(',');
    const fresh = key !== lastTopKey ? 'fresh' : '';
    lastTopKey = key;
    setHtml(el, `<div class="top-play">${S.last.cards.map((c) => cardHtml(c, { cls: fresh })).join('')}</div>`
      + `<div class="top-label"><b>${escapeHtml(nameOf(S.last.pid))}</b> played ${escapeHtml(S.last.label)}</div>`);
  }

  function renderInfo() {
    const el = $('info');
    if (!S || S.phase !== 'playing') return setHtml(el, '');
    if (message) return setHtml(el, `<span class="${message.tone === 'err' ? 'err' : 'note'}">${escapeHtml(message.text)}</span>`);
    const v = verdict();
    if (v) return setHtml(el, `<span class="${v.ok ? 'ok' : 'warn'}">${escapeHtml(v.text)}</span>`);
    if (legal().myTurn) return setHtml(el, '<span class="note">Tap cards to select them. Stuck? Tap Hint.</span>');
    setHtml(el, '');
  }

  function renderHand() {
    const hand = S.hand || [];
    const sorted = sortMode === 'suit' ? sortBySuit(hand) : sortByRank(hand);
    const vw = Math.min(root.clientWidth || window.innerWidth, 560);
    const cw = Math.max(46, Math.min(74, Math.floor((vw - 28) / 5.6)));
    const handEl = $('hand');
    handEl.style.setProperty('--cw', `${cw}px`);
    const perRow = (o) => Math.floor((vw - 24 - cw) / (cw * (1 - o))) + 1;
    let overlap = 0.12;
    while (overlap < 0.55 && perRow(overlap) < Math.min(sorted.length, 9)) overlap += 0.04;
    handEl.style.setProperty('--overlap', overlap.toFixed(2));
    $('sort').textContent = sortMode === 'suit' ? 'Sort by rank' : 'Sort by suit';
    $('count').textContent = `${hand.length} card${hand.length === 1 ? '' : 's'}`;
    $('clear').hidden = !sel.length;
    $('hint').hidden = !legal().myTurn;
    const must = legal().mustInclude;
    setHtml(handEl, sorted.map((c) => cardHtml(c, { cls: [sel.includes(c) ? 'sel' : '', c === must ? 'must' : ''].join(' ') })).join(''));
  }

  function renderActions() {
    const L = legal();
    const btns = [];
    if (L.myTurn) {
      const v = verdict();
      const label = sel.length ? `Play ${sel.length} card${sel.length === 1 ? '' : 's'}` : 'Play';
      btns.push(`<button class="btn primary" data-do="play" ${v?.ok ? '' : 'disabled'}>${label}</button>`);
      if (L.canPass) btns.push('<button class="btn pass" data-do="pass">Pass</button>');
    } else {
      btns.push(`<div class="waiting">${busy() ? 'Sending…' : `Waiting for ${escapeHtml(nameOf(S.turn))}…`}</div>`);
    }
    // Disabled-while-sending is part of the markup, so the next render re-enables.
    const html = btns.join('');
    setHtml($('actions'), busy() ? html.replaceAll('<button ', '<button disabled ') : html);
  }

  function renderTimer() {
    const el = $('timer');
    const c = meta.clock;
    if (!S || S.phase !== 'playing' || !c) return (el.hidden = true);
    const left = Math.max(0, c.left - (Date.now() - c.at));
    el.hidden = false;
    el.textContent = fmtClock(left);
    el.title = c.total >= 120000 ? 'Waiting on a disconnected player' : '';
    el.classList.toggle('low', left <= 5000 && mustAct(S));
  }
  const timerInterval = setInterval(renderTimer, 250);

  // ---------------------------------------------------------------- input

  $('hand').addEventListener('click', (e) => {
    const el = e.target.closest('.card[data-card]');
    if (!el || !S || S.phase !== 'playing') return;
    const c = el.dataset.card;
    // You can line up a play while waiting; only the Play button needs your turn.
    if (sel.includes(c)) sel = sel.filter((x) => x !== c);
    else if (sel.length < 5) sel = [...sel, c];
    else return say('You can play at most 5 cards.', 'err');
    ctx.cue({ sound: 'pickup', haptic: 'tick' });
    render();
  });

  $('actions').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-do]');
    if (!b || !S || !myTurn()) return;
    if (b.dataset.do === 'play') return send({ type: 'play', cards: sel.slice() });
    if (b.dataset.do === 'pass') { sel = []; return send({ type: 'pass' }); }
  });

  $('hint').addEventListener('click', () => {
    if (!S || !legal().myTurn) return;
    const L = legal();
    if (S.seq !== hintSeq) { hintSeq = S.seq; hintIndex = -1; }
    const opts = playableCombos(S.hand, L.toBeat, L.mustInclude)
      .sort((a, b) => a.tier - b.tier || a.size - b.size || a.key - b.key);
    if (!opts.length) {
      sel = [];
      say('Nothing in your hand beats it. Tap Pass.', 'note');
      return render();
    }
    hintIndex = (hintIndex + 1) % opts.length;
    sel = opts[hintIndex].cards.slice();
    ctx.cue({ haptic: 'tick' });
    if (opts.length > 1) say(`Option ${hintIndex + 1} of ${opts.length} · tap Hint again for another`, 'note', 2500);
    render();
  });

  $('clear').addEventListener('click', () => { sel = []; render(); });

  $('sort').addEventListener('click', () => {
    sortMode = sortMode === 'suit' ? 'rank' : 'suit';
    ctx.store?.set('bigtwo:sort', sortMode);
    render();
  });

  const onResize = () => render();
  window.addEventListener('resize', onResize);

  return {
    update(v, m = {}) {
      const prev = S;
      S = v;
      meta = m;
      if (!m.sending) sentAt = 0;
      sel = sel.filter((c) => S.hand?.includes(c));
      render();
      noticeFromEvent(prev, S);
    },
    error(msg) {
      sentAt = 0;
      say(msg, 'err');
      render();
    },
    destroy() {
      clearInterval(timerInterval);
      clearTimeout(messageTimer);
      window.removeEventListener('resize', onResize);
      root.innerHTML = '';
      root.classList.remove('b2', 'b2-phone');
    },
  };
}
