// Scopa on a phone: your three cards, the table, what the card you picked will
// capture (and a choice when there's more than one way), plus everyone's
// points along the top. Between hands it shows your scoring breakdown.
// Adapted from the Scopa repo's play/main.js.
//
// The shell gives us a root element and a context:
//   ctx.send(action) -> Promise<boolean>   ctx.cue({sound, haptic})
//   ctx.store                              ctx.isOnline(pid)

import { valueOf, sortByValue } from './cards.js';
import { captureOptions, matchOption, sumOf } from './capture.js';
import { rankMoves } from './bot.js';
import { cardHtml, escapeHtml, BOT_ICON, setDeckStyle, label } from './card-view.js';
import { mustAct } from './cues.js';
import { catImg, moodCat } from '../../core/ui/cats.js';
import { icon } from '../../core/ui/icons.js';
import { setHtml, fmtClock } from '../../core/ui/html.js';

export function createPhoneView(root, ctx) {
  root.classList.add('sc', 'sc-phone');
  root.innerHTML = `
    <div class="sc-play">
      <header class="sc-top">
        <div class="turn"><b data-r="turn"></b><span data-r="sub" class="muted"></span></div>
        <span data-r="timer" class="sc-timer" hidden></span>
      </header>
      <div data-r="others" class="others"></div>
      <main class="table-area">
        <div class="table-head"><span>Table</span><span data-r="deckLeft" class="muted"></span></div>
        <div data-r="table" class="table-cards"></div>
        <div data-r="options" class="options"></div>
      </main>
      <div data-r="info" class="info" aria-live="polite"></div>
      <section class="hand-area">
        <div class="hand-tools">
          <span class="hand-lbl">Your hand</span>
          <button data-r="hint" class="chip hint-chip" type="button">${icon('bulb')}Hint</button>
          <button data-r="clear" class="chip" type="button" hidden>Clear</button>
        </div>
        <div data-r="hand" class="hand"></div>
      </section>
      <footer data-r="actions" class="actions"></footer>
    </div>
    <div class="sc-over" data-scroll hidden>
      <div class="over-card">
        <div data-r="overIcon" class="over-icon"></div>
        <h2 data-r="overTitle"></h2>
        <p data-r="overText" class="muted"></p>
        <ul data-r="overBreakdown" class="breakdown"></ul>
        <ul data-r="overList" class="over-list"></ul>
      </div>
    </div>`;
  const $ = (r) => root.querySelector(`[data-r="${r}"]`);
  const play = root.querySelector('.sc-play');
  const over = root.querySelector('.sc-over');

  let S = null;
  let meta = {};
  let selCard = null; // the hand card you picked
  let selTake = []; // which table cards it will take
  let hintIndex = -1;
  let hintSeq = -1;
  let message = null;
  let messageTimer = null;
  let sentAt = 0;
  let lastTable = [];

  // ---------------------------------------------------------------- helpers

  const nameOf = (pid) => (pid === S?.you ? 'You' : S?.players.find((p) => p.id === pid)?.name ?? 'Someone');
  const legal = () => S?.legal || { myTurn: false, finalPlay: false };
  const busy = () => sentAt && Date.now() - sentAt < 3000;
  const myTurn = () => !!legal().myTurn && !busy();
  const L = (c) => label(c);
  const list = (cards) => cards.map(L).join(' + ');
  const optionsFor = (card) => (card ? captureOptions(S.table || [], card) : []);

  /** Pick a card; preselect its best capture (the player can switch). */
  function selectCard(card) {
    selCard = card;
    selTake = [];
    if (!card) return;
    const opts = optionsFor(card);
    if (opts.length === 1) selTake = opts[0];
    else if (opts.length > 1) {
      const best = rankMoves([card], S.table, { finalPlay: legal().finalPlay }).find((m) => m.card === card);
      selTake = best?.take || opts[0];
    }
  }

  /** Live verdict on the current selection: {text, tone}. */
  function verdict() {
    if (!selCard) return null;
    const opts = optionsFor(selCard);
    const after = (S.table || []).filter((c) => !selTake.includes(c));
    const left = sumOf(selTake.length ? after : [...S.table, selCard]);
    const risky = (selTake.length ? after.length : true) && left <= 10;
    const risk = risky ? ` · leaves ${left} on the table` : '';
    if (!opts.length) return { tone: risky ? 'warn' : 'note', text: `Nothing adds up to ${valueOf(selCard)}: it goes on the table${risk}` };
    if (!after.length) {
      return legal().finalPlay
        ? { tone: 'ok', text: 'Takes everything (last card of the hand, so no scopa)' }
        : { tone: 'scopa', text: `SCOPA! Takes ${list(selTake)} and sweeps the table` };
    }
    const extra = opts.length > 1 ? ` · ${opts.length} choices` : '';
    return { tone: risky ? 'warn' : 'ok', text: `Takes ${list(selTake)}${extra}${risk}` };
  }

  async function send(action) {
    if (busy()) return;
    sentAt = Date.now();
    selCard = null;
    selTake = [];
    ctx.cue({ sound: 'snap', haptic: 'tick' });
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
    if (e.type === 'start') say(e.pid === v.you ? `Hand ${e.hand}: you play first.` : `Hand ${e.hand}: ${nameOf(e.pid)} plays first.`);
    else if (e.type === 'play' && e.timedOut && e.pid === v.you) say('Time ran out, so your lowest card was played.', 'err');
    else if (e.type === 'play' && e.pid !== v.you) {
      const what = e.took.length ? `took ${list(e.took)} with ${L(e.card)}` : `laid down ${L(e.card)}`;
      say(`${nameOf(e.pid)} ${what}${e.scopa ? ' · Scopa!' : ''}`, e.scopa ? 'err' : 'note', 4000);
    } else if (e.type === 'play' && e.dealt) say('Three more cards each.');
  }

  // ---------------------------------------------------------------- render

  function render() {
    if (!S) return;
    setDeckStyle(S.settings?.deck);
    const done = S.phase === 'scored' || S.phase === 'over';
    play.hidden = done;
    over.hidden = !done;
    if (done) return renderOver();
    renderGame();
  }

  function renderOver() {
    const me = S.you;
    const isOver = S.phase === 'over';
    const res = S.handResult;
    const mine = res?.rows.find((r) => r.pid === me);
    const W = res?.winners || {};
    setHtml($('overIcon'), isOver ? moodCat(ctx.catOf?.(me), S.winner === me ? 'delighted' : 'disappointed', 'scopa') : cardHtml('7D', { cls: 'icon-card' }));
    $('overTitle').textContent = isOver ? (S.winner === me ? 'You win the match!' : `${nameOf(S.winner)} wins the match`) : `Hand ${S.handNumber}: +${mine?.points ?? 0} for you`;
    const coins = S.settings.deck === 'french' ? 'diamonds' : 'coins';
    $('overText').textContent = isOver ? `First to ${S.settings.target}.` : S.tiedAtTarget ? 'Tied at the top: one more hand decides it.' : `First to ${S.settings.target} wins the match.`;
    const line = (got, text, detail) => `<li class="${got ? 'got' : ''}"><span>${text}</span><span class="right">${detail}${got ? ' <b>+1</b>' : ''}</span></li>`;
    const tieOr = (k) => (W[k] ? `${escapeHtml(nameOf(W[k]))} had the most` : 'tied, nobody scores');
    setHtml($('overBreakdown'), mine ? [
      `<li class="${mine.scope ? 'got' : ''}"><span>Scope</span><span class="right">${mine.scope}${mine.scope ? ` <b>+${mine.scope}</b>` : ''}</span></li>`,
      line(W.cards === me, 'Most cards', W.cards === me ? `${mine.cards}` : `${mine.cards} · ${tieOr('cards')}`),
      line(W.denari === me, `Most ${coins}`, W.denari === me ? `${mine.denari}` : `${mine.denari} · ${tieOr('denari')}`),
      line(W.settebello === me, 'Settebello', W.settebello === me ? '★' : W.settebello ? escapeHtml(nameOf(W.settebello)) : '–'),
      line(W.primiera === me, 'Primiera', `${mine.primiera ?? 'missing a suit'}${W.primiera !== me ? ` · ${W.primiera ? `${escapeHtml(nameOf(W.primiera))} won` : 'tied'}` : ''}`),
    ].join('') : '');
    const rows = S.players.slice().sort((a, b) => b.points - a.points)
      .map((p) => `<li class="${p.id === me ? 'me' : ''}">${escapeHtml(nameOf(p.id))}<span class="right">${p.points} pts${p.wins ? ` · ${p.wins} won` : ''}</span></li>`);
    setHtml($('overList'), rows.join(''));
  }

  function renderGame() {
    const Lg = legal();
    play.classList.toggle('must-act', !!Lg.myTurn);
    // Drop a selection that no longer fits (the table changed under it).
    if (selCard && !S.hand?.includes(selCard)) selCard = null;
    if (selCard && selTake.some((c) => !S.table.includes(c))) selectCard(selCard);
    if (selCard && selTake.length && !matchOption(optionsFor(selCard), selTake)) selectCard(selCard);

    $('turn').textContent = Lg.myTurn ? 'Your turn' : `${nameOf(S.turn)}'s turn`;
    $('sub').textContent = Lg.myTurn
      ? (Lg.finalPlay ? 'Last card of the hand' : 'Play one card: capture or lay it down')
      : `Hand ${S.handNumber} · first to ${S.settings.target}`;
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
    for (let k = 0; k < n; k++) {
      const pid = S.order[(start + k) % n];
      const pl = S.players.find((x) => x.id === pid);
      if (!pl) continue;
      const stars = pl.scope ? `<span class="stars">${'★'.repeat(Math.min(pl.scope, 4))}${pl.scope > 4 ? pl.scope : ''}</span>` : '';
      const me = pid === S.you;
      const off = !me && !pl.bot && !ctx.isOnline(pid) ? ' offline' : '';
      html.push(`<div class="opp ${S.turn === pid ? 'acting' : ''} ${me ? 'me' : ''}${off}">${catImg(ctx.catOf?.(pid), { cls: 'opp-cat', game: 'scopa', fallback: pl.bot ? BOT_ICON : '' })}${me ? 'You' : escapeHtml(pl.name)} <b class="pts">${pl.points}</b>${stars}<span class="n" title="Captured">${pl.captured}</span></div>`);
    }
    setHtml($('others'), html.join(''));
  }

  function renderTable() {
    const el = $('table');
    const table = S.table || [];
    const vw = Math.min(root.clientWidth || window.innerWidth, 560);
    const n = Math.max(table.length, 4);
    const perRow = n <= 4 ? 4 : n <= 10 ? Math.ceil(n / 2) : Math.ceil(n / 3);
    el.style.setProperty('--cardw', `${Math.max(38, Math.min(70, Math.floor((vw - 40) / (perRow * 1.12))))}px`);
    $('deckLeft').textContent = S.deckLeft ? `${S.deckLeft} cards left in the deck` : 'Last deal';
    const opts = optionsFor(selCard);
    const inAny = new Set(opts.flat());
    if (!table.length) setHtml(el, '<div class="table-empty">The table is empty.<br>Whatever you play stays here.</div>');
    else setHtml(el, table.map((c) => cardHtml(c, { cls: [selTake.includes(c) ? 'take' : inAny.has(c) ? 'option' : '', !lastTable.includes(c) ? 'fresh' : ''].join(' ') })).join(''));
    lastTable = table.slice();
    // More than one way to capture: show the choices as chips.
    setHtml($('options'), opts.length > 1
      ? '<span class="opt-lbl">Take:</span>' + opts.map((o, i) => `<button class="opt ${matchOption([o], selTake) ? 'on' : ''}" data-opt="${i}">${o.map((c) => cardHtml(c, { cls: 'mini' })).join('')}</button>`).join('')
      : '');
  }

  function renderInfo() {
    const el = $('info');
    if (!S || S.phase !== 'playing') return setHtml(el, '');
    if (message) return setHtml(el, `<span class="${message.tone === 'err' ? 'err' : 'note'}">${escapeHtml(message.text)}</span>`);
    const v = verdict();
    if (v) return setHtml(el, `<span class="${v.tone}">${escapeHtml(v.text)}</span>`);
    if (legal().myTurn) return setHtml(el, '<span class="note">Tap a card in your hand. Stuck? Tap Hint.</span>');
    setHtml(el, '');
  }

  function renderHand() {
    const hand = sortByValue(S.hand || []);
    const vw = Math.min(root.clientWidth || window.innerWidth, 560);
    const cw = Math.max(70, Math.min(104, Math.floor((vw - 60) / 3.3)));
    $('hand').style.setProperty('--cardw', `${cw}px`);
    $('clear').hidden = !selCard;
    $('hint').hidden = !legal().myTurn;
    setHtml($('hand'), hand.length
      ? hand.map((c) => cardHtml(c, { cls: [c === selCard ? 'sel' : '', optionsFor(c).length && legal().myTurn ? 'can-take' : ''].join(' ') })).join('')
      : '<div class="hand-empty">No cards. Three more each when everyone is out.</div>');
  }

  function renderActions() {
    const Lg = legal();
    const btns = [];
    if (Lg.myTurn) {
      let lbl = 'Play';
      let cls = 'primary';
      if (selCard) {
        const after = S.table.filter((c) => !selTake.includes(c));
        if (selTake.length && !after.length && !Lg.finalPlay) { lbl = 'Scopa! Take them all'; cls = 'primary scopa'; }
        else if (selTake.length) lbl = `Take ${selTake.length} card${selTake.length === 1 ? '' : 's'}`;
        else lbl = 'Lay it on the table';
      }
      btns.push(`<button class="btn ${cls}" data-do="play" ${selCard ? '' : 'disabled'}>${lbl}</button>`);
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
    // You can line up a card while waiting; only the Play button needs your turn.
    selectCard(selCard === c ? null : c);
    ctx.cue({ sound: 'pickup', haptic: 'tick' });
    render();
  });

  // Tapping a table card picks a capture that includes it (tap again to cycle).
  $('table').addEventListener('click', (e) => {
    const el = e.target.closest('.card[data-card]');
    if (!el || !selCard) return;
    const c = el.dataset.card;
    const opts = optionsFor(selCard).filter((o) => o.includes(c));
    if (!opts.length) {
      say(optionsFor(selCard).length ? `${L(selCard)} can't take that card.` : `Nothing here adds up to ${valueOf(selCard)}.`, 'note', 2500);
      return;
    }
    const i = opts.findIndex((o) => matchOption([o], selTake));
    selTake = opts[(i + 1) % opts.length];
    ctx.cue({ sound: 'pickup', haptic: 'tick' });
    render();
  });

  $('options').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-opt]');
    if (!b || !selCard) return;
    selTake = optionsFor(selCard)[Number(b.dataset.opt)] || selTake;
    ctx.cue({ haptic: 'tick' });
    render();
  });

  $('actions').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-do]');
    if (!b || !S || !myTurn() || !selCard) return;
    send({ type: 'play', card: selCard, take: selTake.slice() });
  });

  $('hint').addEventListener('click', () => {
    if (!S || !legal().myTurn) return;
    if (S.seq !== hintSeq) { hintSeq = S.seq; hintIndex = -1; }
    const moves = rankMoves(S.hand, S.table, { finalPlay: legal().finalPlay });
    if (!moves.length) return;
    hintIndex = (hintIndex + 1) % moves.length;
    const m = moves[hintIndex];
    selCard = m.card;
    selTake = m.take.slice();
    ctx.cue({ haptic: 'tick' });
    if (moves.length > 1) say(`Idea ${hintIndex + 1} of ${moves.length} · tap Hint again for another`, 'note', 2500);
    render();
  });

  $('clear').addEventListener('click', () => { selCard = null; selTake = []; render(); });

  const onResize = () => render();
  window.addEventListener('resize', onResize);

  return {
    update(v, m = {}) {
      const prev = S;
      S = v;
      meta = m;
      if (!m.sending) sentAt = 0;
      if (prev?.seq !== S.seq) hintIndex = -1;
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
      root.classList.remove('sc', 'sc-phone');
    },
  };
}
