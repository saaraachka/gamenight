// Tessera on a phone: the whole table on top, your rack below. On your turn
// you edit a private copy of the board (drag, or tap a tile then tap where it
// goes), with Undo, Reset and Split; sets check themselves as you go, and
// nothing reaches the host until you tap Commit. Draw ends the turn. After a
// round: the places and the points.
// Adapted from the tile rummy repo's play/main.js.
//
// The shell gives us a root element and a context:
//   ctx.send(action) -> Promise<boolean>   ctx.cue({sound, haptic})
//   ctx.store                              ctx.isOnline(pid)

import * as WB from './workboard.js';
import { analyzeSet, meldPointsFromRack, INITIAL_MELD_POINTS } from './sets.js';
import { sortByColor, sortByNumber } from './tiles.js';
import { tileHtml, escapeHtml, BOT_ICON } from './tile-view.js';
import { editCue, ordinal } from './cues.js';
import { catImg, moodCat } from '../../core/ui/cats.js';
import { icon } from '../../core/ui/icons.js';
import { setHtml, fmtClock } from '../../core/ui/html.js';

const ORDER_KEY = 'tessera:rackOrder';
const HOLD_MS = 220; // board tiles: press and hold before they lift, so a swipe still scrolls
const RACK_SLOP = 10; // px a rack tile must move before it follows the finger
const SCROLL_SLOP = 8; // px a board touch may wander during the hold before it counts as a scroll
const SNAP_PX = 18;

export function createPhoneView(root, ctx) {
  root.classList.add('ts', 'ts-phone');
  root.innerHTML = `
    <div class="ts-play">
      <header class="ts-top">
        <div class="turn"><b data-r="turn"></b><span data-r="sub" class="muted"></span></div>
        <span data-r="timer" class="ts-timer" hidden></span>
        <span class="pool-pill" title="Tiles left to draw"><i></i><b data-r="pool">0</b></span>
      </header>
      <div data-r="others" class="others"></div>
      <div data-r="finished" class="finished-strip" hidden></div>
      <main data-r="board" class="board-area">
        <div data-r="sets" class="sets"></div>
        <div data-r="newSet" class="new-set">＋ New set: drop or tap here</div>
      </main>
      <div data-r="info" class="info" aria-live="polite"></div>
      <section data-r="rackArea" class="rack-area">
        <div class="rack-tools">
          <button data-r="sortColor" class="chip" type="button">By color</button>
          <button data-r="sortNumber" class="chip" type="button">By number</button>
          <span data-r="rackCount" class="muted rack-count"></span>
        </div>
        <div data-r="rack" class="rack"></div>
      </section>
      <footer class="actions">
        <button data-r="undo" class="btn" type="button">Undo</button>
        <button data-r="reset" class="btn" type="button">Reset</button>
        <button data-r="draw" class="btn" type="button">Draw</button>
        <button data-r="commit" class="btn primary" type="button">Commit</button>
      </footer>
    </div>
    <div class="ts-over" data-scroll hidden>
      <div class="over-card">
        <div data-r="overIcon" class="over-icon"></div>
        <h2 data-r="overTitle"></h2>
        <p data-r="overText" class="muted"></p>
        <ul data-r="overList" class="over-list"></ul>
      </div>
    </div>
    <div data-r="caret" class="caret" hidden></div>`;
  const $ = (r) => root.querySelector(`[data-r="${r}"]`);
  const play = root.querySelector('.ts-play');
  const over = root.querySelector('.ts-over');

  let S = null; // merged view: public table + my rack
  let meta = {};
  let work = null; // working board during my turn (workboard.js)
  let selected = null; // tile id
  let error = ''; // the host's answer to a rejected commit
  let pending = false; // a commit or draw is on its way
  let flash = '';
  let flashTimer = null;
  let drawArmed = false;
  let drawArmTimer = null;
  let prevRack = [];
  let order = ctx.store?.get(ORDER_KEY) || []; // my rack order (kept on this phone only)

  const isMyTurn = () => S?.phase === 'playing' && S.currentPlayerId === S.you;
  const nameOf = (pid) => (pid === S?.you ? 'You' : S?.players.find((p) => p.id === pid)?.name ?? '');
  const placeOfMe = () => { const i = (S?.finished || []).indexOf(S?.you); return i < 0 ? null : i + 1; };
  const medal = (place) => `<span class="medal m${place}">${ordinal(place)}</span>`;

  /** My rack in my chosen order; tiles I haven't placed yet go on the end. */
  function orderedRack() {
    const rack = S?.rack || [];
    const have = new Set(rack);
    const out = order.filter((id) => have.has(id));
    const seen = new Set(out);
    for (const id of rack) if (!seen.has(id)) out.push(id);
    return out;
  }
  function saveOrder(ids) {
    order = ids.slice();
    ctx.store?.set(ORDER_KEY, order);
  }

  const freshWork = () => WB.createWork({ board: S.board, rack: orderedRack(), turnNumber: S.turnNumber });
  const boardSets = () => (work ? work.sets : S.board.map((s) => s.tiles));
  const rackTiles = () => (work ? work.rack : orderedRack());
  const changed = () => work && WB.playedFromRack(work);
  const madeEdits = () => work && (WB.boardChanged(work) || WB.playedFromRack(work));

  function syncWork() {
    if (isMyTurn()) {
      if (!work || work.turnNumber !== S.turnNumber) {
        work = freshWork();
        error = '';
        selected = null;
        pending = false;
      }
    } else {
      work = null;
      if (selected && !(S.rack || []).includes(selected)) selected = null;
      pending = false;
    }
  }

  function locate(id) {
    if (work) return WB.locate(work, id);
    const sets = boardSets();
    for (let i = 0; i < sets.length; i++) {
      const j = sets[i].indexOf(id);
      if (j >= 0) return { zone: 'set', set: i, index: j };
    }
    const r = rackTiles().indexOf(id);
    return r >= 0 ? { zone: 'rack', index: r } : null;
  }

  function canDrag(id) {
    const loc = locate(id);
    if (!loc || pending || placeOfMe() != null) return false;
    return work ? true : loc.zone === 'rack';
  }

  /**
   * Move a tile. dest: {zone:'set', set, index} | {zone:'new'} | {zone:'rack', index}
   * On your turn anything goes except returning table tiles to the rack.
   * Otherwise only reordering the rack.
   */
  function moveTile(id, dest) {
    const from = locate(id);
    if (!from || !dest) return false;
    if (!work) {
      if (from.zone !== 'rack' || dest.zone !== 'rack') return false;
      const rack = orderedRack();
      let at = dest.index ?? rack.length;
      rack.splice(from.index, 1);
      if (at > from.index) at--;
      if (at === from.index) return false;
      rack.splice(Math.max(0, Math.min(at, rack.length)), 0, id);
      saveOrder(rack);
      return true;
    }
    const r = WB.moveTile(work, id, dest);
    if (!r.ok) {
      if (/can't go back/.test(r.reason)) notice(r.reason);
      return false;
    }
    error = '';
    drawArmed = false;
    if (dest.zone === 'rack' && from.zone === 'rack') saveOrder(work.rack);
    return true;
  }

  function moveWithCue(id, dest) {
    const before = boardSets().map((x) => x.slice());
    const moved = moveTile(id, dest);
    if (moved) ctx.cue(editCue(before, boardSets()));
    return moved;
  }

  function notice(text) {
    flash = text;
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => { flash = ''; render(); }, 2600);
    render();
  }

  async function send(action) {
    pending = true;
    selected = null;
    render();
    const ok = await ctx.send(action);
    if (!ok) {
      pending = false;
      notice('Not connected right now. Try again in a moment.');
    }
  }

  // ---------------------------------------------------------------- buttons

  function sortRack(fn) {
    if (!S) return;
    if (work) work.rack = fn(work.rack);
    saveOrder(fn(rackTiles()));
    ctx.cue({ haptic: 'tick' });
    render();
  }
  $('sortColor').addEventListener('click', () => sortRack(sortByColor));
  $('sortNumber').addEventListener('click', () => sortRack(sortByNumber));

  $('reset').addEventListener('click', () => {
    if (!isMyTurn() || pending) return;
    work = freshWork();
    error = '';
    selected = null;
    ctx.cue({ haptic: 'tick' });
    render();
  });

  $('undo').addEventListener('click', () => {
    if (!isMyTurn() || pending || !work) return;
    if (WB.undo(work)) {
      error = '';
      selected = null;
      ctx.cue({ sound: 'pickup', haptic: 'tick' });
    }
    render();
  });

  $('commit').addEventListener('click', () => {
    if (!isMyTurn() || pending || !changed()) return;
    saveOrder(work.rack);
    send({ type: 'commit', sets: WB.commitSets(work).sets });
  });

  $('draw').addEventListener('click', () => {
    if (!isMyTurn() || pending) return;
    // With changes on the board, the first tap only asks: drawing throws them away.
    if (madeEdits() && !drawArmed) {
      drawArmed = true;
      clearTimeout(drawArmTimer);
      drawArmTimer = setTimeout(() => { drawArmed = false; render(); }, 3000);
      return render();
    }
    drawArmed = false;
    send({ type: 'draw' });
  });

  // ---------------------------------------------------------------- drag & tap
  // Rack tiles: move ~10px and the tile follows. Board tiles: press and hold
  // until the tile lifts, then drag (a quick swipe just scrolls the board).
  // Mouse: drag straight away.

  let drag = null;
  let swallowNextClick = false;

  const onDown = (e) => {
    swallowNextClick = false;
    if (e.button > 0 || drag) return;
    const el = e.target.closest('.tile[data-id]');
    if (!el || !play.contains(el)) return;
    const onBoard = !!el.closest('.board-area');
    const needsHold = onBoard && e.pointerType !== 'mouse';
    drag = { id: el.dataset.id, el, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, pointerId: e.pointerId, active: false, ready: !needsHold, needsHold };
    if (needsHold) {
      const d = drag;
      d.holdTimer = setTimeout(() => {
        if (drag !== d || d.active || !canDrag(d.id)) return;
        d.ready = true;
        d.el.classList.add('lifted');
        ctx.cue({ haptic: 'tick' });
        highlightOrigin(d.id, true);
      }, HOLD_MS);
    }
  };
  root.addEventListener('pointerdown', onDown);

  const onTouchMove = (e) => {
    if (drag && (drag.active || (drag.ready && drag.needsHold))) e.preventDefault();
  };
  document.addEventListener('touchmove', onTouchMove, { passive: false });

  const onMove = (e) => {
    if (!drag || e.pointerId !== drag.pointerId) return;
    drag.x = e.clientX;
    drag.y = e.clientY;
    if (!drag.active) {
      const dist = Math.hypot(drag.x - drag.x0, drag.y - drag.y0);
      if (!drag.ready) { if (dist > SCROLL_SLOP) cancelPress(); return; }
      if (dist < (drag.needsHold ? 3 : RACK_SLOP)) return;
      if (!canDrag(drag.id)) return cancelPress();
      beginDrag();
    }
    e.preventDefault();
    moveGhost();
  };
  window.addEventListener('pointermove', onMove);

  function cancelPress() {
    if (!drag) return;
    clearTimeout(drag.holdTimer);
    drag.el.classList.remove('lifted');
    highlightOrigin(null);
    drag = null;
  }

  const onUp = (e) => {
    if (!drag || e.pointerId !== drag.pointerId) return;
    const d = drag;
    clearTimeout(d.holdTimer);
    const target = d.active ? hitTest(d.x, d.y) : null;
    drag = null;
    d.el.classList.remove('lifted');
    highlightOrigin(null);
    // render() replaces the tile, so the click that follows would land on the
    // set behind it and read as "put the selected tile here": swallow it.
    swallowNextClick = true;
    if (d.active) {
      endDrag(d);
      if (target && moveWithCue(d.id, target)) selected = null;
      render();
    } else {
      onTapTile(d.id);
    }
  };
  window.addEventListener('pointerup', onUp);
  const onCancel = () => {
    if (drag?.active) endDrag(drag);
    cancelPress();
    render();
  };
  window.addEventListener('pointercancel', onCancel);

  function beginDrag() {
    drag.active = true;
    drag.el.classList.remove('lifted');
    const r = drag.el.getBoundingClientRect();
    const ghost = drag.el.cloneNode(true);
    ghost.classList.remove('selected', 'drag-src', 'lifted');
    ghost.classList.add('ghost');
    ghost.style.setProperty('--tw', `${r.width}px`);
    root.appendChild(ghost);
    Object.assign(drag, { ghost, w: r.width, h: r.height });
    drag.el.classList.add('drag-src');
    highlightOrigin(drag.id, true);
    ctx.cue({ sound: 'pickup', haptic: 'tick' });
    autoScroll();
  }

  /** Outline the set a tile came from (while it's lifted, dragged or selected). */
  function highlightOrigin(id, on) {
    root.querySelectorAll('.set.origin-hint').forEach((el) => el.classList.remove('origin-hint'));
    if (!on || !work || !id) return;
    const key = work.origin[id];
    if (key) root.querySelectorAll(`.set[data-key="${key}"]`).forEach((el) => el.classList.add('origin-hint'));
  }

  function moveGhost() {
    // Float the tile above the finger so you can see where it's going.
    drag.ghost.style.left = `${drag.x - drag.w / 2}px`;
    drag.ghost.style.top = `${drag.y - drag.h * 1.15}px`;
    showTarget(hitTest(drag.x, drag.y));
  }

  function endDrag(d) {
    d.ghost?.remove();
    d.el.classList.remove('drag-src');
    showTarget(null);
  }

  function autoScroll() {
    if (!drag?.active) return;
    const area = $('board');
    const r = area.getBoundingClientRect();
    const edge = 48;
    if (drag.y > r.top && drag.y < r.top + edge) area.scrollTop -= 10;
    else if (drag.y < r.bottom && drag.y > r.bottom - edge) area.scrollTop += 10;
    requestAnimationFrame(autoScroll);
  }

  /** What would a drop at (x, y) do? Near-misses snap to the closest set; empty space puts the tile back. */
  function hitTest(x, y) {
    const py = y - (drag?.h ?? 0) * 0.6;
    const el = document.elementFromPoint(x, py) || document.elementFromPoint(x, y);
    if (!el || !root.contains(el)) return null;
    if (el.closest('[data-r="newSet"]')) return work ? { zone: 'new' } : null;
    if (el.closest('[data-r="rackArea"]')) return { zone: 'rack', index: insertIndex($('rack'), x, py), el: $('rack') };
    if (!work) return null;
    let setEl = el.closest('.set[data-set]');
    if (!setEl) {
      let best = Infinity;
      for (const cand of root.querySelectorAll('.sets .set[data-set]')) {
        const r = cand.getBoundingClientRect();
        const d = Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - py, 0, py - r.bottom));
        if (d <= SNAP_PX && d < best) { best = d; setEl = cand; }
      }
    }
    if (!setEl) return null;
    return { zone: 'set', set: Number(setEl.dataset.set), index: insertIndex(setEl, x, py), el: setEl };
  }

  function insertIndex(container, x, y) {
    const tiles = [...container.querySelectorAll(':scope > .tile:not(.hole)')];
    let best = 0;
    let bestD = Infinity;
    tiles.forEach((t, i) => {
      const r = t.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const d = (x - cx) ** 2 + ((y - cy) * 2) ** 2;
      if (d < bestD) { bestD = d; best = x > cx ? i + 1 : i; }
    });
    return best;
  }

  function showTarget(t) {
    root.querySelectorAll('.drop-target').forEach((el) => el.classList.remove('drop-target'));
    const caret = $('caret');
    if (!t) return (caret.hidden = true);
    if (t.zone === 'new') { $('newSet').classList.add('drop-target'); caret.hidden = true; return; }
    (t.zone === 'rack' ? $('rackArea') : t.el).classList.add('drop-target');
    const tiles = [...t.el.querySelectorAll(':scope > .tile:not(.hole)')];
    if (!tiles.length) return (caret.hidden = true);
    const ref = tiles[Math.min(t.index, tiles.length - 1)].getBoundingClientRect();
    const x = t.index >= tiles.length ? ref.right + 2 : ref.left - 4;
    Object.assign(caret.style, { left: `${x}px`, top: `${ref.top}px`, height: `${ref.height}px` });
    caret.hidden = false;
  }

  function onTapTile(id) {
    if (pending || !S) return;
    if (!selected) {
      if (canDrag(id)) { selected = id; ctx.cue({ sound: 'pickup', haptic: 'tick' }); }
    } else if (selected === id) {
      selected = null;
    } else {
      const loc = locate(id);
      if (loc) moveWithCue(selected, loc.zone === 'set' ? { zone: 'set', set: loc.set, index: loc.index } : { zone: 'rack', index: loc.index });
      selected = null;
    }
    render();
  }

  // Taps on empty space: a set's background appends, the "new set" strip
  // starts a set, the rack background sends the tile to the end of the rack.
  play.addEventListener('click', (e) => {
    if (swallowNextClick) { swallowNextClick = false; return; }
    if (e.target.closest('[data-act]')) return onInfoAct(e.target.closest('[data-act]').dataset.act);
    if (!selected || e.target.closest('.tile, button')) return;
    let dest = null;
    if (e.target.closest('[data-r="newSet"]')) dest = { zone: 'new' };
    else if (e.target.closest('.set[data-set]')) dest = { zone: 'set', set: Number(e.target.closest('.set').dataset.set) };
    else if (e.target.closest('[data-r="rackArea"]')) dest = { zone: 'rack' };
    if (!dest) return;
    moveWithCue(selected, dest);
    selected = null;
    render();
  });

  // A TV remote (core/ui/remote.js) presses tiles, sets and the strip directly.
  // Pressing a set puts the picked tile where it fits, so there's no aiming.
  play.addEventListener('gn:press', (e) => {
    swallowNextClick = false;
    const tile = e.target.closest('.tile[data-id]');
    if (tile) {
      e.preventDefault();
      return onTapTile(tile.dataset.id);
    }
    if (!selected || !work || !e.target.matches('.set[data-set], .new-set')) return;
    e.preventDefault();
    const id = selected;
    const wasRack = locate(id)?.zone === 'rack';
    const i = Number(e.target.dataset.set);
    const dest = e.target.matches('.new-set') ? { zone: 'new' } : { zone: 'set', set: i, index: WB.bestIndex(work.sets[i], id) };
    const after = wasRack ? work.rack[work.rack.indexOf(id) + 1] || work.rack.at(-2) : id;
    moveWithCue(id, dest);
    selected = null;
    render();
    // Back to the rack for the next tile.
    if (after) root.dispatchEvent(new CustomEvent('gn:focus', { bubbles: true, detail: `.tile[data-id="${after}"]` }));
  });

  function onInfoAct(act) {
    if (act === 'split' && work && selected) {
      const before = boardSets().map((x) => x.slice());
      if (WB.splitAt(work, selected)) { error = ''; ctx.cue(editCue(before, boardSets())); }
    }
    selected = null;
    render();
  }

  // ---------------------------------------------------------------- render

  function render() {
    if (!S || drag?.active) return; // never rebuild the DOM under a finger
    const done = S.phase === 'roundOver';
    play.hidden = done;
    over.hidden = !done;
    if (done) return renderOver();
    if (S.phase !== 'playing') return;
    const mine = isMyTurn();
    const myPlace = placeOfMe();
    play.classList.toggle('my-turn', mine);
    play.classList.toggle('must-act', mine && !pending);
    play.classList.toggle('finished', myPlace != null);

    const cur = S.currentPlayerId;
    const curBot = S.players.find((p) => p.id === cur)?.bot;
    const whose = curBot ? `${nameOf(cur)} is thinking…` : `${nameOf(cur)}'s turn`;
    $('turn').textContent = myPlace != null ? `You finished ${ordinal(myPlace)}!` : mine ? 'Your turn' : whose;
    let sub = myPlace != null ? `Watching · ${whose}`
      : mine ? (pending ? 'Checking with the table…' : S.hasMelded ? 'Play tiles, then Commit' : `First meld: ${INITIAL_MELD_POINTS}+ points from your rack`)
        : S.hasMelded ? 'You have melded' : `Your first meld needs ${INITIAL_MELD_POINTS}+ points`;
    if (S.settings.pendingTimer != null) sub += ` · timer changes next turn`;
    $('sub').textContent = sub;
    $('pool').textContent = S.poolCount;
    renderOthers();
    renderFinished();
    renderBoard();
    renderRack();
    renderInfo();

    $('commit').disabled = !mine || pending || !changed();
    $('reset').disabled = !mine || pending || !madeEdits();
    $('undo').disabled = !mine || pending || !work || !WB.canUndo(work);
    $('draw').disabled = !mine || pending;
    $('draw').textContent = drawArmed ? 'Undo & draw?' : S.poolCount ? 'Draw' : 'Pass';
    $('draw').classList.toggle('confirm', drawArmed);
    $('commit').textContent = pending ? 'Checking…' : 'Commit';
    renderTimer();
  }

  function renderOthers() {
    const n = S.players.length;
    const start = Math.max(0, S.players.findIndex((p) => p.id === S.you));
    const chips = [];
    for (let k = 1; k < n; k++) {
      const p = S.players[(start + k) % n];
      if (p.place) continue;
      const off = !p.bot && !ctx.isOnline(p.id) ? ' offline' : '';
      chips.push(`<div class="opp ${S.currentPlayerId === p.id ? 'acting' : ''}${off}">${catImg(ctx.catOf?.(p.id), { cls: 'opp-cat', game: 'tessera', fallback: p.bot ? BOT_ICON : '' })}${escapeHtml(p.name)} <span class="n">${p.tileCount}</span>${p.melded ? '' : '<span class="tag">no meld</span>'}</div>`);
    }
    setHtml($('others'), chips.join(''));
  }

  function renderFinished() {
    const el = $('finished');
    const done = S.finished || [];
    el.hidden = !done.length;
    setHtml(el, done.length ? `<span class="muted">Finished</span>${done.map((id, i) => `<span class="fin ${id === S.you ? 'me' : ''}">${medal(i + 1)}${escapeHtml(nameOf(id))}</span>`).join('')}` : '');
  }

  function renderBoard() {
    const sets = boardSets();
    const vw = Math.min(root.clientWidth || window.innerWidth, 600);
    $('board').style.setProperty('--tw', `${Math.max(28, Math.min(40, Math.floor((vw - 40) / 10.5)))}px`);
    if (!sets.length) {
      setHtml($('sets'), `<div class="board-empty">${work ? 'The table is empty. Drag tiles from your rack to the strip below to start a set.' : 'The table is empty.'}</div>`);
      return;
    }
    const originOf = work && selected ? work.origin[selected] : null;
    const last = new Set(S.lastPlay?.played ?? []);
    setHtml($('sets'), sets.map((ids, i) => {
      if (!work) return `<div class="set" data-set="${i}">${ids.map((id) => tileHtml(id, last.has(id) ? 'last' : '')).join('')}</div>`;
      const key = work.keys[i];
      const a = ids.length ? analyzeSet(ids) : { valid: true };
      const bad = ids.length > 0 && !a.valid;
      const tiles = ids.map((id) => {
        const from = WB.movedFrom(work, id);
        const cls = [work.origRack.has(id) ? 'mine' : '', selected === id ? 'selected' : '', from ? 'moved' : '', last.has(id) ? 'last' : ''].join(' ');
        const html = tileHtml(id, cls);
        return from ? html.replace(/<\/div>$/, `<i class="from-tag" aria-label="from set ${from}">${from}</i></div>`) : html;
      }).join('');
      // Faint holes where tiles left this set, so you can see what was taken.
      const holes = WB.holesFor(work, i).map((id) => tileHtml(id, 'hole', { attr: 'data-hole' })).join('');
      const tag = key === 'new' ? '' : `<span class="set-tag">${key}</span>`;
      const badge = bad ? `<span class="bad-badge" title="${escapeHtml(a.reason || '')}">!</span>` : '';
      const cls = ['set', bad ? 'invalid' : '', ids.length ? '' : 'empty-slot', originOf && key === originOf ? 'origin-hint' : ''].join(' ');
      return `<div class="${cls}" data-set="${i}" data-key="${key}">${tag}${badge}${tiles}${holes}</div>`;
    }).join(''));
  }

  function renderRack() {
    const rack = rackTiles();
    const vw = Math.min(root.clientWidth || window.innerWidth, 600);
    const perRow = rack.length > 21 ? 9 : rack.length > 14 ? 8 : 7; // shrink a little as the rack grows
    $('rackArea').style.setProperty('--tw', `${Math.max(32, Math.min(54, Math.floor((vw - 24 - 6 * (perRow - 1)) / perRow)))}px`);
    const fresh = new Set(prevRack.length && !work ? rack.filter((id) => !prevRack.includes(id)) : []);
    setHtml($('rack'), rack.length
      ? rack.map((id) => tileHtml(id, [selected === id ? 'selected' : '', fresh.has(id) ? 'fresh' : ''].join(' '))).join('')
      : placeOfMe() != null
        ? `<div class="rack-empty">You finished ${ordinal(placeOfMe())}! Watch the rest play out here.</div>`
        : '<div class="rack-empty">All your tiles are on the table. Commit to finish!</div>');
    $('rackCount').textContent = `${rack.length} tile${rack.length === 1 ? '' : 's'}`;
    if (!work) prevRack = rack.slice();
  }

  /** "Set B: Needs at least 3 tiles (+1 more)" for sets that are invalid right now. */
  function invalidSummary() {
    const bad = work.sets.map((ids, i) => ({ ids, i })).filter(({ ids }) => ids.length && !analyzeSet(ids).valid);
    if (!bad.length) return '';
    const key = work.keys[bad[0].i];
    const reason = analyzeSet(bad[0].ids).reason.replace(/^.*?: a set needs/, 'Needs').replace(/^.*?: groups need.*$/, 'Not a group or a run');
    return `${key === 'new' ? 'A new set' : `Set ${key}`}: ${reason}${bad.length > 1 ? ` (+${bad.length - 1} more)` : ''}`;
  }

  function renderInfo() {
    let html = '';
    if (error) html = `<div class="errors">${escapeHtml(error)}</div>`;
    else if (flash) html = `<div class="note">${escapeHtml(flash)}</div>`;
    else if (selected) {
      const loc = locate(selected);
      const canSplit = work && loc?.zone === 'set' && loc.index > 0;
      const from = work?.origin[selected];
      const where = !work ? 'Tap a spot in your rack to move it'
        : from ? (WB.movedFrom(work, selected) ? `From set ${from} · tap a spot to move it` : `In set ${from} · tap a spot to move it`)
          : 'From your rack · tap a spot to move it';
      html = `<div class="toolbar"><span class="note">${where}</span>${canSplit ? `<button class="chip" type="button" data-act="split">${icon('scissors')}Split here</button>` : ''}<button class="chip" type="button" data-act="cancel">Cancel</button></div>`;
    } else if (work && invalidSummary()) {
      html = `<div class="note bad-note">${escapeHtml(invalidSummary())}</div>`;
    } else if (work && !S.hasMelded) {
      const pts = meldPointsFromRack(work.sets, [...work.origRack]);
      const pct = Math.min(100, (pts / INITIAL_MELD_POINTS) * 100);
      html = `<div class="meld"><span>First meld <b>${pts}</b> / ${INITIAL_MELD_POINTS}</span><span class="meter ${pts >= INITIAL_MELD_POINTS ? 'ok' : ''}"><i style="width:${pct}%"></i></span></div>`;
    } else if (S.lastPlay && !madeEdits()) {
      const n = S.lastPlay.played.length;
      html = `<div class="note">Last play: <b>${escapeHtml(nameOf(S.lastPlay.playerId))}</b> added ${n} tile${n === 1 ? '' : 's'} (ringed in yellow)</div>`;
    }
    setHtml($('info'), html);
  }

  function renderTimer() {
    const el = $('timer');
    const c = meta.clock;
    if (!S || S.phase !== 'playing' || !c) return (el.hidden = true);
    const left = Math.max(0, c.left - (Date.now() - c.at));
    el.hidden = false;
    el.textContent = fmtClock(left);
    el.classList.toggle('low', left <= 10000 && isMyTurn());
  }
  const timerInterval = setInterval(renderTimer, 250);

  function renderOver() {
    work = null;
    prevRack = [];
    const r = S.result;
    if (!r) return;
    const placements = r.placements || [];
    const mine = placements.find((p) => p.id === S.you);
    const d = r.deltas?.[S.you] ?? 0;
    setHtml($('overIcon'), moodCat(ctx.catOf?.(S.you), mine?.place === 1 ? 'delighted' : 'disappointed', 'tessera'));
    $('overTitle').textContent = mine?.place === 1 ? 'You won the round!' : `You finished ${ordinal(mine?.place ?? placements.length)}`;
    $('overText').textContent = `${d > 0 ? '+' : ''}${d} points this round${mine?.place === 1 || !r.winnerId ? '' : ` · ${nameOf(r.winnerId)} took the points`}.`;
    const byId = Object.fromEntries(S.players.map((p) => [p.id, p]));
    setHtml($('overList'), placements.map((pl) => {
      const p = byId[pl.id];
      if (!p) return '';
      const dd = r.deltas?.[pl.id] ?? 0;
      const how = pl.how === 'out' ? 'went out' : `${pl.rackValue} left`;
      return `<li class="${pl.id === S.you ? 'me' : ''}">${medal(pl.place)}${p.bot ? BOT_ICON : ''}<span class="who">${escapeHtml(nameOf(pl.id))}<small>${how}</small></span><span class="right"><em class="${dd > 0 ? 'plus' : dd < 0 ? 'minus' : ''}">${dd > 0 ? '+' : ''}${dd}</em> · ${p.score} pts</span></li>`;
    }).join(''));
  }

  const onResize = () => render();
  window.addEventListener('resize', onResize);

  return {
    update(v, m = {}) {
      S = v;
      meta = m;
      if (m.sending) pending = true;
      syncWork();
      render();
    },
    error(msg) {
      pending = false;
      error = msg;
      ctx.cue({ sound: 'commitError', haptic: 'triple' });
      render();
      root.querySelectorAll('.set.invalid').forEach((el) => el.classList.add('flagged'));
    },
    destroy() {
      clearInterval(timerInterval);
      clearTimeout(flashTimer);
      clearTimeout(drawArmTimer);
      root.removeEventListener('pointerdown', onDown);
      document.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('resize', onResize);
      root.innerHTML = '';
      root.classList.remove('ts', 'ts-phone');
    },
  };
}
