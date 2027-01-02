// Crosspatch on a phone: the whole board, your rack, and the score of what
// you've laid out so far. You can try things out while others play; the board
// zooms in when you start putting tiles down.
import { createPlacer } from '../../core/words/placer.js';
import { key } from '../../core/words/grid.js';
import { letterTile } from '../../core/words/tile.js';
import { SIZE, RACK, inside, measure, pointsOf } from './board.js';
import { boardHtml, logLine, leftLine } from './view.js';
import { mustAct } from './cues.js';
import { catImg, moodCat } from '../../core/ui/cats.js';
import { icon } from '../../core/ui/icons.js';
import { setHtml, escapeHtml, fmtClock, plural, confirmTwice, BOT_ICON } from '../../core/ui/html.js';

export function createPhoneView(root, ctx) {
  root.classList.add('cp', 'cp-phone');
  root.innerHTML = `
    <div class="cp-play">
      <header class="cp-top"><div class="turn"><b data-r="turn"></b><span data-r="sub" class="muted"></span></div><span data-r="timer" class="cp-timer" hidden></span></header>
      <div data-r="others" class="others"></div>
      <div class="cp-mid"><div data-r="field" class="cp-field"><div data-r="board" class="cp-board"></div></div>
        <button class="icon-btn cp-zoom" data-do="zoom" type="button" aria-label="Zoom">${icon('search')}</button></div>
      <div data-r="info" class="info" role="status"></div>
      <section class="rack-area">
        <div data-r="rack" class="cp-rack"></div>
      </section>
      <footer data-r="actions" class="actions"></footer>
      <div data-r="blank" class="cp-blank" hidden><div class="cp-blank-card"><b>Which letter is the blank?</b><div class="cp-letters">${[...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map((l) => `<button type="button" data-letter="${l}">${l}</button>`).join('')}</div><button class="btn small" data-do="unblank" type="button">Take it back</button></div></div>
    </div>
    <div class="cp-over" data-scroll hidden></div>`;
  const $ = (r) => root.querySelector(`[data-r="${r}"]`);
  const btn = (d) => root.querySelector(`[data-do="${d}"]`);
  const playEl = root.querySelector('.cp-play');
  const overEl = root.querySelector('.cp-over');

  let S = null;
  let meta = {};
  let game = null;
  let order = [];
  let letters = new Map();
  let swapping = null; // Set of ids while choosing tiles to swap
  let asking = null; // the blank that needs a letter
  let zoomed = false;
  let message = null;
  let messageTimer = null;
  let sentAt = 0;
  let seenTurn = null;
  const placer = createPlacer({
    inside,
    fixed: (x, y) => !!S?.board[key(x, y)],
    onDown: (id) => { if (letters.get(id) === '?' && !placer.down.get(id)?.as) asking = id; },
  });

  const busy = () => sentAt && Date.now() - sentAt < 3000;
  const myTurn = () => mustAct(S) && !busy();
  const nameOf = (pid) => (pid === S.you ? 'You' : S.players.find((p) => p.id === pid)?.name ?? 'Someone');
  const put = () => [...placer.down].map(([id, p]) => ({ id, x: p.x, y: p.y, l: letters.get(id) === '?' ? p.as || '?' : letters.get(id), blank: letters.get(id) === '?' }));

  function say(text, tone = 'err', ms = 6000) {
    message = { text, tone };
    clearTimeout(messageTimer);
    messageTimer = setTimeout(() => { message = null; renderInfo(); }, ms);
    renderInfo();
  }

  // ---------------------------------------------------------------- render

  function render() {
    if (!S) return;
    const over = S.phase === 'over';
    playEl.hidden = over;
    overEl.hidden = !over;
    if (over) return renderOver();
    const mine = S.turn === S.you;
    playEl.classList.toggle('must-act', mine);
    $('turn').textContent = swapping ? 'Swap tiles' : mine ? 'Your turn' : `${nameOf(S.turn)} is playing`;
    $('sub').textContent = swapping ? 'Tap the ones you want to get rid of' : S.bag ? `${plural(S.bag, 'tile')} left in the bag` : 'The bag is empty';
    setHtml($('others'), S.players.map((p) => `<div class="opp${p.id === S.you ? ' me' : ''}${p.id === S.turn ? ' acting' : ''}${!p.bot && !ctx.isOnline(p.id) ? ' offline' : ''}">${catImg(ctx.catOf?.(p.id), { cls: 'opp-cat', game: 'crosspatch', fallback: p.bot ? BOT_ICON : '' })}${escapeHtml(nameOf(p.id))} <span class="pts">${p.score}</span></div>`).join(''));
    renderRack();
    renderInfo();
    renderActions();
    renderTimer();
    renderBoard(); // last: it fits itself into what's left
    $('blank').hidden = asking === null;
  }

  function renderBoard() {
    const f = $('field');
    const fit = Math.max(16, Math.floor((Math.min(f.clientWidth, f.clientHeight) - 6) / SIZE));
    const cell = zoomed ? Math.max(Math.round(fit * 1.3), 42) : fit;
    const b = $('board');
    b.style.setProperty('--cell', `${cell}px`);
    setHtml(b, boardHtml(S.board, { last: S.last, mine: put(), sel: placer.sel, cursor: placer.cursor, tag: 'button' }));
    btn('zoom').setAttribute('aria-pressed', zoomed);
    b.dataset.fit = fit;
  }
  /** Zoom in or out, keeping a square in the middle. */
  function zoom(on, x = 7, y = 7) {
    if (on && Number($('board').dataset.fit) >= 38) return; // already big enough (a TV, a tablet)
    if (zoomed === on) return;
    zoomed = on;
    renderBoard();
    if (!on) return;
    const f = $('field');
    const c = parseFloat($('board').style.getPropertyValue('--cell'));
    f.scrollLeft = (x + 0.5) * c - f.clientWidth / 2;
    f.scrollTop = (y + 0.5) * c - f.clientHeight / 2;
  }

  function renderRack() {
    const left = order.filter((id) => !placer.down.has(id));
    setHtml($('rack'), left.map((id) => letterTile(letters.get(id), { tag: 'button', id, points: pointsOf(letters.get(id)) || null, cls: (swapping ? swapping.has(id) : placer.sel === id) ? 'sel' : '' })).join('') + '<span class="cp-gap"></span>'.repeat(Math.max(0, order.length - left.length)));
  }

  function renderActions() {
    let html;
    if (swapping) html = `<button class="btn" data-do="noswap" type="button">Cancel</button><button class="btn primary" data-do="swap" type="button" ${swapping.size ? '' : 'disabled'}>${swapping.size ? `Swap ${swapping.size}` : 'Swap'}</button>`;
    else {
      const held = placer.sel !== null && placer.down.has(placer.sel);
      const tools = `<button class="btn icon" data-do="shuffle" type="button" aria-label="Shuffle">${icon('shuffle')}</button>`
        + (held ? '<button class="btn" data-do="take" type="button">Take back</button>' : placer.down.size ? '<button class="btn" data-do="recall" type="button">Clear</button>'
          : myTurn() ? `${S.bag >= RACK ? '<button class="btn" data-do="swapping" type="button">Swap</button>' : ''}<button class="btn" data-do="pass" type="button">Pass</button>` : '');
      if (S.turn !== S.you && !busy()) html = `${tools}<div class="waiting">${placer.down.size ? 'Waiting for your turn…' : `Waiting for ${escapeHtml(nameOf(S.turn))}…`}</div>`;
      else {
        const m = placer.down.size && asking === null ? measure(S.board, put()) : null;
        html = `${tools}<button class="btn primary" data-do="play" type="button" ${placer.down.size && !busy() ? '' : 'disabled'}>${busy() ? 'Sending…' : m && !m.error ? `Play for ${m.score}` : 'Play'}</button>`;
      }
    }
    setHtml($('actions'), html);
  }

  function renderInfo() {
    if (!S || S.phase === 'over') return;
    const e = S.log.at(-1);
    setHtml($('info'), message ? `<span class="${message.tone}">${escapeHtml(message.text)}</span>` : e ? `<span class="ok">${logLine(e, nameOf)}</span>` : '<span class="ok">The first word goes through the middle.</span>');
  }

  function renderTimer() {
    const c = meta.clock;
    $('timer').hidden = !c || S?.phase !== 'playing';
    if ($('timer').hidden) return;
    const ms = Math.max(0, c.left - (Date.now() - c.at));
    $('timer').textContent = fmtClock(ms);
    $('timer').classList.toggle('low', ms <= 15000 && S.turn === S.you);
  }
  const clock = setInterval(renderTimer, 250);

  function renderOver() {
    const won = S.champions.includes(S.you);
    const names = S.champions.map((p) => escapeHtml(nameOf(p)));
    setHtml(overEl, `<div class="over-card cp-sheet">
      <div class="over-icon">${moodCat(ctx.catOf?.(S.you), won ? 'delighted' : 'disappointed', 'crosspatch')}</div>
      <h2>${names.length > 1 ? (won ? 'You tied for first!' : 'It’s a tie') : won ? 'You win!' : `${names[0]} wins`}</h2>
      <p class="muted">${escapeHtml(leftLine(S.ending, nameOf))}</p>
      <ul class="over-list">${S.players.slice().sort((a, b) => b.score - a.score).map((p) => `<li class="${p.id === S.you ? 'me' : ''}">${catImg(ctx.catOf?.(p.id), { cls: 'opp-cat', game: 'crosspatch', fallback: p.bot ? BOT_ICON : '' })}<span class="nm">${escapeHtml(nameOf(p.id))}</span><small>${S.ending.left[p.id] ? `−${S.ending.left[p.id]} left over` : ''}</small><b>${p.score}</b></li>`).join('')}</ul>
      <div class="cp-board still">${boardHtml(S.board, {})}</div></div>`);
  }

  // ---------------------------------------------------------------- input

  async function send(action) {
    if (busy()) return;
    sentAt = Date.now();
    render();
    if (!(await ctx.send(action))) { sentAt = 0; say('Not connected right now. Try again in a moment.'); render(); }
    setTimeout(() => { if (sentAt && Date.now() - sentAt >= 2900) { sentAt = 0; render(); } }, 3000);
  }
  function tapped(what) {
    if (!what) return;
    message = null;
    ctx.cue({ sound: what === 'put' ? 'place' : 'pickup', haptic: 'tick' });
    render();
  }

  root.addEventListener('click', (e) => {
    if (!S || S.phase !== 'playing') return;
    const letter = e.target.closest('[data-letter]');
    if (letter) { placer.letter(asking, letter.dataset.letter); asking = null; return tapped('put'); }
    const sq = e.target.closest('.cp-sq');
    if (sq) {
      if (swapping) return;
      const [x, y] = [Number(sq.dataset.x), Number(sq.dataset.y)];
      const what = placer.tapSquare(x, y);
      tapped(what);
      if (what === 'put' || what === 'cursor') zoom(true, x, y);
      return;
    }
    const tile = e.target.closest('.cp-rack [data-tile]');
    if (tile) {
      const id = Number(tile.dataset.tile);
      if (!swapping) return tapped(placer.tapTile(id));
      if (!swapping.delete(id)) swapping.add(id);
      return tapped('pick');
    }
    const b = e.target.closest('[data-do]');
    switch (b?.dataset.do) {
      case 'zoom': return zoom(!zoomed);
      case 'take': placer.take(placer.sel); return tapped('put');
      case 'unblank': placer.take(asking); asking = null; return tapped('put');
      case 'recall': placer.clear(); tapped('put'); return zoom(false);
      case 'shuffle': order = order.map((id) => [Math.random(), id]).sort((a, c) => a[0] - c[0]).map((p) => p[1]); return tapped('pick');
      case 'swapping': swapping = new Set(); placer.deselect(); return tapped('pick');
      case 'noswap': swapping = null; return render();
      case 'swap': { const ids = [...swapping]; swapping = null; return send({ type: 'swap', ids }); }
      case 'pass': if (confirmTwice(b, 'Sure?')) send({ type: 'pass' }); return;
      case 'play': {
        const m = measure(S.board, put());
        if (m.error) { ctx.cue({ sound: 'invalid', haptic: 'double' }); return say(m.error); }
        return send({ type: 'play', tiles: [...placer.down].map(([id, p]) => ({ id, x: p.x, y: p.y, ...(letters.get(id) === '?' ? { as: p.as } : {}) })) });
      }
    }
  });
  const onResize = () => render();
  window.addEventListener('resize', onResize);

  return {
    update(v, m = {}) {
      S = v;
      meta = m;
      if (!m.sending) sentAt = 0;
      if (!v.rack) return;
      letters = new Map(v.rack.map((t) => [t.id, t.l]));
      if (game !== v.gameNo) {
        game = v.gameNo;
        placer.clear();
        order = [];
        swapping = null;
        asking = null;
        zoomed = false;
        message = null;
        overEl.scrollTop = 0;
      }
      const had = new Set(order);
      const played = [...placer.down.keys()].some((id) => !letters.has(id));
      order = [...order.filter((id) => letters.has(id)), ...v.rack.map((t) => t.id).filter((id) => !had.has(id))];
      const before = placer.down.size;
      placer.keepOnly(new Set(order));
      if (asking !== null && !placer.down.has(asking)) asking = null;
      if (!played && placer.down.size < before) say('Someone took a square you were using.', 'note');
      if (v.turn !== v.you) swapping = null;
      if (seenTurn !== v.turnNo) { seenTurn = v.turnNo; if (played) message = null; }
      render();
      if (played && !placer.down.size) zoom(false);
    },
    error(msg) { sentAt = 0; say(msg); render(); },
    destroy() {
      clearInterval(clock);
      clearTimeout(messageTimer);
      window.removeEventListener('resize', onResize);
      root.innerHTML = '';
      root.classList.remove('cp', 'cp-phone');
    },
  };
}
