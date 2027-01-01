// Durak on a phone: your hand, what you can do, and a compact copy of the
// table (who attacks whom, the cards in play, everyone's counts), so a phone
// is all you need. Adapted from the Durak repo's play/main.js.
//
// The shell gives us a root element and a context:
//   ctx.send(action) -> Promise<boolean>   ctx.cue({sound, haptic})
//   ctx.store                              ctx.isOnline(pid)

import { cardLabel, sortBySuit, sortByRank, SUIT_SYMBOL, RED } from './cards.js';
import { cardHtml, escapeHtml, BOT_ICON } from './card-view.js';
import { mustAct, ordinal } from './cues.js';
import { catImg, moodCat } from '../../core/ui/cats.js';
import { setHtml, fmtClock } from '../../core/ui/html.js';

const LINGER_MS = 2400;

export function createPhoneView(root, ctx) {
  root.classList.add('dk', 'dk-phone');
  root.innerHTML = `
    <div class="dk-play">
      <header class="dk-top">
        <div class="turn"><b data-r="turn"></b><span data-r="sub" class="muted"></span></div>
        <span data-r="timer" class="dk-timer" hidden></span>
        <span data-r="trump" class="trump-chip" title="Trump suit"></span>
      </header>
      <div data-r="matchup" class="matchup" aria-live="polite"></div>
      <div data-r="others" class="others"></div>
      <main data-r="area" class="table-area"><div data-r="table" class="table-cards"></div></main>
      <div data-r="info" class="info" aria-live="polite"></div>
      <section class="hand-area">
        <div class="hand-tools">
          <button data-r="sort" class="chip" type="button">Sort by rank</button>
          <span data-r="count" class="muted hand-count"></span>
        </div>
        <div data-r="hand" class="hand"></div>
      </section>
      <footer data-r="actions" class="actions"></footer>
    </div>
    <div class="dk-over" data-scroll hidden>
      <div class="over-card">
        <div data-r="overIcon" class="over-icon"></div>
        <h2 data-r="overTitle"></h2>
        <p data-r="overText" class="muted"></p>
        <ul data-r="overList" class="over-list"></ul>
      </div>
    </div>`;
  const $ = (r) => root.querySelector(`[data-r="${r}"]`);
  const play = root.querySelector('.dk-play');
  const over = root.querySelector('.dk-over');

  let S = null; // latest view
  let meta = {};
  let sel = null; // the raised card in your hand
  let target = null; // defending: the attack card you picked to beat (index into the table)
  let sortMode = ctx.store?.get('durak:sort') || 'suit';
  let takeArmed = false;
  let takeTimer = null;
  let message = null;
  let messageTimer = null;
  let sentAt = 0;
  let linger = null; // {pairs, label, until}
  let lingerTimer = null;

  // ---------------------------------------------------------------- helpers

  const nameOf = (pid) => (pid === S?.you ? 'You' : S?.players.find((p) => p.id === pid)?.name ?? 'Someone');
  const legal = () => S?.legal || { attack: [], defend: {}, transfer: [], canTake: false, canDone: false };
  const amOut = () => !!S?.out?.includes(S.you);
  const iAmDef = () => S?.defender === S?.you;
  const uncovered = () => (S?.table || []).map((x, i) => (x.d ? -1 : i)).filter((i) => i >= 0);
  /** The one hint kept on purpose: cards you could throw in right now. */
  const sitting = () => !!S?.bigTable && !S.attackers.includes(S.you);
  const throwable = () => (S?.table?.length && !iAmDef() ? legal().attack : []);
  const canTransferNow = () => !!(S?.settings.transfer && iAmDef() && !S.taking && S.table.length && !S.table.some((x) => x.d));
  function canSelect() {
    if (!S || S.phase !== 'playing' || amOut() || !S.hand?.length) return false;
    if (!S.table.length) return S.attacker === S.you;
    return iAmDef() ? !S.taking : true;
  }
  const busy = () => sentAt && Date.now() - sentAt < 3000;
  const defending = () => !!(sel && iAmDef() && !S.taking && uncovered().length);
  /** The attack card a Beat goes to: the one you tapped, or the only open one. */
  const beatTarget = () => (target != null && uncovered().includes(target) ? target : uncovered().length === 1 ? uncovered()[0] : null);

  async function send(action) {
    if (busy()) return;
    sentAt = Date.now();
    sel = null;
    target = null;
    disarmTake();
    if (action.type !== 'done' && action.type !== 'take') ctx.cue({ sound: 'snap', haptic: 'tick' });
    else ctx.cue({ haptic: 'tick' });
    render();
    const ok = await ctx.send(action);
    if (!ok) {
      sentAt = 0;
      say('Not connected right now. Try again in a moment.', 'err');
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
    if (e.type === 'transfer' && e.to === v.you) say(`${nameOf(e.pid)} transferred the attack to you!`, 'err');
    else if (e.type === 'transfer') say(`${nameOf(e.pid)} transferred to ${nameOf(e.to)}`);
    else if (e.type === 'start') say(`${nameOf(e.pid)} ${e.pid === v.you ? 'lead' : 'leads'}: ${e.trump ? 'lowest trump' : 'lowest card'} ${cardLabel(e.card)}`);
    else if (e.type === 'took' && e.pid === v.you) say(`You picked up ${e.cards.length} card${e.cards.length === 1 ? '' : 's'}`);
    else if (e.type === 'took') say(`${nameOf(e.pid)} took ${e.cards.length}`);
    else if (e.type === 'take' && e.timedOut && e.pid === v.you) say('Time ran out, so you take.', 'err');
    else if (e.type === 'beaten' && e.pid === v.you) say('Bito! You beat everything.');
    if ((e.type === 'beaten' || e.type === 'took') && e.out?.length) {
      const others = e.out.filter((p) => p !== v.you);
      if (others.length) say(`${others.map(nameOf).join(' and ')} ${others.length > 1 ? 'are' : 'is'} out of cards!`);
    }
  }

  function disarmTake() {
    takeArmed = false;
    clearTimeout(takeTimer);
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
    const durak = S.durak;
    setHtml($('overIcon'), moodCat(ctx.catOf?.(me), durak === me ? 'disappointed' : durak ? 'delighted' : 'side-eye', 'durak'));
    $('overTitle').textContent = durak === me ? "You're the durak!" : durak ? `You're safe! ${nameOf(durak)} is the durak.` : 'A draw: nobody is the durak';
    const place = S.out.indexOf(me);
    $('overText').textContent = place >= 0 ? `You got out ${ordinal(place + 1)}.` : '';
    const losses = (pid) => S.players.find((p) => p.id === pid)?.losses ?? 0;
    const rows = S.out.map((pid, i) => `<li class="${pid === me ? 'me' : ''}">${ordinal(i + 1)} · ${escapeHtml(nameOf(pid))}<span class="right">durak ×${losses(pid)}</span></li>`);
    if (durak) rows.push(`<li class="durak ${durak === me ? 'me' : ''}">Durak · ${escapeHtml(nameOf(durak))}<span class="right">durak ×${losses(durak)}</span></li>`);
    setHtml($('overList'), rows.join(''));
  }

  function renderGame() {
    const L = legal();
    const p = S.pending;
    const must = mustAct(S) || L.canDone;
    const canAdd = !must && throwable().length > 0;
    play.classList.toggle('must-act', must);
    play.classList.toggle('can-add', canAdd);

    const D = nameOf(S.defender);
    let title = '';
    let sub = '';
    if (amOut()) { title = "You're out: safe!"; sub = 'Watching the rest of the game'; }
    else if (!p) { title = ''; }
    else if (p.kind === 'lead') {
      if (S.attacker === S.you) { title = 'Your attack'; sub = `Pick a card to lead against ${D}`; }
      else if (iAmDef()) { title = "You're being attacked"; sub = `Waiting for ${nameOf(S.attacker)} to lead`; }
      else { title = 'Waiting'; sub = `${nameOf(S.attacker)} is about to lead`; }
    } else if (p.kind === 'defend') {
      if (iAmDef()) { title = 'Your defense'; sub = canTransferNow() ? 'Beat each card, transfer, or take' : 'Beat each card, or take them'; }
      else if (sitting()) { title = `${D} is defending`; sub = 'You sit this one out'; }
      else { title = `${D} is defending`; sub = throwable().length ? 'Highlighted cards can be thrown in' : 'Nothing of yours matches the table'; }
    } else if (p.kind === 'throw') {
      if (iAmDef()) { title = 'All covered'; sub = 'Waiting for everyone to tap Done'; }
      else if (L.canDone) { title = 'All covered'; sub = throwable().length ? 'Throw in a highlighted card, or tap Done' : 'Tap Done when you have nothing to add'; }
      else if (sitting()) { title = 'All covered'; sub = 'You sit this one out'; }
      else { title = 'All covered'; sub = "You're done · waiting on the others"; }
    } else {
      if (iAmDef()) { title = "You're taking"; sub = 'The others can add more before you pick up'; }
      else if (L.canDone) { title = `${D} is taking`; sub = throwable().length ? 'Add a highlighted card, or tap Done' : 'Tap Done when you have nothing to add'; }
      else if (sitting()) { title = `${D} is taking`; sub = 'You sit this one out'; }
      else { title = `${D} is taking`; sub = "You're done · waiting on the others"; }
    }
    $('turn').textContent = title;
    $('sub').textContent = sub;

    const red = RED.has(S.trump);
    $('trump').className = `trump-chip ${red ? 'red' : ''}`;
    setHtml($('trump'), `<small>Trump</small><span class="s">${SUIT_SYMBOL[S.trump]}</span>`);

    renderMatchup();
    renderOthers();
    renderTable();
    renderInfo();
    renderHand();
    renderActions();
    renderTimer();
  }

  /** Big and plain: who is attacking whom right now. */
  function renderMatchup() {
    const side = (pid, label) => {
      const me = pid === S.you;
      const pl = S.players.find((x) => x.id === pid);
      const off = !me && pl && !pl.bot && !ctx.isOnline(pid) ? ' <span class="off-tag">offline</span>' : '';
      return `<div class="mu-side ${me ? 'me' : ''}">${catImg(ctx.catOf?.(pid), { cls: 'mu-cat', game: 'durak', fallback: pl?.bot ? BOT_ICON : '' })}<small>${label}</small><b>${me ? 'You' : escapeHtml(pl?.name ?? '?')}</b><span class="mu-count">${pl?.count ?? 0} card${pl?.count === 1 ? '' : 's'}${off}</span></div>`;
    };
    setHtml($('matchup'), side(S.attacker, 'Attacking')
      + `<div class="mu-arrow" aria-hidden="true">→</div>`
      + side(S.defender, S.taking ? 'Taking' : 'Defending')
      + `<div class="mu-deck">${S.deckCount ? `${S.deckCount} in deck` : 'Deck empty'} · bito ${S.discard}</div>`);
    $('matchup').classList.toggle('taking', !!S.taking);
  }

  function renderOthers() {
    const n = S.order.length;
    const start = S.order.indexOf(S.you);
    const html = [];
    for (let k = 1; k < n; k++) {
      const pid = S.order[(start + k) % n];
      if (pid === S.attacker || pid === S.defender) continue;
      const pl = S.players.find((x) => x.id === pid);
      const place = S.out.indexOf(pid);
      const tag = place >= 0 ? `<span class="tag">out ${ordinal(place + 1)}</span>`
        : S.done.includes(pid) ? '<span class="tag done">✓ done</span>' : '';
      const off = !pl.bot && !ctx.isOnline(pid) ? ' offline' : '';
      html.push(`<div class="opp ${place >= 0 ? 'out' : ''}${off}">${catImg(ctx.catOf?.(pid), { cls: 'opp-cat', game: 'durak', fallback: pl.bot ? BOT_ICON : '' })}${escapeHtml(pl.name)} <span class="n">${pl.count}</span>${tag}</div>`);
    }
    const attDone = S.attacker !== S.you && S.done.includes(S.attacker) ? `<div class="opp"><span class="tag done">✓</span>${escapeHtml(nameOf(S.attacker))} is done</div>` : '';
    setHtml($('others'), html.length || attDone ? `<span class="others-lbl">Also playing</span>${html.join('')}${attDone}` : '');
  }

  function renderTable() {
    const area = $('area');
    const tableEl = $('table');
    area.classList.toggle('taking', !!S.taking);
    const vw = Math.min(root.clientWidth || window.innerWidth, 560);
    const shown = S.table.length || linger?.pairs.length || 0;
    const cw = shown > 4 ? Math.floor((vw - 70) / 5.2) : Math.floor((vw - 60) / 4.6);
    tableEl.style.setProperty('--cw', `${Math.max(40, Math.min(66, cw))}px`);
    const lingering = !S.table.length && linger && linger.until > Date.now();
    tableEl.classList.toggle('lingering', !!lingering);
    if (lingering) {
      setHtml(tableEl, linger.pairs.map((x) => `<div class="pair">${cardHtml(x.a, { cls: 'att' })}${x.d ? cardHtml(x.d, { cls: 'def' }) : ''}</div>`).join('')
        + `<div class="linger-label">${escapeHtml(linger.label)}</div>`);
      return;
    }
    if (!S.table.length) {
      setHtml(tableEl, `<div class="table-empty">${S.attacker === S.you ? 'Pick a card from your hand to attack.' : `Waiting for <b>${escapeHtml(nameOf(S.attacker))}</b> to lead.`}</div>`);
      return;
    }
    // While you're defending with a card picked, every uncovered card is
    // tappable. They all look the same: choosing a valid one is up to you.
    const pick = defending() && uncovered().length > 1;
    const chosen = beatTarget();
    setHtml(tableEl, S.table.map((x, i) => `<div class="pair">${cardHtml(x.a, { cls: `att ${pick && !x.d ? 'target' : ''} ${pick && i === chosen ? 'chosen' : ''}`, attrs: { 'data-target': i } })}${x.d ? cardHtml(x.d, { cls: 'def' }) : ''}</div>`).join(''));
  }

  function renderInfo() {
    const el = $('info');
    if (!S || S.phase !== 'playing') return setHtml(el, '');
    if (message) return setHtml(el, `<span class="${message.tone === 'err' ? 'err' : 'note'}">${escapeHtml(message.text)}</span>`);
    if (defending() && uncovered().length > 1) {
      const t = beatTarget();
      return setHtml(el, `<span class="note">${t == null ? `Tap the card on the table to beat with ${cardLabel(sel)}` : `Press Beat to play ${cardLabel(sel)} on ${cardLabel(S.table[t].a)}`}</span>`);
    }
    setHtml(el, '');
  }

  function renderHand() {
    const hand = S.hand || [];
    const sorted = sortMode === 'rank' ? sortByRank(hand, S.trump) : sortBySuit(hand, S.trump);
    const can = new Set(throwable());
    const vw = Math.min(root.clientWidth || window.innerWidth, 560);
    const cw = Math.max(48, Math.min(78, Math.floor((vw - 28) / 5.3)));
    const handEl = $('hand');
    handEl.style.setProperty('--cw', `${cw}px`);
    // Squeeze cards together as the hand grows so more fit per row.
    // Room left for cards: the tray's side padding, the hand's left padding (one overlap) and a little slack.
    const perRow = (n) => Math.floor((vw - 32 - cw * (1 + n)) / (cw * (1 - n))) + 1;
    let overlap = 0.12;
    while (overlap < 0.55 && perRow(overlap) < Math.min(sorted.length, 9)) overlap += 0.04;
    handEl.style.setProperty('--overlap', overlap.toFixed(2));
    $('sort').textContent = sortMode === 'rank' ? 'Sort by suit' : 'Sort by rank';
    $('count').textContent = `${hand.length} card${hand.length === 1 ? '' : 's'} · ★ = trump`;
    if (!hand.length) return setHtml(handEl, `<div class="hand-empty">${amOut() ? "No cards left. You're safe!" : 'No cards.'}</div>`);
    setHtml(handEl, sorted.map((c) => cardHtml(c, { trump: S.trump, cls: [c === sel ? 'sel' : '', can.has(c) && !busy() ? 'throwable' : ''].join(' ') })).join(''));
  }

  function renderActions() {
    const L = legal();
    const btns = [];
    const leading = S.pending?.kind === 'lead' && S.attacker === S.you;
    if (sel && leading) btns.push(`<button class="btn primary" data-do="attack">Play ${cardLabel(sel)}</button>`);
    if (sel && S.table.length && !iAmDef()) btns.push(`<button class="btn primary" data-do="attack">Throw in ${cardLabel(sel)}</button>`);
    if (defending() && beatTarget() != null) btns.push(`<button class="btn primary" data-do="defend">Beat ${cardLabel(S.table[beatTarget()].a)}</button>`);
    if (sel && canTransferNow()) btns.push(`<button class="btn transfer" data-do="transfer">Transfer → ${escapeHtml(nameOf(nextDefender()))}</button>`);
    if (L.canTake) btns.push(`<button class="btn take ${takeArmed ? 'armed' : ''}" data-do="take">${takeArmed ? 'Tap again to take' : 'Take'}</button>`);
    if (L.canDone) btns.push(`<button class="btn done" data-do="done">Done${S.taking ? '' : ' (bito)'}</button>`);
    if (!btns.length) {
      const hint = busy() ? 'Sending…'
        : amOut() ? 'Enjoy the show'
          : leading ? 'Pick a card to lead'
            : defending() ? 'Tap a card on the table to beat'
              : iAmDef() && S.pending?.kind === 'defend' ? 'Pick a card to beat with'
                : throwable().length ? 'Tap a highlighted card to raise it'
                : 'Waiting…';
      btns.push(`<div class="waiting">${hint}</div>`);
    }
    // While a move is on its way the buttons are disabled; that is part of the
    // markup so the next render (answer, error or timeout) re-enables them.
    const html = btns.join('');
    setHtml($('actions'), busy() ? html.replaceAll('<button ', '<button disabled ') : html);
  }

  function nextDefender() {
    const n = S.order.length;
    const i = S.order.indexOf(S.you);
    for (let k = 1; k < n; k++) {
      const pid = S.order[(i + k) % n];
      const pl = S.players.find((x) => x.id === pid);
      if (!S.out.includes(pid) && (pl.count > 0 || S.deckCount > 0)) return pid;
    }
    return null;
  }

  function renderTimer() {
    const el = $('timer');
    const c = meta.clock;
    if (!S || S.phase !== 'playing' || !c) return (el.hidden = true);
    const left = Math.max(0, c.left - (Date.now() - c.at));
    el.hidden = false;
    el.textContent = fmtClock(left);
    el.title = c.total >= 120000 ? 'Waiting on a disconnected player' : '';
    el.classList.toggle('low', left <= 5000 && (mustAct(S) || legal().canDone));
  }
  const timerInterval = setInterval(renderTimer, 250);

  // ---------------------------------------------------------------- input

  $('hand').addEventListener('click', (e) => {
    const el = e.target.closest('.card[data-card]');
    if (!el || !S || busy() || !canSelect()) return;
    const c = el.dataset.card;
    // Tap raises a card; tapping the raised card lowers it. Playing is always
    // a button press at the bottom, never a tap on the card.
    if (sel === c) {
      sel = null;
      target = null;
      ctx.cue({ haptic: 'tick' });
      return render();
    }
    sel = c;
    ctx.cue({ sound: 'pickup', haptic: 'tick' });
    render();
  });

  $('table').addEventListener('click', (e) => {
    const el = e.target.closest('.card.target');
    if (!el || !sel || busy()) return;
    const i = Number(el.dataset.target);
    target = target === i ? null : i;
    ctx.cue({ haptic: 'tick' });
    render();
  });

  $('actions').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-do]');
    if (!b || !S || busy()) return;
    switch (b.dataset.do) {
      case 'attack': return send({ type: 'attack', card: sel });
      case 'defend': return beatTarget() != null && send({ type: 'defend', card: sel, target: beatTarget() });
      case 'transfer': return send({ type: 'transfer', card: sel });
      case 'done': return send({ type: 'done' });
      case 'take':
        if (!takeArmed) {
          takeArmed = true;
          ctx.cue({ haptic: 'tick' });
          clearTimeout(takeTimer);
          takeTimer = setTimeout(() => { takeArmed = false; render(); }, 3000);
          return render();
        }
        return send({ type: 'take' });
    }
  });

  $('sort').addEventListener('click', () => {
    sortMode = sortMode === 'rank' ? 'suit' : 'rank';
    ctx.store?.set('durak:sort', sortMode);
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
      // A bout just ended: keep its cards up for a moment with the result.
      const e = v.lastEvent;
      if (prev && e && e.seq !== prev.lastEvent?.seq && (e.type === 'beaten' || e.type === 'took') && !e.gameOver && prev.table?.length) {
        linger = { pairs: prev.table, label: e.type === 'beaten' ? `Bito: ${nameOf(e.pid)} beat it all` : `${nameOf(e.pid)} ${e.pid === v.you ? 'take' : 'takes'} ${e.cards.length}`, until: Date.now() + LINGER_MS };
        clearTimeout(lingerTimer);
        lingerTimer = setTimeout(() => render(), LINGER_MS + 20);
      }
      if (sel && (!S.hand?.includes(sel) || !canSelect())) sel = null;
      if (!sel || !S.table?.[target] || S.table[target].d) target = null;
      if (!S.legal?.canTake) disarmTake();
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
      clearTimeout(lingerTimer);
      clearTimeout(messageTimer);
      window.removeEventListener('resize', onResize);
      root.innerHTML = '';
      root.classList.remove('dk', 'dk-phone');
    },
  };
}
