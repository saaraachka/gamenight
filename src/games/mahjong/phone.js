// Mahjong on a phone: your tiles (the one you just drew kept apart on the
// right), the latest discard with buttons to call it, a coaching line (what
// you'd be waiting on), Hint, and everyone's discards and sets in a compact
// table, since the TV is optional here. After a hand: the winning hand, its
// faan and who paid what.
// Adapted from the Mahjong repo's play/main.js.
//
// The shell gives us a root element and a context:
//   ctx.send(action) -> Promise<boolean>   ctx.cue({sound, haptic})
//   ctx.store                              ctx.isOnline(pid)

import { sortTiles, tileName, without, WIND_NAME, WIND_CHAR } from './tiles.js';
import { waitingTiles, shanten, rankDiscards } from './hand.js';
import { tileHtml, meldHtml, escapeHtml, BOT_ICON } from './tile-view.js';
import { mustAct } from './cues.js';
import { catImg, moodCat } from '../../core/ui/cats.js';
import { icon } from '../../core/ui/icons.js';
import { setHtml, fmtClock } from '../../core/ui/html.js';

const CLAIM_NAME = { win: 'Mahjong!', pung: 'Pung', kong: 'Kong', chow: 'Chow' };

export function createPhoneView(root, ctx) {
  root.classList.add('mj', 'mj-phone');
  root.innerHTML = `
    <div class="mj-play">
      <header class="mj-top">
        <span data-r="myWind" class="wind"></span>
        <div class="turn"><b data-r="turn"></b><span data-r="sub" class="muted"></span></div>
        <span data-r="timer" class="mj-timer" hidden></span>
      </header>
      <div data-r="others" class="others"></div>
      <main class="table-area">
        <div data-r="table" class="table-view"></div>
        <div data-r="ponds" class="ponds"></div>
      </main>
      <div data-r="info" class="info" aria-live="polite"></div>
      <section class="hand-area">
        <div data-r="mySets" class="my-sets"></div>
        <div class="hand-tools">
          <button data-r="hint" class="chip hint-chip" type="button">${icon('bulb')}Hint</button>
          <button data-r="clear" class="chip" type="button" hidden>Clear</button>
          <span data-r="handCount" class="muted hand-count"></span>
        </div>
        <div data-r="hand" class="hand"></div>
      </section>
      <footer data-r="actions" class="actions"></footer>
    </div>
    <div class="mj-over" data-scroll hidden>
      <div class="over-card">
        <div data-r="overIcon" class="over-icon"></div>
        <h2 data-r="overTitle"></h2>
        <p data-r="overText" class="muted"></p>
        <div data-r="overHand" class="over-hand"></div>
        <ul data-r="overList" class="over-list"></ul>
      </div>
    </div>`;
  const $ = (r) => root.querySelector(`[data-r="${r}"]`);
  const play = root.querySelector('.mj-play');
  const over = root.querySelector('.mj-over');

  let S = null;
  let meta = {};
  let sel = -1; // index into the displayed hand
  let selTile = null;
  let message = null;
  let messageTimer = null;
  let sentAt = 0;
  let lastTopKey = '';

  // ---------------------------------------------------------------- helpers

  const nameOf = (pid) => (pid === S?.you ? 'You' : S?.players.find((p) => p.id === pid)?.name ?? 'Someone');
  const legal = () => S?.legal || { myTurn: false, claim: null, kongs: [] };
  const busy = () => sentAt && Date.now() - sentAt < 3000;
  const myTurn = () => !!legal().myTurn && !busy();
  const myMelds = () => S?.melds?.[S.you] || [];
  const claimOpen = () => !!legal().claim && !legal().responded && !busy();

  /** Sorted hand, with the tile just drawn kept apart at the end. */
  function displayHand() {
    const hand = S?.hand || [];
    if (S?.drawn && hand.includes(S.drawn)) return [...sortTiles(without(hand, [S.drawn])), S.drawn];
    return sortTiles(hand);
  }

  const away = (sh) => (sh <= 0 ? 'ready' : `${sh + 1} tiles from Mahjong`);
  const tileRow = (ts) => `<span class="mini-row">${ts.map((t) => tileHtml(t, { cls: 'mini' })).join('')}</span>`;

  /** Coaching line: what happens if you throw the selected tile, or what you're waiting on. */
  function coach() {
    if (!S?.hand || S.phase !== 'playing') return null;
    const melds = myMelds();
    const hand = S.hand;
    if (hand.length % 3 === 2) {
      if (!selTile) return null;
      const rest = without(hand, [selTile]);
      const waits = waitingTiles(rest, melds);
      if (waits.length) return { ok: true, html: `Throw the ${escapeHtml(tileName(selTile))} and you're ready! Wins on ${tileRow(waits)}` };
      return { ok: false, html: `Throw the ${escapeHtml(tileName(selTile))}: ${away(shanten(rest, melds.length, 1))}` };
    }
    const waits = waitingTiles(hand, melds);
    if (waits.length) return { ok: true, html: `Ready! You win with ${tileRow(waits)}` };
    return null;
  }

  async function send(action) {
    if (busy()) return;
    sentAt = Date.now();
    if (action.type === 'discard') { sel = -1; selTile = null; message = null; ctx.cue({ sound: 'snap', haptic: 'tick' }); }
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
    if (e.type === 'start') {
      const w = v.seatWind[v.you];
      say(v.dealer === v.you ? "You're East and the dealer: you start with 14 tiles. Discard one." : `You're ${WIND_NAME[w - 1]} this hand. ${nameOf(v.dealer)} deals.`, 'note', 5000);
    } else if (e.type === 'claim' && e.pid === v.you) say(`${CLAIM_NAME[e.claim]}! Your set is face up. Now discard a tile.`);
    else if (e.type === 'claim') say(`${nameOf(e.pid)} called ${CLAIM_NAME[e.claim]} on the ${tileName(e.tile)}.`);
    else if (e.type === 'kong' && e.pid === v.you) say('Kong! You drew a replacement tile.');
    else if (e.bonus?.pid === v.you) say(`You drew ${e.bonus.count === 1 ? 'a bonus tile' : `${e.bonus.count} bonus tiles`}. Set aside and replaced.`);
    else if (e.type === 'discard' && e.timedOut && e.pid === v.you) say('Time ran out, so your new tile was thrown.', 'err');
  }

  // ---------------------------------------------------------------- render

  function render() {
    if (!S) return;
    const done = S.phase === 'over';
    play.hidden = done;
    over.hidden = !done;
    if (done) return renderOver();
    renderGame();
  }

  function renderOver() {
    const me = S.you;
    const r = S.result;
    if (!r) return;
    const won = S.winner === me;
    const delta = r.payments?.[me] || 0;
    if (r.draw) {
      setHtml($('overIcon'), moodCat(ctx.catOf?.(me), 'sleepy', 'mahjong'));
      $('overTitle').textContent = 'Draw game';
      $('overText').textContent = 'The wall ran out. Nobody pays.';
      setHtml($('overHand'), '');
    } else {
      setHtml($('overIcon'), moodCat(ctx.catOf?.(me), won ? 'delighted' : 'disappointed', 'mahjong'));
      $('overTitle').textContent = won ? 'Mahjong! You win' : `${nameOf(S.winner)} wins`;
      const how = r.selfDrawn ? 'self-drawn' : `on ${r.from === me ? 'your' : `${nameOf(r.from)}'s`} discard`;
      $('overText').textContent = `${r.faan} faan, ${how}. ${delta > 0 ? `You get +${delta}.` : delta < 0 ? `You pay ${-delta}.` : 'You pay nothing.'}`;
      setHtml($('overHand'), `<div class="oh-tiles">${r.hand.map((t) => tileHtml(t)).join('')}${tileHtml(r.winTile, { cls: 'win-tile' })}</div>`
        + (r.melds.length ? `<div class="oh-melds">${r.melds.map((m) => meldHtml(m)).join('')}</div>` : '')
        + `<div class="oh-faan">${r.items.map((i) => `<span>${escapeHtml(i.name)} <b>${i.faan}</b></span>`).join('')}</div>`);
    }
    const rows = S.players.slice().sort((a, b) => b.points - a.points).map((p) => {
      const d = r.payments?.[p.id] || 0;
      return `<li class="${p.id === me ? 'me' : ''}">${escapeHtml(nameOf(p.id))}<span class="right">${d ? `<em class="${d > 0 ? 'plus' : 'minus'}">${d > 0 ? '+' : ''}${d}</em> · ` : ''}${p.points} pts</span></li>`;
    });
    setHtml($('overList'), rows.join(''));
  }

  function renderGame() {
    const L = legal();
    play.classList.toggle('must-act', mustAct(S) && !busy());
    play.classList.toggle('claiming', claimOpen());
    const w = S.seatWind[S.you];
    $('myWind').textContent = WIND_CHAR[w - 1];
    $('myWind').className = `wind ${S.dealer === S.you ? 'dealer' : ''}`;
    $('myWind').title = `${WIND_NAME[w - 1]} seat${S.dealer === S.you ? ' (dealer)' : ''}`;

    let title = '';
    let sub = '';
    if (L.myTurn) {
      title = L.canWin ? 'Mahjong!' : 'Your turn';
      sub = L.canWin ? 'Your hand is complete. Tap Mahjong!' : 'Tap a tile, then Discard';
    } else if (claimOpen()) {
      title = `Call the ${tileName(S.claimTile.tile)}?`;
      sub = `${nameOf(S.claimTile.from)} discarded it`;
    } else if (S.stage === 'claim') {
      title = 'Waiting for calls…';
      sub = `${nameOf(S.claimTile.from)} discarded the ${tileName(S.claimTile.tile)}`;
    } else {
      title = `${nameOf(S.turn)}'s turn`;
      sub = `${S.wallCount} tiles left in the wall`;
    }
    $('turn').textContent = title;
    $('sub').textContent = sub;

    renderOthers();
    renderTable();
    renderPonds();
    renderSets();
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
      const acting = S.stage === 'discard' && S.turn === pid;
      const sets = S.melds[pid].length;
      const w = S.seatWind[pid];
      const off = !pl.bot && !ctx.isOnline(pid) ? ' offline' : '';
      html.push(`<div class="opp ${acting ? 'acting' : ''}${off}"><span class="wind ${S.dealer === pid ? 'dealer' : ''}">${WIND_CHAR[w - 1]}</span>${catImg(ctx.catOf?.(pid), { cls: 'opp-cat', game: 'mahjong', fallback: pl.bot ? BOT_ICON : '' })}${escapeHtml(pl.name)} <span class="n">${pl.count}</span>${sets ? `<span class="tag">${sets} set${sets === 1 ? '' : 's'}</span>` : ''}</div>`);
    }
    setHtml($('others'), html.join(''));
  }

  function renderTable() {
    const el = $('table');
    const ld = S.claimTile || S.lastDiscard;
    if (!ld) {
      const e = S.lastEvent;
      let text = `Waiting for <b>${escapeHtml(nameOf(S.turn))}</b> to discard.`;
      if (legal().myTurn) text = e?.type === 'claim' ? `<b>You called ${CLAIM_NAME[e.claim]}.</b><br>Now pick a tile to discard.` : '<b>You start.</b><br>Pick a tile to discard.';
      else if (e?.type === 'claim') text = `<b>${escapeHtml(nameOf(e.pid))}</b> called ${CLAIM_NAME[e.claim]}<br>and is about to discard.`;
      setHtml(el, `<div class="table-empty">${text}</div>`);
      lastTopKey = '';
      return;
    }
    const who = ld.pid ?? ld.from;
    const key = `${who}:${ld.tile}`;
    const fresh = lastTopKey !== key ? 'fresh' : '';
    lastTopKey = key;
    setHtml(el, `<div class="discard ${claimOpen() ? 'callable' : ''}">${tileHtml(ld.tile, { cls: fresh })}<div class="discard-label"><b>${escapeHtml(nameOf(who))}</b> discarded<br>${escapeHtml(tileName(ld.tile))}</div></div>`);
  }

  /** Everyone's discards and called sets, small: what a TV would show. */
  function renderPonds() {
    const n = S.order.length;
    const start = Math.max(0, S.order.indexOf(S.you));
    const rows = [];
    for (let k = 0; k < n; k++) {
      const pid = S.order[(start + k) % n];
      const pond = S.discards[pid] || [];
      const melds = pid === S.you ? [] : S.melds[pid] || [];
      const flowers = pid === S.you ? [] : S.flowers?.[pid] || [];
      if (!pond.length && !melds.length && !flowers.length) continue;
      const w = S.seatWind[pid];
      const last = S.lastDiscard?.pid === pid ? pond.length - 1 : -1;
      rows.push(`<div class="pond-row"><span class="pond-who"><span class="wind ${S.dealer === pid ? 'dealer' : ''}">${WIND_CHAR[w - 1]}</span>${escapeHtml(nameOf(pid))}</span>`
        + (melds.length ? `<div class="pond-sets">${melds.map((m) => meldHtml(m)).join('')}${flowers.map((f) => tileHtml(f)).join('')}</div>` : '')
        + `<div class="pond-tiles">${pond.map((d, i) => tileHtml(d.t, { cls: [d.taken ? 'taken' : '', i === last ? 'latest' : ''].join(' ') })).join('')}</div></div>`);
    }
    setHtml($('ponds'), rows.length ? `<div class="ponds-lbl">Discards</div>${rows.join('')}` : '');
  }

  function renderSets() {
    const melds = myMelds();
    const flowers = S.flowers?.[S.you] || [];
    $('mySets').hidden = !melds.length && !flowers.length;
    setHtml($('mySets'), melds.map((m) => meldHtml(m)).join('') + (flowers.length ? `<div class="flowers">${flowers.map((f) => tileHtml(f)).join('')}</div>` : ''));
  }

  function renderInfo() {
    const el = $('info');
    if (!S || S.phase !== 'playing') return setHtml(el, '');
    const L = legal();
    if (message) return setHtml(el, `<span class="${message.tone === 'err' ? 'err' : 'note'}">${escapeHtml(message.text)}</span>`);
    if (L.winBlocked != null && (L.myTurn || claimOpen())) {
      return setHtml(el, `<span class="warn">That would complete your hand, but it's only ${L.winBlocked} faan. This table needs ${S.settings.minFaan}.</span>`);
    }
    if (claimOpen()) {
      const opts = L.claim.map((o) => CLAIM_NAME[o.claim]);
      return setHtml(el, `<span class="note">You can ${[...new Set(opts)].join(' or ')}. Or tap Pass.</span>`);
    }
    const c = coach();
    if (c) return setHtml(el, `<span class="${c.ok ? 'ok' : 'warn'}">${c.html}</span>`);
    if (L.myTurn) return setHtml(el, '<span class="note">Tap a tile to pick it. Stuck? Tap Hint.</span>');
    setHtml(el, '');
  }

  function renderHand() {
    const disp = displayHand();
    const vw = Math.min(root.clientWidth || window.innerWidth, 560);
    // Two rows of seven (plus the gap before the new tile) fit any hand.
    const tw = Math.max(34, Math.min(56, Math.floor((vw - 30) / 7.6)));
    const handEl = $('hand');
    handEl.style.setProperty('--tw', `${tw}px`);
    const m = myMelds().length;
    $('handCount').textContent = `${S.hand.length} tile${S.hand.length === 1 ? '' : 's'}${m ? ` + ${m} set${m === 1 ? '' : 's'}` : ''}`;
    $('clear').hidden = sel < 0;
    $('hint').hidden = !legal().myTurn;
    const drawnIdx = S.drawn && S.hand.includes(S.drawn) ? disp.length - 1 : -1;
    setHtml(handEl, disp.map((t, i) => tileHtml(t, { cls: [i === sel ? 'sel' : '', i === drawnIdx ? 'drawn' : ''].join(' '), attrs: { 'data-i': i } })).join(''));
  }

  function renderActions() {
    const L = legal();
    const btns = [];
    if (L.myTurn && !busy()) {
      if (L.canWin) btns.push('<button class="btn win" data-do="win">Mahjong!</button>');
      for (const k of L.kongs) btns.push(`<button class="btn kong" data-do="kong" data-tile="${k.tile}">Kong ${tileRow([k.tile])}</button>`);
      const label = selTile ? `Discard ${tileRow([selTile])}` : 'Discard';
      btns.push(`<button class="btn primary" data-do="discard" ${selTile ? '' : 'disabled'}>${label}</button>`);
    } else if (claimOpen()) {
      for (const o of L.claim) {
        if (o.claim === 'win') btns.push('<button class="btn win" data-do="claim" data-claim="win">Mahjong!</button>');
        else if (o.claim === 'chow') btns.push(`<button class="btn call" data-do="claim" data-claim="chow" data-tiles="${o.tiles.join(',')}">Chow ${tileRow(sortTiles([...o.tiles, S.claimTile.tile]))}</button>`);
        else btns.push(`<button class="btn call" data-do="claim" data-claim="${o.claim}">${CLAIM_NAME[o.claim]} ${tileRow(new Array(o.claim === 'kong' ? 4 : 3).fill(S.claimTile.tile))}</button>`);
      }
      btns.push('<button class="btn pass" data-do="pass">Pass</button>');
    } else {
      let t = `Waiting for ${escapeHtml(nameOf(S.turn))}…`;
      if (S.stage === 'claim') t = legal().responded ? 'Waiting for the others…' : 'Waiting for calls…';
      btns.push(`<div class="waiting">${busy() ? 'Sending…' : t}</div>`);
    }
    setHtml($('actions'), btns.join(''));
    $('actions').classList.toggle('many', btns.length > 3);
  }

  function renderTimer() {
    const el = $('timer');
    const c = meta.clock;
    if (!S || S.phase !== 'playing' || !c) return (el.hidden = true);
    const left = Math.max(0, c.left - (Date.now() - c.at));
    // A claim window only matters to people who can call; don't flash it at everyone.
    if (S.stage === 'claim' && !claimOpen()) return (el.hidden = true);
    el.hidden = false;
    el.textContent = fmtClock(left);
    el.title = S.stage === 'claim' ? 'Time to call the discard' : S.settings.timer ? '' : 'Waiting on a disconnected player';
    el.classList.toggle('low', left <= 5000 && mustAct(S));
  }
  const timerInterval = setInterval(renderTimer, 250);

  // ---------------------------------------------------------------- input

  $('hand').addEventListener('click', (e) => {
    const el = e.target.closest('.tile[data-i]');
    if (!el || !S || S.phase !== 'playing') return;
    const i = Number(el.dataset.i);
    const t = displayHand()[i];
    // Tapping the picked tile again discards it (on your turn).
    if (sel === i) {
      if (myTurn()) return send({ type: 'discard', tile: t });
      sel = -1; selTile = null;
    } else {
      sel = i; selTile = t;
    }
    ctx.cue({ sound: 'pickup', haptic: 'tick' });
    render();
  });

  $('actions').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-do]');
    if (!b || !S) return;
    const d = b.dataset.do;
    if (d === 'claim' || d === 'pass') {
      if (!claimOpen()) return;
      if (d === 'pass') return send({ type: 'pass' });
      const a = { type: 'claim', claim: b.dataset.claim };
      if (b.dataset.tiles) a.tiles = b.dataset.tiles.split(',');
      return send(a);
    }
    if (!myTurn()) return;
    if (d === 'discard' && selTile) return send({ type: 'discard', tile: selTile });
    if (d === 'win') return send({ type: 'win' });
    if (d === 'kong') return send({ type: 'kong', tile: b.dataset.tile });
  });

  $('hint').addEventListener('click', () => {
    if (!S || !legal().myTurn) return;
    if (legal().canWin) { say('Your hand is complete! Tap Mahjong!', 'note'); return; }
    const best = rankDiscards(S.hand, myMelds().length, S.visible, 1)[0];
    const disp = displayHand();
    // Prefer the copy just drawn if it's the suggestion, so the hand doesn't jump.
    let i = disp.lastIndexOf(best.tile);
    if (S.drawn !== best.tile) i = disp.indexOf(best.tile);
    sel = i; selTile = best.tile;
    ctx.cue({ haptic: 'tick' });
    const helps = best.accept ? ` · ${best.accept} tile${best.accept === 1 ? '' : 's'} left in play would help` : '';
    say(`Suggested: throw the ${tileName(best.tile)} (${away(best.shanten)}${helps}). Tap it again to discard.`, 'note', 5000);
    render();
  });

  $('clear').addEventListener('click', () => { sel = -1; selTile = null; render(); });

  const onResize = () => render();
  window.addEventListener('resize', onResize);

  return {
    update(v, m = {}) {
      const prev = S;
      S = v;
      meta = m;
      if (!m.sending) sentAt = 0;
      const disp = displayHand();
      if (disp[sel] !== selTile) { sel = -1; selTile = null; }
      // A new decision for this phone: drop any leftover tip so the screen is about now.
      if (mustAct(S) && !mustAct(prev)) { message = null; clearTimeout(messageTimer); }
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
      root.classList.remove('mj', 'mj-phone');
    },
  };
}
