// Scala 40 on a phone. You plan your whole turn here (lay melds, add to the
// table, swap jokers, borrow table cards under house rules) with the same rule
// functions the host uses, so mistakes show up right away; nothing is sent
// until you discard, and the host still checks the whole turn.
// Adapted from the Scala 40 repo's play/main.js.
//
// The shell gives us a root element and a context:
//   ctx.send(action) -> Promise<boolean>   ctx.cue({sound, haptic})
//   ctx.store                              ctx.isOnline(pid)

import { cardLabel, sortBySuit, sortByRank } from './cards.js';
import { analyzeMeld, simulateTurn, checkEndOfTurn, tryAdd, canSwap, meldName, jokerStandsFor, rulesFor, OPEN_POINTS } from './melds.js';
import { cardHtml, meldHtml, escapeHtml, BOT_ICON } from './card-view.js';
import { isMyTurn } from './cues.js';
import { catImg, moodCat } from '../../core/ui/cats.js';
import { setHtml, fmtClock } from '../../core/ui/html.js';

const SORT_KEY = 'scala40:sort';

export function createPhoneView(root, ctx) {
  root.classList.add('s4', 's4-phone');
  root.innerHTML = `
    <div class="s4-play">
      <header class="s4-top">
        <div class="turn"><b data-r="turn"></b><span data-r="sub" class="muted"></span></div>
        <span data-r="timer" class="s4-timer" hidden></span>
      </header>
      <div data-r="steps" class="steps" aria-live="polite"></div>
      <div data-r="others" class="others"></div>
      <div data-r="piles" class="piles"></div>
      <main class="table-area"><div data-r="melds" class="melds"></div></main>
      <div data-r="info" class="info" aria-live="polite"></div>
      <section class="hand-area">
        <div class="hand-tools">
          <button data-r="sort" class="chip" type="button">Sort by rank</button>
          <button data-r="clear" class="chip" type="button" hidden>Clear</button>
          <span data-r="handCount" class="muted hand-count"></span>
        </div>
        <div data-r="hand" class="hand"></div>
      </section>
      <footer data-r="actions" class="actions"></footer>
    </div>
    <div class="s4-over" data-scroll hidden>
      <div class="over-card">
        <div data-r="overIcon" class="over-icon"></div>
        <h2 data-r="overTitle"></h2>
        <p data-r="overText" class="muted"></p>
        <ul data-r="overList" class="over-list"></ul>
      </div>
    </div>`;
  const $ = (r) => root.querySelector(`[data-r="${r}"]`);
  const play = root.querySelector('.s4-play');
  const over = root.querySelector('.s4-over');

  let S = null;
  let meta = {};
  let sortMode = ctx.store?.get(SORT_KEY) || 'suit';
  let sel = []; // selected cards, in the order you tapped them
  let ops = []; // this turn's plan, not sent until you discard
  let opsKey = ''; // which turn the plan belongs to
  let choice = null; // a meld where your card could be added OR swapped for the joker
  let message = null; // {text, tone}
  let messageTimer = null;
  let sentAt = 0; // a move is on its way to the host
  let lastDrewShown = null; // so the drawn card only bounces once

  // ---------------------------------------------------------------- helpers

  const me = () => S?.players.find((p) => p.id === S.you);
  const nameOf = (pid) => (pid === S?.you ? 'You' : S?.players.find((p) => p.id === pid)?.name ?? 'Someone');
  const turnKey = () => (S?.turn ? `${S.matchNumber}:${S.round}:${S.turn.n}` : '');
  const myDraw = () => isMyTurn(S) && !S.turn.drawn;
  const myPlay = () => isMyTurn(S) && S.turn.drawn;
  const opened = () => !!me()?.opened;
  const took = () => (myPlay() && S.turn.from === 'discard' ? S.turn.card : null);
  const busy = () => sentAt && Date.now() - sentAt < 3000;

  const rules = () => rulesFor(S?.settings?.rules);
  const minRun = () => rules().minRun;
  /** House rules: you may take cards off the table this turn. */
  const canSteal = () => myPlay() && opened() && rules().steal;
  /** May you take the top discard right now? */
  const canTakeDiscard = () => myDraw() && !!S.discardTop && (opened() || rules().discardBeforeOpen);

  function tctx() {
    return { pid: S.you, hand: S.hand || [], melds: S.melds || [], opened: opened(), nextMeldId: S.nextMeldId, took: took(), rules: rules() };
  }

  /** The table as it would look with your planned moves (or as it is). */
  function preview() {
    if (!S || S.phase !== 'playing') return null;
    if (!myPlay()) return { ok: true, hand: S.hand || [], loose: [], melds: S.melds || [], openPoints: 0, swapped: [], touched: new Set(), newMelds: [] };
    return simulateTurn(tctx(), ops);
  }

  /** Keep the plan only while it's still the same turn and still makes sense. */
  function syncPlan() {
    if (!myPlay() || opsKey !== turnKey()) { ops = []; choice = null; }
    opsKey = turnKey();
    if (ops.length && !simulateTurn(tctx(), ops).ok) { ops = []; choice = null; }
    const pv = preview();
    const hand = [...(pv?.hand || S.hand || []), ...(pv?.loose || [])];
    sel = sel.filter((c) => hand.includes(c));
  }

  async function send(action) {
    if (busy()) return;
    sentAt = Date.now();
    choice = null;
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

  function say(text, tone = 'note', ms = 4000) {
    message = { text, tone };
    clearTimeout(messageTimer);
    messageTimer = setTimeout(() => { message = null; renderInfo(); }, ms);
    renderInfo();
  }

  function noticeFromEvent(prev, v) {
    const e = v.lastEvent;
    if (!prev || !e || e.seq === prev.lastEvent?.seq || v.phase !== 'playing') return;
    if (e.type === 'draw' && e.pid === v.you && v.drew) say(`You drew ${cardLabel(v.drew)}. It's marked NEW in your hand.`);
    else if (e.type === 'deal') say(e.pid === v.you ? 'New hand: you go first.' : `New hand: ${nameOf(e.pid)} goes first.`);
    else if (e.type === 'turn' && e.pid !== v.you && e.opened) say(`${nameOf(e.pid)} opened with ${e.openPoints}.`);
    else if (e.type === 'turn' && e.pid === v.you && e.timedOut) say('Time ran out: a card was drawn and discarded for you.', 'err', 6000);
    else if (e.type === 'turn' && e.pid === v.you && e.opened) say(`You opened with ${e.openPoints}! From your next turn you can add to any meld.`, 'note', 6000);
  }

  /** Why `card` can't be discarded right now (null = it can). */
  function discardError(card) {
    if (!myPlay()) return 'It’s not your turn.';
    const c = tctx();
    return checkEndOfTurn(c, simulateTurn(c, ops), card);
  }

  /** Can you end your turn at all with what you've planned? If not, why not. */
  function endTurnState(pv) {
    if (!myPlay() || !pv?.ok) return { ok: false, why: '' };
    const tk = took();
    const errs = pv.hand.map((card) => discardError(card));
    if (errs.some((e) => !e)) return { ok: true, why: '' };
    // Prefer a reason about the turn itself over "you can't throw back the card you took".
    const i = pv.hand.findIndex((card) => card !== tk);
    return { ok: false, why: errs[i >= 0 ? i : 0] || '' };
  }

  function stage(op) {
    ops.push(op);
    const r = simulateTurn(tctx(), ops);
    if (!r.ok) {
      ops.pop();
      say(r.error, 'err');
      ctx.cue({ sound: 'commitError', haptic: 'double' });
      return render();
    }
    sel = [];
    choice = null;
    message = null;
    ctx.cue({ sound: 'snap', haptic: 'tick' });
    if (op.op === 'swap') say('Joker’s yours. Use it in a meld this turn.');
    if (op.op === 'take') say(`Took ${cardLabel(op.card)}. Use it in a new meld with your own cards.`);
    render();
  }

  // ---------------------------------------------------------------- render

  function render() {
    if (!S) return;
    const done = S.phase === 'roundOver' || S.phase === 'over';
    play.hidden = done;
    over.hidden = !done;
    if (done) return renderOver();
    renderGame();
  }

  function renderOver() {
    const r = S.roundResult;
    const isOver = S.phase === 'over';
    const mine = r?.rows.find((x) => x.pid === S.you);
    if (isOver) {
      const won = S.champion === S.you;
      setHtml($('overIcon'), moodCat(ctx.catOf?.(S.you), won ? 'delighted' : 'disappointed', 'scala40'));
      $('overTitle').textContent = won ? 'You win the match!' : S.champion ? `${nameOf(S.champion)} wins the match` : 'Match over';
    } else {
      setHtml($('overIcon'), moodCat(ctx.catOf?.(S.you), r?.winner === S.you ? 'delighted' : r?.winner ? 'disappointed' : 'shocked', 'scala40'));
      $('overTitle').textContent = r?.winner === S.you ? 'You went out!' : r?.winner ? `${nameOf(r.winner)} went out` : 'The deck ran out';
    }
    const knocked = r?.knocked?.includes(S.you);
    $('overText').textContent = mine
      ? mine.pid === r.winner ? 'No points for you this hand.'
        : `${mine.why === 'never opened' ? 'You never opened: ' : ''}+${mine.pen} points this hand.${knocked ? ` You reached ${S.settings.target}, so you're out.` : ''}`
      : me()?.out ? "You're out of this match. Watching the rest." : '';
    const target = S.settings.target ? ` / ${S.settings.target}` : '';
    setHtml($('overList'), (r?.rows || []).slice().sort((a, b) => a.total - b.total).map((row) => {
      const cls = [row.pid === S.you ? 'me' : '', r.knocked.includes(row.pid) ? 'knocked' : '', row.pid === S.champion ? 'champ' : ''].join(' ');
      const left = row.hand?.length && row.why !== 'never opened' ? `<span class="left-cards">${row.hand.map((c) => cardHtml(c, { cls: 'mini' })).join('')}</span>` : '';
      return `<li class="${cls}"><span class="who"><span>${escapeHtml(nameOf(row.pid))}</span><small>${escapeHtml(row.why)}${r.knocked.includes(row.pid) ? ' · out' : ''}</small></span>${left}<span class="right">${row.pen ? `+${row.pen}` : '—'} · <b>${row.total}</b>${target}</span></li>`;
    }).join(''));
  }

  function renderGame() {
    const pv = preview();
    play.classList.toggle('must-act', myDraw());
    play.classList.toggle('my-play', myPlay());

    // One line about what YOU should do right now.
    let title = '';
    let sub = '';
    if (me()?.out) { title = "You're out of this match"; sub = 'Watching the rest'; }
    else if (myDraw()) { title = 'Your turn'; sub = 'Draw from the deck or take the discard'; }
    else if (myPlay()) {
      if (opened()) { title = 'Your turn'; sub = 'Meld or add to the table, then discard'; }
      else { title = `Open with ${OPEN_POINTS}`; sub = 'Lay melds worth 40, or just discard'; }
    } else if (S.turn) {
      title = `${nameOf(S.turn.pid)}’s turn`;
      sub = `Hand ${S.round} · ${S.turn.drawn ? 'playing…' : 'drawing…'}`;
    }
    $('turn').textContent = title;
    $('sub').textContent = sub;

    renderSteps(pv);
    renderOthers();
    renderPiles();
    renderMelds(pv);
    renderInfo(pv);
    renderHand(pv);
    renderActions(pv);
    renderTimer();
  }

  /** Draw → Meld → Discard, with where you are right now. */
  function renderSteps(pv) {
    const el = $('steps');
    if (!isMyTurn(S) || me()?.out) {
      el.className = 'steps idle';
      return setHtml(el, '');
    }
    const end = endTurnState(pv);
    const discardReady = myPlay() && sel.length === 1 && !discardError(sel[0]);
    const step = myDraw() ? 'draw' : discardReady ? 'discard' : 'meld';
    let meldSub = 'optional';
    if (myPlay() && !opened()) meldSub = pv.openPoints ? `${pv.openPoints} / ${OPEN_POINTS}` : `need ${OPEN_POINTS}`;
    else if (myPlay() && pv.loose?.length) meldSub = 'use taken card';
    else if (myPlay() && ops.length) meldSub = `${ops.length} move${ops.length === 1 ? '' : 's'}`;
    const discSub = myDraw() ? 'ends turn' : end.ok ? (discardReady ? 'tap Discard' : 'pick 1 card') : 'not yet';
    const pill = (n, label, s, state) => `<div class="step ${state}"><span class="num">${state.includes('done') ? '✓' : n}</span><span class="txt"><b>${label}</b><small>${escapeHtml(s)}</small></span></div>`;
    const order = ['draw', 'meld', 'discard'];
    const at = order.indexOf(step);
    const st = (k) => (order.indexOf(k) < at ? 'done' : k === step ? 'now' : '');
    el.className = 'steps';
    setHtml(el, pill(1, 'Draw', myDraw() ? 'deck or discard' : S.drew ? `${S.turn.from === 'discard' ? 'took' : 'got'} ${cardLabel(S.drew)}` : 'done', st('draw'))
      + '<span class="arrow">›</span>'
      + pill(2, 'Meld', meldSub, st('meld'))
      + '<span class="arrow">›</span>'
      + pill(3, 'Discard', discSub, `${st('discard')} ${myPlay() && !end.ok ? 'locked' : ''}`));
  }

  function renderOthers() {
    const n = S.order.length;
    const start = Math.max(0, S.order.indexOf(S.you));
    const html = [];
    for (let k = 0; k < n; k++) {
      const pid = S.order[(start + k) % n];
      const pl = S.players.find((x) => x.id === pid);
      if (!pl) continue;
      const mine = pid === S.you;
      const turn = S.turn?.pid === pid;
      const tag = pl.out ? '<span class="tag">out</span>' : pl.opened ? '<span class="tag done" title="Opened">✓</span>' : '';
      const off = !mine && !pl.bot && !ctx.isOnline(pid) ? ' offline' : '';
      const count = mine ? '' : ` <span class="n">${pl.count}</span>`;
      html.push(`<div class="opp ${turn ? 'acting' : ''} ${pl.out ? 'out' : ''} ${mine ? 'me' : ''}${off}">${catImg(ctx.catOf?.(pl.id), { cls: 'opp-cat', game: 'scala40', fallback: pl.bot ? BOT_ICON : '' })}${mine ? 'You' : escapeHtml(pl.name)}${count}${tag}<span class="pts">${pl.score}</span></div>`);
    }
    setHtml($('others'), html.join(''));
  }

  function renderPiles() {
    const top = S.discardTop;
    const canTake = canTakeDiscard() && !busy();
    const takeNote = myDraw() && top && !canTake ? 'After you open' : null;
    setHtml($('piles'), `<button class="pile-btn deck ${myDraw() ? 'live' : ''}" data-do="draw" ${myDraw() && !busy() ? '' : 'disabled'}><span class="mini-back"></span><span><b>Deck</b><small>${S.stockCount} cards</small></span></button>`
      + `<button class="pile-btn disc ${canTake ? 'live' : ''}" data-do="take" ${canTake ? '' : 'disabled'}>${top ? cardHtml(top) : '<span class="mini-empty"></span>'}<span><b>Discard</b><small>${canTake ? (opened() ? 'Tap to take' : 'Take only to open with it') : takeNote || `${S.discardCount} card${S.discardCount === 1 ? '' : 's'}`}</small></span></button>`);
  }

  /** Which melds the selected cards could go on (only once you're open). */
  function targetsFor(melds) {
    const out = new Map();
    if (!myPlay() || !opened() || !sel.length) return out;
    const loose = preview()?.loose || [];
    if (sel.some((c) => loose.includes(c))) return out; // table cards only go into new melds
    for (const m of melds) {
      const add = tryAdd(m, sel, minRun()).ok;
      const swap = sel.length === 1 && canSwap(m, sel[0]);
      if (add || swap) out.set(m.id, { add, swap });
    }
    return out;
  }

  function renderMelds(pv) {
    const el = $('melds');
    const melds = pv.melds;
    const targets = targetsFor(melds);
    const staged = new Set(pv.newMelds);
    const touched = pv.touched;
    const vw = Math.min(root.clientWidth || window.innerWidth, 560);
    // Bigger cards while the table is quiet, smaller as it fills up.
    const cards = melds.reduce((n, m) => n + m.cards.length, 0);
    const base = cards <= 12 ? vw / 8.5 : cards <= 24 ? vw / 10.5 : vw / 13;
    el.style.setProperty('--cardw', `${Math.round(Math.max(28, Math.min(52, base)))}px`);
    if (!melds.length) {
      return setHtml(el, `<div class="table-empty">No melds on the table yet.<br><small>Sets: 3–4 of a rank, all different suits. Runs: ${minRun()}+ in a row, one suit. Open with ${OPEN_POINTS} points.</small></div>`);
    }
    const owners = S.order.filter((pid) => melds.some((m) => m.owner === pid));
    setHtml(el, owners.map((pid) => {
      const list = melds.filter((m) => m.owner === pid).map((m) => {
        const t = targets.get(m.id);
        const cls = [staged.has(m.id) ? 'staged' : touched.has(m.id) ? 'changed' : '', t ? 'target' : '', sel.length && targets.size && !t ? 'dim' : '', choice?.meld === m.id ? 'chosen' : ''].join(' ');
        return meldHtml(m, { cls });
      }).join('');
      return `<div class="owner"><span class="owner-lbl">${escapeHtml(nameOf(pid))}</span><div class="owner-melds">${list}</div></div>`;
    }).join(''));
  }

  function renderInfo(pv = preview()) {
    const el = $('info');
    if (!S || S.phase !== 'playing') return setHtml(el, '');
    if (message) return setHtml(el, `<span class="${message.tone === 'err' ? 'err' : 'note'}">${escapeHtml(message.text)}</span>`);
    const bits = [];
    if (myPlay() && !opened()) {
      const pts = pv?.openPoints || 0;
      const pct = Math.min(100, Math.round((pts / OPEN_POINTS) * 100));
      bits.push(`<div class="meter ${pts >= OPEN_POINTS ? 'full' : ''}"><i style="width:${pct}%"></i><span>Opening: <b>${pts}</b> / ${OPEN_POINTS}${pts >= OPEN_POINTS ? ' ✓' : ''}</span></div>`);
    }
    if (sel.length >= 2) {
      const r = analyzeMeld(sel, { minRun: minRun() });
      if (r.ok) bits.push(`<span class="good">✓ ${escapeHtml(meldName(r.meld))} · ${r.meld.points} pts${r.meld.jokerRep ? ` · joker = ${escapeHtml(jokerStandsFor(r.meld))}` : ''}</span>`);
      else if (sel.length >= 3) bits.push(`<span class="warn">${escapeHtml(r.error)}</span>`);
      else bits.push('<span class="note">Pick at least 3 cards for a meld</span>');
    } else if (myPlay() && sel.length === 1) {
      const err = discardError(sel[0]);
      const fits = opened() && targetsFor(pv.melds).size;
      if (err) bits.push(`<span class="warn">Can’t discard yet: ${escapeHtml(err)}</span>`);
      else if (fits) bits.push('<span class="note">Tap a glowing meld to add it, or discard it</span>');
    } else if (myPlay() && !sel.length && pv.loose?.length) {
      bits.push(`<span class="warn">Pick the card${pv.loose.length > 1 ? 's' : ''} from the table plus your own to make a new meld</span>`);
    } else if (myPlay() && !sel.length && canSteal() && !ops.length) {
      bits.push(`<span class="note">Tip: tap a card on the table to take it (sets keep 3, runs keep ${minRun()})</span>`);
    } else if (myPlay() && !sel.length) {
      const end = endTurnState(pv);
      if (!end.ok && end.why && (ops.length || took())) bits.push(`<span class="warn">${escapeHtml(end.why)}</span>`);
    }
    setHtml(el, bits.join(''));
  }

  function renderHand(pv) {
    const hand = pv.hand;
    const sorted = sortMode === 'rank' ? sortByRank(hand) : sortBySuit(hand);
    const vw = Math.min(root.clientWidth || window.innerWidth, 560);
    const cw = Math.max(46, Math.min(72, Math.floor((vw - 28) / 5.6)));
    const handEl = $('hand');
    handEl.style.setProperty('--cardw', `${cw}px`);
    // Squeeze cards together as the hand grows so more fit per row.
    // Room left for cards: the tray's side padding, the hand's left padding (one overlap) and a little slack.
    const perRow = (n) => Math.floor((vw - 32 - cw * (1 + n)) / (cw * (1 - n))) + 1;
    let overlap = 0.12;
    while (overlap < 0.55 && perRow(overlap) < Math.min(sorted.length, 8)) overlap += 0.04;
    handEl.style.setProperty('--overlap', overlap.toFixed(2));
    $('sort').textContent = sortMode === 'rank' ? 'Sort by suit' : 'Sort by rank';
    $('clear').hidden = sel.length < 2;
    $('handCount').textContent = `${hand.length} card${hand.length === 1 ? '' : 's'}`;
    if (!hand.length && !pv.loose?.length) return setHtml(handEl, `<div class="hand-empty">${me()?.out ? 'You’re out of this match.' : 'No cards.'}</div>`);
    const tk = took();
    const swapped = new Set(pv.swapped || []);
    const drew = myPlay() ? S.drew : null;
    const loose = pv.loose || [];
    const looseHtml = loose.length
      ? `<div class="loose-row"><span class="loose-lbl">From the table · use in a new meld</span>${loose.map((c) => cardHtml(c, { cls: `loose ${sel.includes(c) ? 'sel' : ''}`, tag: 'table' })).join('')}</div>`
      : '';
    setHtml(handEl, looseHtml + sorted.map((c) => cardHtml(c, {
      cls: [sel.includes(c) ? 'sel' : '', c === drew ? `just-drew ${drew !== lastDrewShown ? 'pop' : ''}` : ''].join(' '),
      tag: c === tk ? 'taken' : c === drew ? 'new' : swapped.has(c) ? 'use it' : '',
    })).join(''));
    lastDrewShown = drew;
  }

  function renderActions(pv) {
    const btns = [];
    if (busy()) btns.push('<div class="waiting">Sending…</div>');
    else if (myDraw()) {
      btns.push('<button class="btn primary" data-do="draw">Draw from deck</button>');
      if (canTakeDiscard()) btns.push(`<button class="btn take" data-do="take">Take ${cardLabel(S.discardTop)}</button>`);
    } else if (myPlay()) {
      if (choice) {
        btns.push(`<button class="btn primary" data-do="choiceAdd">Add ${cardLabel(sel[0])}</button>`);
        btns.push('<button class="btn transfer" data-do="choiceSwap">Swap for joker</button>');
        btns.push('<button class="btn ghost" data-do="choiceCancel">✕</button>');
      } else {
        const r = sel.length >= 3 ? analyzeMeld(sel, { minRun: minRun() }) : null;
        const end = endTurnState(pv);
        if (r?.ok) btns.push(`<button class="btn primary" data-do="meld">Lay down · ${r.meld.points}</button>`);
        if (sel.length === 1 && !discardError(sel[0])) btns.push(`<button class="btn done" data-do="discard">Discard ${cardLabel(sel[0])}<small>ends turn</small></button>`);
        if (ops.length) btns.push('<button class="btn ghost undo" data-do="undo">↶ Undo</button>');
        else if (took()) btns.push(`<button class="btn ghost undo" data-do="putBack">Put ${cardLabel(took())} back</button>`);
        const hasMain = btns.some((b) => b.includes('data-do="meld"') || b.includes('data-do="discard"'));
        if (!hasMain) {
          let hint;
          if (sel.length === 1) hint = 'This card can’t be discarded yet';
          else if (sel.length === 2) hint = 'Pick one more card for a meld';
          else if (sel.length) hint = 'Not a meld yet';
          else if (!end.ok) hint = !opened() && pv.openPoints ? `Reach ${OPEN_POINTS} to open, or Undo` : took() && !opened() ? `Open with ${cardLabel(took())}, or put it back` : 'Finish your melds first';
          else hint = 'Tap cards to meld, or 1 card to discard';
          btns.unshift(`<div class="waiting">${escapeHtml(hint)}</div>`);
        }
      }
    } else if (me()?.out) {
      btns.push('<div class="waiting">Enjoy the show</div>');
    } else {
      btns.push(`<div class="waiting">Waiting for ${escapeHtml(nameOf(S.turn?.pid))}…</div>`);
    }
    setHtml($('actions'), btns.join(''));
  }

  function renderTimer() {
    const el = $('timer');
    const c = meta.clock;
    if (!S || S.phase !== 'playing' || !c) return (el.hidden = true);
    const left = Math.max(0, c.left - (Date.now() - c.at));
    el.hidden = false;
    el.textContent = fmtClock(left);
    el.title = c.total >= 120000 && !S.settings.timer ? 'Waiting on a disconnected player' : '';
    el.classList.toggle('low', left <= 10000 && isMyTurn(S));
  }
  const timerInterval = setInterval(renderTimer, 250);

  // ---------------------------------------------------------------- input

  $('hand').addEventListener('click', (e) => {
    const el = e.target.closest('.card[data-card]');
    if (!el || !S || S.phase !== 'playing' || me()?.out) return;
    const c = el.dataset.card;
    choice = null;
    if (sel.includes(c)) sel = sel.filter((x) => x !== c);
    else { sel.push(c); ctx.cue({ sound: 'pickup', haptic: 'tick' }); }
    message = null;
    render();
  });

  $('melds').addEventListener('click', (e) => {
    const el = e.target.closest('.meld[data-meld]');
    if (!el || !myPlay() || busy()) return;
    if (!sel.length) {
      const cardEl = e.target.closest('.card[data-card]');
      if (canSteal() && cardEl) return stage({ op: 'take', meld: el.dataset.meld, card: cardEl.dataset.card });
      if (rules().steal && !opened()) return say('From the turn after you open, you can tap a card on the table to take it.');
      return say('Pick cards from your hand first, then tap a meld to add them.');
    }
    if (!opened()) return say('You can add to melds on the table from your next turn, once you’ve opened.', 'err');
    const id = el.dataset.meld;
    const m = preview().melds.find((x) => x.id === id);
    if (!m) return;
    const add = tryAdd(m, sel, minRun());
    const swap = sel.length === 1 && canSwap(m, sel[0]);
    if (add.ok && swap) { choice = { meld: id }; return render(); }
    if (swap) return stage({ op: 'swap', meld: id, card: sel[0] });
    if (add.ok) return stage({ op: 'add', meld: id, cards: sel.slice() });
    say(add.error, 'err');
    ctx.cue({ sound: 'commitError', haptic: 'double' });
  });

  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-do]');
    if (!b || !S || busy() || b.disabled) return;
    switch (b.dataset.do) {
      case 'draw': if (myDraw()) send({ type: 'draw', from: 'stock' }); return;
      case 'take': if (canTakeDiscard()) send({ type: 'draw', from: 'discard' }); return;
      case 'putBack': sel = []; send({ type: 'putBack' }); return;
      case 'meld': stage({ op: 'meld', cards: sel.slice() }); return;
      case 'undo':
        ops.pop();
        choice = null;
        sel = [];
        message = null;
        ctx.cue({ haptic: 'tick' });
        render();
        return;
      case 'choiceAdd': stage({ op: 'add', meld: choice.meld, cards: sel.slice() }); return;
      case 'choiceSwap': stage({ op: 'swap', meld: choice.meld, card: sel[0] }); return;
      case 'choiceCancel': choice = null; render(); return;
      case 'discard': {
        const c = tctx();
        const err = checkEndOfTurn(c, simulateTurn(c, ops), sel[0]);
        if (err) {
          say(err, 'err', 6000);
          ctx.cue({ sound: 'commitError', haptic: 'double' });
          return;
        }
        const action = { type: 'turn', ops: ops.slice(), discard: sel[0] };
        sel = [];
        send(action);
      }
    }
  });

  $('sort').addEventListener('click', () => {
    sortMode = sortMode === 'rank' ? 'suit' : 'rank';
    ctx.store?.set(SORT_KEY, sortMode);
    render();
  });
  $('clear').addEventListener('click', () => { sel = []; choice = null; render(); });

  const onResize = () => render();
  window.addEventListener('resize', onResize);

  return {
    update(v, m = {}) {
      const prev = S;
      S = v;
      meta = m;
      if (!m.sending) sentAt = 0;
      syncPlan();
      render();
      noticeFromEvent(prev, S);
    },
    error(msg) {
      sentAt = 0;
      say(msg, 'err', 6000);
      ctx.cue({ sound: 'commitError', haptic: 'double' });
      render();
    },
    destroy() {
      clearInterval(timerInterval);
      clearTimeout(messageTimer);
      window.removeEventListener('resize', onResize);
      root.innerHTML = '';
      root.classList.remove('s4', 's4-phone');
    },
  };
}
