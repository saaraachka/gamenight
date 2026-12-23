// Kozel on a phone: your tiles along the bottom (the ones that fit lift with a
// green edge), the line in the middle so a TV is optional, the open ends and
// the bazaar, and everyone's tiles and scores along the top.
//
// Tap a tile that fits to play it. If it fits both ends, pick one: the two
// buttons below, or the glowing end markers on the line. With nothing that
// fits: Draw (one tile per tap) or, once the bazaar is empty, Pass.
//
// The shell gives a root element and a context:
//   ctx.send(action) -> Promise<boolean>   ctx.cue({sound, haptic})
//   ctx.isOnline(pid)   ctx.catOf(pid)

import { createBoard } from './board.js';
import { handTileHtml, miniTile, escapeHtml, BOT_ICON } from './tile-view.js';
import { GOAT_SVG, FISH_SVG } from './art.js';
import { sortHand, label } from './tiles.js';
import { mustAct } from './cues.js';
import { catImg, moodCat } from '../../core/ui/cats.js';
import { setHtml, fmtClock, plural } from '../../core/ui/html.js';

export function createPhoneView(root, ctx) {
  root.classList.add('kz', 'kz-phone');
  root.innerHTML = `
    <div class="kz-play">
      <header class="kz-top">
        <div class="turn"><b data-r="turn"></b><span data-r="sub" class="muted"></span></div>
        <span data-r="timer" class="kz-timer" hidden></span>
      </header>
      <div data-r="others" class="others"></div>
      <main class="board-area">
        <div class="board-head"><span data-r="endsL"></span><span data-r="bazaar" class="bz"></span><span data-r="endsR"></span></div>
        <div data-r="board" class="board-box"></div>
      </main>
      <div data-r="info" class="info" aria-live="polite"></div>
      <section class="hand-area">
        <div class="hand-tools"><span data-r="handLbl" class="hand-lbl">Your tiles</span></div>
        <div data-r="hand" class="hand"></div>
      </section>
      <footer data-r="actions" class="actions"></footer>
    </div>
    <div class="kz-over" data-scroll hidden>
      <div class="over-card">
        <div data-r="overIcon" class="over-icon"></div>
        <h2 data-r="overTitle"></h2>
        <p data-r="overText" class="muted"></p>
        <div data-r="overHand" class="over-hand"></div>
        <ul data-r="overList" class="over-list"></ul>
      </div>
    </div>`;
  const $ = (r) => root.querySelector(`[data-r="${r}"]`);
  const play = root.querySelector('.kz-play');
  const over = root.querySelector('.kz-over');
  const board = createBoard($('board'), { maxUnit: 64, pad: 0.4 });

  let S = null;
  let meta = {};
  let sel = null; // picked tile waiting for an end
  let message = null;
  let messageTimer = null;
  let sentAt = 0;

  // ---------------------------------------------------------------- helpers

  const nameOf = (pid) => (pid === S?.you ? 'You' : S?.players.find((p) => p.id === pid)?.name ?? 'Someone');
  const legal = () => S?.legal || { myTurn: false, plays: [], canDraw: false, mustPass: false, leadTile: null };
  const busy = () => sentAt && Date.now() - sentAt < 3000;
  const playOf = (tile) => legal().plays.find((m) => m.tile === tile) || null;
  /** The ends worth asking about: both, only if they show different numbers. */
  const choices = (tile) => {
    const m = playOf(tile);
    if (!m) return [];
    return m.ends.length === 2 && S.ends && S.ends.L === S.ends.R ? ['R'] : m.ends;
  };

  async function send(action) {
    if (busy()) return;
    sentAt = Date.now();
    sel = null;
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
    if (e.type === 'start') say(e.pid === v.you ? `Round ${e.round}: you lead with the ${label(e.tile)}.` : `Round ${e.round}: ${nameOf(e.pid)} leads with the ${label(e.tile)}.`);
    else if (e.type === 'play' && e.timedOut && e.pid === v.you) say('Time ran out, so a tile was played for you.', 'err');
    else if (e.type === 'pass' && e.timedOut && e.pid === v.you) say('Time ran out, so you passed.', 'err');
    else if (e.type === 'draw' && e.pid === v.you) {
      const t = v.drewNow?.at(-1);
      if (t) say(playOf(t) ? `You drew the ${label(t)}. It fits!` : `You drew the ${label(t)}.`, playOf(t) ? 'ok' : 'note', 2500);
    } else if (e.type === 'play' && e.pid !== v.you) {
      say(`${nameOf(e.pid)} played the ${label(e.tile)}${e.drew ? ` after drawing ${e.drew}` : ''}${e.left === 1 ? ' · one tile left!' : ''}`, e.left === 1 ? 'err' : 'note', 3000);
    } else if (e.type === 'pass' && e.pid !== v.you) say(`${nameOf(e.pid)} passed.`, 'note', 2500);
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
    const mine = R?.rows.find((r) => r.pid === me);
    const mySide = R?.sides.find((sd) => sd.side === mine?.side);
    const won = R?.winners.includes(me);
    const goat = S.goat?.includes(me);
    if (isOver) {
      setHtml($('overIcon'), goat ? `<div class="goat-me">${GOAT_SVG}</div>` : moodCat(ctx.catOf?.(me), 'delighted', 'kozel'));
      $('overTitle').textContent = goat ? 'Козёл! You are the goat' : `${(S.goat || []).map(nameOf).join(' & ')} ${S.goat?.length > 1 ? 'are the goats' : 'is the goat'}!`;
      $('overText').textContent = goat ? `You went over ${S.settings.target}. Better luck next match.` : `Over ${S.settings.target} after ${plural(S.roundNumber, 'round')}. You're safe.`;
    } else {
      setHtml($('overIcon'), R?.kind === 'fish' ? `<div class="mini-fish">${FISH_SVG}</div>` : won ? moodCat(ctx.catOf?.(me), 'delighted', 'kozel') : moodCat(ctx.catOf?.(me), 'disappointed', 'kozel'));
      $('overTitle').textContent = R?.kind === 'fish'
        ? (won ? 'Fish! You had the fewest pips' : `Fish! ${R.winners.map(nameOf).join(' & ')} ${R.winners.length > 1 ? 'tie' : 'wins'}`)
        : (won ? 'You went out!' : `${nameOf(R?.out)} went out`);
      $('overText').textContent = won ? 'Nothing added for you this round.' : `+${mySide?.added ?? 0} for you${mine?.value === 25 && mine.hand.length === 1 ? ' (the 0-0 alone counts 25)' : ''}.`;
    }
    setHtml($('overHand'), mine?.hand.length ? `<span class="muted">Left in your hand:</span> ${mine.hand.map((t) => miniTile(t)).join('')}` : '');
    const T = S.settings.target;
    const rows = S.players.slice().sort((a, b) => b.score - a.score).map((p) => {
      const pct = Math.min(100, (p.score / T) * 100);
      return `<li class="${p.id === me ? 'me' : ''} ${S.goat?.includes(p.id) ? 'is-goat' : ''}"><span class="nm">${escapeHtml(nameOf(p.id))}</span><span class="bar"><i style="width:${pct.toFixed(1)}%;--p:${pct.toFixed(0)}"></i></span><b>${p.score}</b>${p.goats ? `<small>🐐×${p.goats}</small>` : ''}</li>`;
    });
    setHtml($('overList'), rows.join(''));
  }

  function renderGame() {
    const Lg = legal();
    play.classList.toggle('must-act', !!Lg.myTurn);
    if (sel && (!S.hand?.includes(sel) || choices(sel).length < 2)) sel = null;
    $('turn').textContent = Lg.myTurn ? (Lg.leadTile ? 'You lead' : 'Your turn') : `${nameOf(S.turn)}'s turn`;
    $('sub').textContent = Lg.myTurn
      ? (Lg.leadTile ? `Open with the ${label(Lg.leadTile)}` : Lg.plays.length ? 'Play a tile that matches an end' : Lg.canDraw ? 'Nothing fits: draw from the bazaar' : 'Nothing fits and the bazaar is empty')
      : `Round ${S.roundNumber} · goat at ${S.settings.target}`;
    renderOthers();
    renderHand(); // first: the board fits into what the hand leaves
    renderBoard();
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
      const cat = catImg(ctx.catOf?.(pid), { cls: 'opp-cat', game: 'kozel', fallback: pl.bot ? BOT_ICON : '' });
      const passed = S.passed?.includes(pid) ? '<span class="passed">pass</span>' : '';
      html.push(`<div class="opp ${S.turn === pid ? 'acting' : ''} ${me ? 'me' : ''}${off}">${cat}${me ? 'You' : escapeHtml(pl.name)} <span class="n" title="Tiles in hand">${pl.count}</span><b class="pts">${pl.score}</b>${passed}</div>`);
    }
    setHtml($('others'), html.join(''));
  }

  function renderBoard() {
    const E = S.ends;
    const canEnds = sel ? choices(sel) : [];
    setHtml($('endsL'), E ? `<span class="end-chip L ${canEnds.includes('L') ? 'can' : ''}">L <b>${E.L}</b></span>` : '');
    setHtml($('endsR'), E ? `<span class="end-chip R ${canEnds.includes('R') ? 'can' : ''}"><b>${E.R}</b> R</span>` : '');
    setHtml($('bazaar'), S.bazaar ? `Bazaar <b>${S.bazaar}</b>` : 'Bazaar empty');
    const leader = S.lead && !S.line.length ? `<p>${S.lead.pid === S.you ? 'You lead' : `${escapeHtml(nameOf(S.lead.pid))} leads`} with the ${miniTile(S.lead.tile)}</p>` : '';
    board.render(S, { canEnds, label: leader });
  }

  function renderInfo() {
    const el = $('info');
    if (!S || S.phase !== 'playing') return setHtml(el, '');
    if (message) return setHtml(el, `<span class="${message.tone}">${escapeHtml(message.text)}</span>`);
    const Lg = legal();
    if (sel) return setHtml(el, `<span class="ok">The ${escapeHtml(label(sel))} fits both ends. Which one?</span>`);
    if (Lg.myTurn && Lg.leadTile) return setHtml(el, `<span class="note">Tap the ${escapeHtml(label(Lg.leadTile))} to open the round.</span>`);
    if (Lg.myTurn && Lg.plays.length) return setHtml(el, `<span class="note">Tap a lifted tile to play it.</span>`);
    setHtml(el, '');
  }

  function renderHand() {
    const Lg = legal();
    const hand = sortHand(S.hand || []);
    const vw = Math.min(root.clientWidth || window.innerWidth, 560);
    const perRow = Math.min(Math.max(hand.length, 7), 9);
    const tw = Math.max(30, Math.min(54, Math.floor((vw - 24) / (perRow * 1.14))));
    $('hand').style.setProperty('--tw', `${tw}px`);
    $('handLbl').textContent = `Your tiles · ${hand.length}`;
    const fresh = new Set(S.drewNow || []);
    setHtml($('hand'), hand.length
      ? hand.map((t) => handTileHtml(t, [playOf(t) && Lg.myTurn ? 'can' : '', t === sel ? 'sel' : '', fresh.has(t) ? 'new' : ''].join(' '))).join('')
      : '<div class="hand-empty">No tiles left.</div>');
  }

  function renderActions() {
    const Lg = legal();
    const E = S.ends;
    let html = '';
    if (Lg.myTurn && sel) {
      html = `<button class="btn primary end-btn L" data-end="L">◀ Left · ${E.L}</button><button class="btn primary end-btn R" data-end="R">Right · ${E.R} ▶</button>`;
    } else if (Lg.myTurn && Lg.canDraw) {
      html = `<button class="btn primary" data-do="draw">Draw from the bazaar <small>(${S.bazaar} left)</small></button>`;
    } else if (Lg.myTurn && Lg.mustPass) {
      html = '<button class="btn primary pass" data-do="pass">Pass</button>';
    } else if (Lg.myTurn) {
      html = `<div class="waiting">${Lg.leadTile ? `Lead with the ${escapeHtml(label(Lg.leadTile))}` : 'Tap a tile to play it'}</div>`;
    } else {
      const who = escapeHtml(nameOf(S.turn));
      html = `<div class="waiting">${busy() ? 'Sending…' : S.drawing?.pid === S.turn ? `${who} is drawing…` : `Waiting for ${who}…`}</div>`;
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

  function tapTile(tile) {
    const Lg = legal();
    if (!Lg.myTurn) return say("It's not your turn yet.", 'note', 1800);
    if (busy()) return;
    if (!playOf(tile)) {
      ctx.cue({ sound: 'commitError', haptic: 'double' });
      if (Lg.leadTile) return say(`Open with the ${label(Lg.leadTile)}.`, 'err', 2200);
      return say(S.ends ? `The ${label(tile)} doesn't match ${S.ends.L === S.ends.R ? S.ends.L : `${S.ends.L} or ${S.ends.R}`}.` : 'That tile doesn’t fit.', 'err', 2200);
    }
    const ends = choices(tile);
    if (ends.length === 1) return send({ type: 'play', tile, end: ends[0] });
    sel = sel === tile ? null : tile;
    ctx.cue({ sound: 'pickup', haptic: 'tick' });
    render();
  }

  $('hand').addEventListener('click', (e) => {
    const el = e.target.closest('[data-tile]');
    if (el && S?.phase === 'playing') tapTile(el.dataset.tile);
  });

  const pickEnd = (end) => {
    if (!sel || !choices(sel).includes(end)) return;
    send({ type: 'play', tile: sel, end });
  };
  $('board').addEventListener('click', (e) => {
    const b = e.target.closest('[data-end]');
    if (b) pickEnd(b.dataset.end);
  });

  $('actions').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || !S || !legal().myTurn) return;
    if (b.dataset.end) return pickEnd(b.dataset.end);
    if (b.dataset.do === 'draw' || b.dataset.do === 'pass') send({ type: b.dataset.do });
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
      board.destroy();
      root.innerHTML = '';
      root.classList.remove('kz', 'kz-phone');
    },
  };
}
