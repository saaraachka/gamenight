// Letter Litter on a phone: your own crossword on top, loose tiles below. The
// grid lives here; a copy goes to the host a moment after each change so the
// TV can show everyone's.
import { createPlacer } from '../../core/words/placer.js';
import { key, bounds } from '../../core/words/grid.js';
import { letterTile } from '../../core/words/tile.js';
import { wordsReady, loadWords } from '../../core/words/index.js';
import { problem, EDGE } from './engine.js';
import { miniGrid } from './view.js';
import { catImg, moodCat } from '../../core/ui/cats.js';
import { icon } from '../../core/ui/icons.js';
import { setHtml, escapeHtml, fmtClock, plural, BOT_ICON } from '../../core/ui/html.js';

const SHARE_MS = 900;

export function createPhoneView(root, ctx) {
  root.classList.add('lt', 'lt-phone');
  root.innerHTML = `
    <div class="lt-play">
      <header class="lt-top"><div class="turn"><b data-r="turn"></b><span data-r="sub" class="muted"></span></div><span data-r="timer" class="lt-timer" hidden></span></header>
      <div data-r="others" class="others"></div>
      <div data-r="field" class="lt-field"><div data-r="grid" class="lt-grid"></div></div>
      <div data-r="info" class="info" role="status"></div>
      <section class="rack-area">
        <div class="hand-tools"><span data-r="count" class="rack-count"></span><button class="chip" data-do="take" type="button">Take back</button><button class="chip" data-do="clear" type="button">Clear grid</button><button class="chip" data-do="shuffle" type="button" aria-label="Shuffle">${icon('shuffle')}</button></div>
        <div data-r="rack" class="lt-rack"></div>
      </section>
      <footer class="actions"><button class="btn" data-do="swap" type="button">Swap 1 for 3</button><button class="btn primary" data-do="draw" type="button"></button></footer>
    </div>
    <div class="lt-over" data-scroll hidden></div>`;
  const $ = (r) => root.querySelector(`[data-r="${r}"]`);
  const btn = (d) => root.querySelector(`[data-do="${d}"]`);
  const playEl = root.querySelector('.lt-play');
  const overEl = root.querySelector('.lt-over');
  loadWords().catch(() => {}); // to mark words that aren't in the list

  let S = null;
  let meta = {};
  let game = null;
  let order = []; // ids as they lie in the rack
  let letters = new Map();
  let bad = new Set();
  let view = null; // the squares on screen: {x0, y0, cols, rows}
  let fresh = new Set();
  let message = null;
  let messageTimer = null;
  let shareTimer = null;
  let sentAt = 0;
  let lastId = null;
  const placer = createPlacer({ inside: (x, y) => Math.abs(x) <= EDGE && Math.abs(y) <= EDGE, onDown: (id) => { lastId = id; } });

  const busy = () => sentAt && Date.now() - sentAt < 2500;
  const loose = () => order.filter((id) => !placer.down.has(id));
  const layout = () => Object.fromEntries([...placer.down].map(([id, p]) => [id, [p.x, p.y]]));
  const nameOf = (pid) => (pid === S.you ? 'You' : S.players.find((p) => p.id === pid)?.name ?? 'Someone');

  function say(text, tone = 'err', ms = 5000) {
    message = { text, tone };
    clearTimeout(messageTimer);
    messageTimer = setTimeout(() => { message = null; renderInfo(); }, ms);
    renderInfo();
  }
  function share() {
    clearTimeout(shareTimer);
    shareTimer = setTimeout(() => S?.phase === 'play' && ctx.send({ type: 'layout', at: layout() }), SHARE_MS);
  }
  function changed() {
    bad = new Set();
    message = null;
    share();
    render();
  }

  // ---------------------------------------------------------------- the squares on screen

  /** Keep the crossword in view with room round it. The window only moves when it has to. */
  function frame() {
    const el = $('field');
    const W = el.clientWidth - 8;
    const H = el.clientHeight - 8;
    if (W < 50 || H < 50) return;
    const base = { cols: Math.max(5, Math.floor(W / 42)), rows: Math.max(4, Math.floor(H / 42)) };
    const b = bounds(placer.grid((id) => letters.get(id))) || { x0: 0, y0: 0, x1: 0, y1: 0 };
    const need = { x0: b.x0 - 1, y0: b.y0 - 1, x1: b.x1 + 1, y1: b.y1 + 1 };
    const holds = view && view.w === W && view.h === H && need.x0 >= view.x0 && need.y0 >= view.y0 && need.x1 < view.x0 + view.cols && need.y1 < view.y0 + view.rows;
    if (!holds) {
      // A square to spare while there's space for it, in the shape of the space there is.
      const wide = need.x1 - need.x0 + 1;
      const tall = need.y1 - need.y0 + 1;
      const spare = Math.min(W / (wide + 2), H / (tall + 2)) >= 28 ? 2 : 0;
      let cols = Math.max(base.cols, wide + spare);
      let rows = Math.max(base.rows, tall + spare);
      const cell = Math.min(W / cols, H / rows);
      cols = Math.max(cols, Math.floor(W / cell));
      rows = Math.max(rows, Math.floor(H / cell));
      view = { w: W, h: H, cols, rows, x0: Math.round((need.x0 + need.x1 - cols + 1) / 2), y0: Math.round((need.y0 + need.y1 - rows + 1) / 2) };
    }
    view.cell = Math.max(22, Math.min(46, Math.floor(Math.min(W / view.cols, H / view.rows))));
  }

  // ---------------------------------------------------------------- render

  function render() {
    if (!S) return;
    const over = S.phase === 'over';
    playEl.hidden = over;
    overEl.hidden = !over;
    if (over) return renderOver();
    const left = loose().length;
    $('turn').textContent = left ? 'Use all your tiles' : 'All used!';
    $('sub').textContent = S.lastLap ? 'Last lap: first to finish wins' : `${S.pile} left in the pile`;
    playEl.classList.toggle('must-act', !left);
    setHtml($('others'), S.players.filter((p) => p.id !== S.you).map((p) => `<div class="opp${!p.bot && !ctx.isOnline(p.id) ? ' offline' : ''}">${catImg(ctx.catOf?.(p.id), { cls: 'opp-cat', game: 'litter', fallback: p.bot ? BOT_ICON : '' })}${escapeHtml(p.name)}<span class="tag ${p.left ? '' : 'done'}">${p.left ? `${p.left} loose` : 'all used'}</span></div>`).join(''));
    // The tray keeps its height all game, so the squares don't jump under your finger.
    const lines = S.settings.hand > 15 ? 3 : 2;
    const inner = Math.min(root.clientWidth, 560) - 24;
    $('rack').style.setProperty('--tw', `${Math.max(26, Math.min(41, Math.floor((inner + 6) / Math.max(7, Math.ceil(left / lines))) - 7))}px`);
    $('rack').style.height = `${lines * 50 + 8}px`;
    setHtml($('rack'), loose().map((id) => letterTile(letters.get(id), { tag: 'button', id, cls: `${placer.sel === id ? 'sel' : ''} ${fresh.has(id) ? 'fresh new' : ''}` })).join('') || '<p class="muted">Every tile is in your crossword</p>');
    $('count').textContent = left ? plural(left, 'loose tile') : '';
    btn('take').hidden = !(placer.sel !== null && placer.down.has(placer.sel));
    btn('clear').hidden = !placer.down.size || !btn('take').hidden;
    btn('draw').textContent = S.lastLap ? 'Finish!' : S.players.length > 1 ? 'Everyone draws' : 'Draw a tile';
    btn('draw').disabled = busy();
    btn('swap').hidden = S.pile < 3;
    btn('swap').disabled = busy();
    renderInfo();
    renderTimer();
    renderGrid(); // last: it fits itself into what's left
  }

  function renderGrid() {
    frame();
    if (!view) return;
    const { x0, y0, cols, rows, cell } = view;
    const cur = placer.cursor;
    let html = '';
    for (let y = y0; y < y0 + rows; y++) {
      for (let x = x0; x < x0 + cols; x++) {
        const id = placer.idAt(x, y);
        const on = cur?.x === x && cur.y === y ? ` cur ${cur.dir}` : '';
        html += `<button class="lt-sq${on}" type="button" data-x="${x}" data-y="${y}" aria-label="${id === null ? 'Empty square' : letters.get(id)}">${id === null ? '' : letterTile(letters.get(id), { cls: `${placer.sel === id ? 'sel' : ''} ${bad.has(key(x, y)) ? 'wrong' : ''} ${lastId === id ? 'fresh' : ''}` })}</button>`;
      }
    }
    const g = $('grid');
    g.style.setProperty('--cell', `${cell}px`);
    g.style.gridTemplateColumns = `repeat(${cols}, ${cell}px)`;
    setHtml(g, html);
    lastId = null;
  }

  function renderInfo() {
    const hint = !placer.down.size && !placer.sel && !placer.cursor ? 'Tap a tile, then a square. Or tap a square first and then the letters in order.' : '';
    setHtml($('info'), message ? `<span class="${message.tone}">${escapeHtml(message.text)}</span>` : hint ? `<span class="note">${hint}</span>` : '');
  }
  function renderTimer() {
    const c = meta.clock;
    $('timer').hidden = !c || !S?.settings.timer;
    if ($('timer').hidden) return;
    const ms = Math.max(0, c.left - (Date.now() - c.at));
    $('timer').textContent = fmtClock(ms);
    $('timer').classList.toggle('low', ms <= 30000);
  }
  const clock = setInterval(renderTimer, 250);

  function renderOver() {
    const won = S.champions.includes(S.you);
    const solo = S.players.length === 1;
    const names = S.champions.map(nameOf);
    const ranked = S.players.slice().sort((a, b) => S.champions.includes(b.id) - S.champions.includes(a.id) || a.left - b.left);
    setHtml(overEl, `<div class="over-card lt-sheet">
      <div class="over-icon">${moodCat(ctx.catOf?.(S.you), won ? 'delighted' : 'disappointed', 'litter')}</div>
      <h2>${solo ? (S.timeUp ? 'Time’s up' : 'All done!') : names.length > 1 ? (won ? 'You tied for first!' : 'It’s a tie') : won ? 'You win!' : `${escapeHtml(names[0])} wins`}</h2>
      <p class="muted">${S.timeUp ? 'Time ran out. Fewest loose tiles wins.' : solo ? 'You used every last tile.' : `${won ? 'You were' : `${escapeHtml(names[0])} was`} first to use every tile.`}</p>
      ${ranked.map((p) => `<section class="lt-result${p.id === S.you ? ' me' : ''}"><h3>${catImg(ctx.catOf?.(p.id), { cls: 'opp-cat', game: 'litter', fallback: p.bot ? BOT_ICON : '' })}<span>${escapeHtml(nameOf(p.id))}</span><small>${p.left ? `${p.left} loose` : 'all used'}</small></h3>${miniGrid(p.grid)}</section>`).join('')}
    </div>`);
  }

  // ---------------------------------------------------------------- input

  async function send(action) {
    if (busy()) return;
    clearTimeout(shareTimer);
    sentAt = Date.now();
    render();
    if (!(await ctx.send(action))) { sentAt = 0; say('Not connected right now. Try again in a moment.'); render(); }
    setTimeout(() => { if (sentAt && Date.now() - sentAt >= 2400) { sentAt = 0; render(); } }, 2500);
  }
  function tapped(what) {
    if (!what) return;
    ctx.cue({ sound: what === 'put' ? 'snap' : 'pickup', haptic: 'tick' });
    fresh = new Set();
    if (what === 'put') changed(); else render();
  }

  root.addEventListener('click', (e) => {
    if (!S || S.phase !== 'play') return;
    const sq = e.target.closest('.lt-sq');
    if (sq) return tapped(placer.tapSquare(Number(sq.dataset.x), Number(sq.dataset.y)));
    const tile = e.target.closest('.lt-rack [data-tile]');
    if (tile) return tapped(placer.tapTile(tile.dataset.tile));
    switch (e.target.closest('[data-do]')?.dataset.do) {
      case 'take': placer.take(placer.sel); return tapped('put');
      case 'clear': {
        placer.clear();
        view = null;
        return tapped('put');
      }
      case 'shuffle':
        order = order.map((id) => [Math.random(), id]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
        return render();
      case 'swap':
        if (placer.sel === null) return say('Tap the tile you want to get rid of, then Swap.', 'note');
        return send({ type: 'swap', tile: placer.sel, at: layout() });
      case 'draw': {
        const grid = placer.grid((id) => letters.get(id));
        const why = wordsReady() || loose().length ? problem(grid, loose().length) : null;
        if (!why) return send({ type: 'draw', at: layout() });
        bad = new Set(why.bad.map(([x, y]) => key(x, y)));
        ctx.cue({ sound: 'invalid', haptic: 'double' });
        say(why.error);
        return renderGrid();
      }
    }
  });
  const onResize = () => { view = null; render(); };
  window.addEventListener('resize', onResize);

  return {
    update(v, m = {}) {
      const first = game !== `${v.gameNo}`;
      const had = new Set(order);
      S = v;
      meta = m;
      if (!m.sending) sentAt = 0;
      if (!v.hand) return;
      letters = new Map(v.hand.map((t) => [t.id, t.l]));
      if (first) {
        game = `${v.gameNo}`;
        placer.load(Object.entries(v.at || {}).map(([id, [x, y]]) => [id, { x, y }])); // a refresh in the middle
        order = v.hand.map((t) => t.id);
        view = null;
        bad = new Set();
        fresh = new Set();
        message = null;
        overEl.scrollTop = 0;
      } else {
        // New tiles go first, where you'll see them.
        const added = v.hand.map((t) => t.id).filter((id) => !had.has(id));
        order = [...added, ...order.filter((id) => letters.has(id))];
        if (added.length) {
          fresh = new Set(added);
          const e = v.lastEvent;
          if (e?.type === 'draw' && e.pid !== v.you) say(`${nameOf(e.pid)} used everything. You got ${letters.get(added[0])}.`, 'note', 3500);
        }
        placer.keepOnly(new Set(order));
      }
      render();
    },
    error(msg) { sentAt = 0; say(msg); render(); },
    destroy() {
      clearInterval(clock);
      clearTimeout(messageTimer);
      clearTimeout(shareTimer);
      window.removeEventListener('resize', onResize);
      root.innerHTML = '';
      root.classList.remove('lt', 'lt-phone');
    },
  };
}
