// Whiskers on a phone: your cards along the bottom (the ones you can play lift
// with a green edge), the pile and the discard in the middle so a TV is
// optional, and everyone's card counts and scores along the top.
//
// Tap a card to play it; a calico asks for a colour first. Tap the pile (or
// Draw) to draw; a drawn card that fits can be played or kept. With two cards
// left, arm Meow! before you play. Someone forgot? Catch them.
//
// The shell gives a root element and a context:
//   ctx.send(action) -> Promise<boolean>   ctx.cue({sound, haptic})
//   ctx.isOnline(pid)   ctx.catOf(pid)

import { cardHtml, cardFace, backHtml, colorChip, emblemSvg, escapeHtml, BOT_ICON, HUE } from './card-view.js';
import { sortHand, label, isWild, COLORS, COLOR_NAME } from './cards.js';
import { mustAct } from './cues.js';
import { catImg, moodCat } from '../../core/ui/cats.js';
import { setHtml, fmtClock, plural } from '../../core/ui/html.js';

export function createPhoneView(root, ctx) {
  root.classList.add('wk', 'wk-phone');
  root.innerHTML = `
    <div class="wk-play">
      <header class="wk-top">
        <div class="turn"><b data-r="turn"></b><span data-r="sub" class="muted"></span></div>
        <span data-r="timer" class="wk-timer" hidden></span>
      </header>
      <div data-r="others" class="others"></div>
      <main data-r="table" class="table-area"></main>
      <div data-r="info" class="info" aria-live="polite"></div>
      <section class="hand-area">
        <div class="hand-tools"><span data-r="handLbl" class="hand-lbl">Your cards</span><span data-r="calls" class="calls"></span></div>
        <div data-r="hand" class="hand"></div>
      </section>
      <footer data-r="actions" class="actions"></footer>
    </div>
    <div class="wk-over" data-scroll hidden>
      <div class="over-card">
        <div data-r="overIcon" class="over-icon"></div>
        <h2 data-r="overTitle"></h2>
        <p data-r="overText" class="muted"></p>
        <div data-r="overHand" class="over-hand"></div>
        <ul data-r="overList" class="over-list"></ul>
      </div>
    </div>`;
  const $ = (r) => root.querySelector(`[data-r="${r}"]`);
  const play = root.querySelector('.wk-play');
  const over = root.querySelector('.wk-over');

  let S = null;
  let meta = {};
  let sel = null; // a calico waiting for its colour
  let armed = false; // Meow! is on for the next play
  let message = null;
  let messageTimer = null;
  let sentAt = 0;

  // ---------------------------------------------------------------- helpers

  const nameOf = (pid) => (pid === S?.you ? 'You' : S?.players.find((p) => p.id === pid)?.name ?? 'Someone');
  const legal = () => S?.legal || { myTurn: false, plays: [], canDraw: false, take: 0, canKeep: false, meowSoon: false, canMeow: false, canCatch: null };
  const busy = () => sentAt && Date.now() - sentAt < 3000;
  const canPlay = (c) => legal().plays.includes(c);

  async function send(action) {
    if (busy()) return;
    sentAt = Date.now();
    sel = null;
    if (action.type === 'play') armed = false;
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
    const me = v.you;
    if (e.type === 'start') say(`Round ${e.round}: ${e.pid === me ? 'you start' : `${nameOf(e.pid)} starts`} on the ${label(e.card)}.`);
    else if (e.timedOut && e.pid === me) say('Time ran out, so you drew and your turn ended.', 'err');
    else if (e.type === 'caught' && e.pid === me) say(`${nameOf(e.by)} caught you without a meow: +2 cards.`, 'err');
    else if (e.type === 'caught') say(`${nameOf(e.by)} caught ${nameOf(e.pid)} without a meow!`, 'ok', 2500);
    else if (e.type === 'draw' && e.pid === me && v.drewNow) say(`You drew the ${label(v.drewNow)}. It fits: play it or keep it.`, 'ok');
    else if (e.type === 'draw' && e.pid === me) say('You drew a card. It doesn’t fit.', 'note', 2500);
    else if (e.type === 'take' && e.pid === me) say(`You took ${plural(e.n, 'card')}.`, 'err', 2500);
    else if (e.type === 'play' && e.drew?.pid === me) say(`${nameOf(e.pid)} played a ${label(e.card)}: you draw ${e.drew.n} and miss your turn.`, 'err');
    else if (e.type === 'play' && e.skipped === me) say(`${nameOf(e.pid)} played a ${label(e.card)}: you miss your turn.`, 'err');
    else if (e.type === 'play' && e.pid !== me) {
      const col = isWild(e.card) ? ` and picked ${COLOR_NAME[e.color]}` : '';
      say(`${nameOf(e.pid)} played the ${label(e.card)}${col}${e.left === 1 ? (e.meow ? ' · Meow!' : ' · one card left!') : ''}`, e.left === 1 ? 'err' : 'note', 3000);
    } else if (e.type === 'meow' && e.pid !== me) say(`${nameOf(e.pid)}: Meow!`, 'note', 2000);
  }

  // ---------------------------------------------------------------- render

  function render() {
    if (!S) return;
    const done = S.phase === 'scored' || S.phase === 'over';
    play.hidden = done;
    over.hidden = !done;
    if (done) return renderOver();
    renderGame();
  }

  function renderOver() {
    const me = S.you;
    const R = S.roundResult;
    const isOver = S.phase === 'over';
    const won = R?.winner === me;
    const mine = R?.rows.find((r) => r.pid === me);
    if (isOver) {
      setHtml($('overIcon'), moodCat(ctx.catOf?.(me), S.champion === me ? 'delighted' : 'disappointed', 'whiskers'));
      $('overTitle').textContent = S.champion === me ? 'You win the match!' : `${nameOf(S.champion)} wins the match!`;
      $('overText').textContent = `${S.champion === me ? 'You' : nameOf(S.champion)} reached ${S.settings.target} after ${plural(S.roundNumber, 'round')}.`;
    } else {
      setHtml($('overIcon'), won ? moodCat(ctx.catOf?.(me), 'delighted', 'whiskers') : cardFace(S.top, 'big'));
      $('overTitle').textContent = won ? 'You went out!' : `${nameOf(R?.winner)} went out`;
      $('overText').textContent = won ? `+${R.points} points for you.` : `${nameOf(R?.winner)} scores ${R?.points} from everyone’s cards${mine?.value ? `, ${mine.value} of them yours` : ''}.`;
    }
    setHtml($('overHand'), mine?.hand.length ? `<span class="muted">Left in your hand:</span> ${sortHand(mine.hand).map((c) => cardFace(c, 'mini')).join('')}` : '');
    const T = S.settings.target;
    const rows = S.players.slice().sort((a, b) => b.score - a.score).map((p) => {
      const pct = Math.min(100, (p.score / T) * 100);
      return `<li class="${p.id === me ? 'me' : ''} ${S.champion === p.id ? 'champ' : ''}"><span class="nm">${escapeHtml(nameOf(p.id))}</span><span class="bar"><i style="width:${pct.toFixed(1)}%"></i></span><b>${p.score}</b>${p.wins ? `<small>🏆×${p.wins}</small>` : ''}</li>`;
    });
    setHtml($('overList'), rows.join(''));
  }

  function renderGame() {
    const Lg = legal();
    play.classList.toggle('must-act', !!Lg.myTurn);
    if (sel && (!S.hand?.includes(sel) || !canPlay(sel))) sel = null;
    if (!Lg.meowSoon) armed = false;
    $('turn').textContent = Lg.myTurn ? (Lg.take ? `Stack or draw ${Lg.take}` : 'Your turn') : `${nameOf(S.turn)}'s turn`;
    $('sub').textContent = Lg.myTurn
      ? (Lg.canKeep ? 'Play the card you drew, or keep it' : Lg.take ? 'Play a swipe or calico +4 to pass it on' : Lg.plays.length ? (isWild(S.top) ? `Match ${COLOR_NAME[S.color]}` : `Match ${COLOR_NAME[S.color]} or the ${label(S.top).split(' ').slice(1).join(' ')}`) : 'Nothing fits: draw a card')
      : `Round ${S.roundNumber} · play to ${S.settings.target}`;
    renderOthers();
    renderTable();
    renderHand();
    renderInfo();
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
      const me = pid === S.you;
      const off = !me && !pl.bot && !ctx.isOnline(pid) ? ' offline' : '';
      const cat = catImg(ctx.catOf?.(pid), { cls: 'opp-cat', game: 'whiskers', fallback: pl.bot ? BOT_ICON : '' });
      const warn = pl.count === 1 ? ' last' : '';
      html.push(`<div class="opp ${S.turn === pid ? 'acting' : ''} ${me ? 'me' : ''}${off}${warn}">${cat}${me ? 'You' : escapeHtml(pl.name)} <span class="n" title="Cards in hand">${pl.count}</span><b class="pts">${pl.score}</b></div>`);
    }
    setHtml($('others'), html.join(''));
  }

  function renderTable() {
    const Lg = legal();
    const drawable = Lg.myTurn && Lg.canDraw && !busy();
    const dir = S.dir === 1 ? '↻' : '↺';
    setHtml($('table'), `
      <div class="pile-col">
        <button type="button" class="pile ${drawable ? 'can' : ''}" data-do="draw" ${drawable ? '' : 'disabled'} aria-label="Draw a card">${backHtml()}${backHtml('under')}</button>
        <span class="pile-n">${S.pile} left</span>
      </div>
      <div class="discard-col">
        <div class="discard" style="--hue:${HUE[S.color]}">${S.recent.slice(-3).map((c, i, a) => cardFace(c, i === a.length - 1 ? `top r${i}` : `r${i}`)).join('')}</div>
        <div class="now">${colorChip(S.color, 'big')}<span class="dir" title="Direction of play">${dir}</span>${S.stack ? `<span class="stack">+${S.stack} waiting</span>` : ''}</div>
      </div>`);
  }

  function renderInfo() {
    const el = $('info');
    if (!S || S.phase !== 'playing') return setHtml(el, '');
    if (message) return setHtml(el, `<span class="${message.tone}">${escapeHtml(message.text)}</span>`);
    const Lg = legal();
    if (sel) return setHtml(el, '<span class="ok">Pick the colour that comes next.</span>');
    if (Lg.canCatch) return setHtml(el, `<span class="ok">${escapeHtml(nameOf(Lg.canCatch))} forgot to meow! Catch them before the next move.</span>`);
    if (Lg.canMeow) return setHtml(el, '<span class="err">One card left and you didn’t meow! Tap Meow! before someone catches you.</span>');
    if (Lg.meowSoon && !armed) return setHtml(el, '<span class="note">Two cards left: tap Meow! before you play.</span>');
    if (Lg.myTurn && Lg.plays.length && !Lg.canKeep) return setHtml(el, '<span class="note">Tap a lifted card to play it.</span>');
    setHtml(el, '');
  }

  function renderHand() {
    const Lg = legal();
    const hand = sortHand(S.hand || []);
    const vw = Math.min(root.clientWidth || window.innerWidth, 620);
    const perRow = Math.min(Math.max(hand.length, 5), 8);
    // Cards overlap by a quarter of their width.
    const cw = Math.max(40, Math.min(78, Math.floor((vw - 28) / (perRow * 0.76 + 0.24))));
    $('hand').style.setProperty('--cw', `${cw}px`);
    $('handLbl').textContent = `Your cards · ${hand.length}`;
    setHtml($('hand'), hand.length
      ? hand.map((c) => cardHtml(c, [Lg.myTurn && canPlay(c) ? 'can' : '', c === sel ? 'sel' : '', c === S.drewNow ? 'new' : ''].join(' '))).join('')
      : '<div class="hand-empty">No cards left.</div>');
    const calls = [];
    if (Lg.canCatch) calls.push(`<button class="btn call catch" data-do="catch">Catch ${escapeHtml(nameOf(Lg.canCatch))}!</button>`);
    if (Lg.canMeow) calls.push('<button class="btn call meow late" data-do="meow">Meow!</button>');
    else if (Lg.meowSoon) calls.push(`<button class="btn call meow ${armed ? 'armed' : ''}" data-do="arm" aria-pressed="${armed}">${armed ? 'Meow! ✓' : 'Meow!'}</button>`);
    setHtml($('calls'), calls.join(''));
  }

  function renderActions() {
    const Lg = legal();
    let html = '';
    if (Lg.myTurn && sel) {
      html = COLORS.map((c) => `<button class="btn colour" data-color="${c}" style="--hue:${HUE[c]}">${emblemSvg(c)}<span>${COLOR_NAME[c]}</span></button>`).join('');
    } else if (Lg.myTurn && Lg.canKeep) {
      html = '<button class="btn" data-do="keep">Keep it</button>';
    } else if (Lg.myTurn && Lg.take) {
      html = `<button class="btn primary take" data-do="draw">Draw ${Lg.take}</button>`;
    } else if (Lg.myTurn && Lg.canDraw) {
      html = `<button class="btn ${Lg.plays.length ? '' : 'primary'}" data-do="draw">Draw a card</button>`;
    } else {
      const who = escapeHtml(nameOf(S.turn));
      html = `<div class="waiting">${busy() ? 'Sending…' : S.deciding === S.turn ? `${who} drew a card that fits…` : `Waiting for ${who}…`}</div>`;
    }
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

  function tapCard(card) {
    const Lg = legal();
    if (!Lg.myTurn) return say("It's not your turn yet.", 'note', 1800);
    if (busy()) return;
    if (!canPlay(card)) {
      ctx.cue({ sound: 'commitError', haptic: 'double' });
      if (Lg.canKeep) return say('Play the card you drew, or keep it.', 'err', 2200);
      if (Lg.take) return say(`Only a swipe or a calico +4 stacks. Or draw ${Lg.take}.`, 'err', 2400);
      return say(`The ${label(card)} doesn't match ${COLOR_NAME[S.color]} or the ${label(S.top)}.`, 'err', 2400);
    }
    if (isWild(card)) {
      sel = sel === card ? null : card;
      ctx.cue({ sound: 'pickup', haptic: 'tick' });
      return render();
    }
    send({ type: 'play', card, ...(armed ? { meow: true } : {}) });
  }

  $('hand').addEventListener('click', (e) => {
    const el = e.target.closest('[data-card]');
    if (el && S?.phase === 'playing') tapCard(el.dataset.card);
  });

  root.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-do], button[data-color]');
    if (!b || !S || S.phase !== 'playing' || b.disabled) return;
    const Lg = legal();
    if (b.dataset.color && sel) return send({ type: 'play', card: sel, color: b.dataset.color, ...(armed ? { meow: true } : {}) });
    const d = b.dataset.do;
    if (d === 'arm') { armed = !armed; ctx.cue({ sound: 'pickup', haptic: 'tick' }); return render(); }
    if (d === 'meow' && Lg.canMeow) return send({ type: 'meow' });
    if (d === 'catch' && Lg.canCatch) return send({ type: 'catch' });
    if (!Lg.myTurn) return;
    if (d === 'draw' && Lg.canDraw) return send({ type: 'draw' });
    if (d === 'keep' && Lg.canKeep) return send({ type: 'keep' });
  });

  const onResize = () => render();
  window.addEventListener('resize', onResize);

  return {
    update(v, m = {}) {
      const prev = S;
      S = v;
      meta = m;
      if (!m.sending) sentAt = 0;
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
      root.classList.remove('wk', 'wk-phone');
    },
  };
}
