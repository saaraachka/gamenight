// Beadlock on a phone: the board on top, your loose pieces under it. Drag a
// piece onto the board, or tap it and then tap a socket. The board here is the
// phone's own: it answers straight away and sends the host a copy after every
// change. In a race the others show as cats with their bead counts.
//
// The shell gives a root element and a context:
//   ctx.send(action) -> Promise<boolean>   ctx.cue({sound, haptic})
//   ctx.store   ctx.isOnline(pid)   ctx.catOf(pid)

import { W, H, N, LETTERS, PIECES, turned, flipped, cellsAt, locate, solve } from './pieces.js';
import { TIERS, LEVELS, levelById } from './levels.js';
import { lettersOf, solutionKey } from './engine.js';
import { INK, TINT, RAD, NECK, mix, lockedTint, boardSvg } from './art.js';
import { catImg, moodCat } from '../../core/ui/cats.js';
import { icon } from '../../core/ui/icons.js';
import { setHtml, escapeHtml, fmtClock, plural, confirmTwice } from '../../core/ui/html.js';

const ICONS = {
  turn: '<path d="M19 12a7 7 0 1 1-2.500-5.400L19 9M19 4v5h-5"/>',
  flip: '<path d="M12 3v18M8.500 7 3 17h5.500zM15.500 7 21 17h-5.500z"/>',
  hint: '<path d="M9 17c0-2-3-3.500-3-7a6 6 0 0 1 12 0c0 3.500-3 5-3 7zM10 21h4"/>',
  undo: '<path d="M8 5 4 9l4 4M4 9h10a5 5 0 0 1 0 10h-4"/>',
  clear: '<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>',
};
const ico = (k) => `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[k]}</svg>`;
const ORDINAL = ['', '1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'];
export const ordinal = (n) => ORDINAL[n] || `${n}th`;
export const fmtTime = (ms) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;

export function createPhoneView(root, ctx) {
  root.classList.add('bl', 'bl-phone');
  root.innerHTML = `
    <div class="bl-play">
      <header class="bl-top">
        <div class="turn"><b data-r="title"></b><span data-r="sub" class="muted"></span></div>
        <span data-r="timer" class="bl-timer" hidden></span>
        <button class="chip" data-r="topBtn"></button>
      </header>
      <div data-r="others" class="others"></div>
      <main data-r="area" class="bl-area">
        <canvas data-r="cv" role="img" aria-label="The board, 5 rows by 11 sockets, with your loose pieces"></canvas>
        <p data-r="info" class="info" aria-live="polite"></p>
        <div data-r="hits" class="bl-hits"></div>
      </main>
      <footer class="actions">
        <button class="btn accent" data-do="turn">${ico('turn')}<span>Rotate</span></button>
        <button class="btn accent" data-do="flip">${ico('flip')}<span>Flip</span></button>
        <button class="btn" data-do="hint">${ico('hint')}<span>Hint</span></button>
        <button class="btn" data-do="undo">${ico('undo')}<span>Undo</span></button>
        <button class="btn" data-do="clear">${ico('clear')}<span>Clear</span></button>
      </footer>
    </div>
    <div class="bl-picker" data-r="picker" data-scroll hidden></div>
    <div class="bl-over" data-scroll hidden><div class="over-card">
      <div data-r="overIcon" class="over-icon"></div>
      <h2 data-r="overTitle"></h2>
      <p data-r="overText" class="muted"></p>
      <div data-r="overBoard" class="over-board"></div>
      <ul data-r="overList" class="over-list"></ul>
    </div></div>`;
  const $ = (r) => root.querySelector(`[data-r="${r}"]`);
  const btn = (d) => root.querySelector(`.actions [data-do="${d}"]`);
  const play = root.querySelector('.bl-play');
  const over = root.querySelector('.bl-over');
  const cv = $('cv');
  const cx = cv.getContext('2d');
  const calm = matchMedia('(prefers-reduced-motion: reduce)');

  let S = null; // the latest view
  let meta = {};
  let level = null;
  let round = ''; // which puzzle the pieces below belong to
  let ps = []; // {i, o, at: [x, y] | null, fix} plus where it's drawn right now
  let sel = -1;
  let hist = [];
  let drag = null;
  let ghost = null; // {o, at} the dragged (or remote-aimed) piece would land on
  let wonAt = 0;
  let pickerOpen = false;
  let freeNote = '';
  let carriedOn = false;

  const meP = () => S?.players.find((p) => p.id === S.you);
  const solo = () => !S.race;
  const working = () => S?.phase === 'playing' && !!meP() && !meP().result && !wonAt;
  const byI = (i) => ps.find((p) => p.i === i);
  const box = (p, o = p.o) => PIECES[p.i].or[o];

  // ---------------------------------------------------------------- the board

  const occ = (skip) => {
    const g = [...level.start].map((c) => (c === '#' ? 99 : c === '.' ? -1 : LETTERS.indexOf(c)));
    for (const p of ps) if (p.at && !p.fix && p !== skip) for (const j of cellsAt(p.i, p.o, ...p.at)) g[j] = p.i;
    return g;
  };
  const fits = (i, o, at, g) => { const c = cellsAt(i, o, ...at); return !!c && c.every((j) => g[j] < 0); };
  const boardOut = () => Array.from({ length: 12 }, (_, i) => { const p = byI(i); return p?.at && !p.fix ? [p.o, ...p.at] : null; });

  /** The nearest legal place to a loose centre (in sockets), within reach. */
  function snapTo(p, [mx, my], o, reach) {
    const { w, h } = box(p, o);
    const g = occ(p);
    const bx = Math.round(mx - (w - 1) / 2);
    const by = Math.round(my - (h - 1) / 2);
    let best = null;
    let bd = reach;
    for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) {
      const at = [bx + a, by + b];
      const d = Math.hypot(at[0] + (w - 1) / 2 - mx, at[1] + (h - 1) / 2 - my);
      if (d < bd && fits(p.i, o, at, g)) { bd = d; best = at; }
    }
    return best;
  }
  /** A place for the piece that covers this socket, the most central one. */
  function placeOver(p, j) {
    const { cells, off } = box(p);
    const g = occ(p);
    let best = null;
    let bd = Infinity;
    cells.forEach(([a, b], k) => {
      const at = [(j % W) - a, Math.floor(j / W) - b];
      const d = Math.hypot(...off[k]);
      if (d < bd && fits(p.i, p.o, at, g)) { bd = d; best = at; }
    });
    return best;
  }

  /** Set up the pieces for a new puzzle, or take over the host's copy of ours. */
  function adopt(board) {
    const old = ps;
    ps = [];
    for (let i = 0; i < 12; i++) {
      const L = LETTERS[i];
      const loose = level.loose.includes(L);
      const locked = !loose && level.start.includes(L);
      if (!loose && !locked) continue;
      const p = { i, o: 0, at: null, fix: locked, ang: 0, fl: 1, z: 0, shake: 0 };
      if (locked) { const [o, x, y] = locate(i, [...level.start].flatMap((c, j) => (c === L ? [j] : []))); p.o = o; p.at = [x, y]; }
      else if (board?.[i]) { p.o = board[i][0]; p.at = board[i].slice(1); }
      const w = old.find((q) => q.i === i);
      if (w) { p.x = w.x; p.y = w.y; p.s = w.s; if (!p.at && !p.fix && !w.fix) p.o = w.o; }
      ps.push(p);
    }
    hist = []; sel = -1; drag = ghost = null;
    layout();
  }

  // ---------------------------------------------------------------- telling the host

  let inflight = false;
  let dirty = false;
  let sentAt = 0;
  let viaHint = false;
  async function push(hint = false) {
    viaHint ||= hint;
    if (inflight) { dirty = true; return; }
    inflight = true; dirty = false; sentAt = Date.now();
    const h = viaHint;
    viaHint = false;
    const ok = await ctx.send({ type: 'board', board: boardOut(), level: S.level.id, puzzleNo: S.puzzleNo, ...(h ? { hint: true } : {}) });
    inflight = false;
    if (!ok) { viaHint ||= h; say('Not connected right now. Your board is safe here.', 'err'); }
    if (dirty) push();
  }
  // A message can get lost on the way: compare now and then, and send it again.
  const resend = setInterval(() => {
    if (S?.phase !== 'playing' || !meP() || meP().result || inflight || Date.now() - sentAt < 2500) return;
    if (round === roundOf(S) && JSON.stringify(S.board) !== JSON.stringify(boardOut())) push();
  }, 1500);

  // ---------------------------------------------------------------- layout

  let B = { c: 30, x: 0, y: 0, w: 0, h: 0 };
  let T = {};
  let dpr = 1;
  let vw = 0;
  let vh = 0;
  let spr = {};
  let C = {};
  const PAD = 0.42;
  function layout() {
    const area = $('area');
    vw = area.clientWidth; vh = area.clientHeight; dpr = Math.min(3, devicePixelRatio || 1);
    if (!vw || !vh || !level) return;
    cv.width = Math.round(vw * dpr); cv.height = Math.round(vh * dpr);
    const css = getComputedStyle(root);
    const v = (k, d) => css.getPropertyValue(k).trim() || d;
    C = { panel: v('--card', '#fff'), well: v('--paper-2', '#F6EFE2'), info: v('--info', '#3F7FD6') };
    const tall = vh > vw * 0.62;
    if (tall) {
      const c = Math.min((Math.min(vw, 700) - 24) / (W + 2 * PAD), (vh * 0.47) / (H + 2 * PAD), 58);
      const w = c * (W + 2 * PAD); const h = c * (H + 2 * PAD);
      B = { c, w, h, x: (vw - w) / 2 + PAD * c, y: 10 + PAD * c, tall };
      T = { x: Math.max(10, (vw - Math.max(w, Math.min(vw - 20, 560))) / 2), y: h + 48 };
      T.w = vw - 2 * T.x; T.h = vh - T.y - 6;
    } else {
      const c = Math.min((vw * 0.6) / (W + 2 * PAD), (vh - 52) / (H + 2 * PAD), 58);
      const w = c * (W + 2 * PAD); const h = c * (H + 2 * PAD); const y = Math.max(8, (vh - h - 40) / 2);
      B = { c, w, h, x: 14 + PAD * c, y: y + PAD * c, tall };
      T = { x: w + 28, y: 4, w: vw - w - 40, h: vh - 8 };
    }
    // The tray: as few rows as keep the pieces a comfortable size, together under the board.
    const L = ps.filter((p) => !p.fix);
    const n = L.length;
    const big = B.c * 0.84;
    let best = -1;
    for (let r = 1; r <= n; r++) {
      const k = Math.ceil(n / r); const u = Math.min(big, T.w / k / 4.5, T.h / r / 4.5); const score = u >= big * 0.78 ? 1000 - r : u;
      if (score > best) { best = score; T.k = k; T.r = r; T.u = u; }
    }
    T.sw = Math.min(T.w / T.k, T.u * 6.4); T.sh = Math.min(T.h / T.r, T.u * 5.4);
    const x0 = T.x + T.w / 2; const y0 = T.y + (T.h - T.r * T.sh) * 0.4;
    L.forEach((p, j) => { const row = Math.floor(j / T.k); const k = Math.min(T.k, n - row * T.k); p.slot = [x0 + ((j % T.k) - (k - 1) / 2) * T.sw, y0 + (row + 0.5) * T.sh]; });
    Object.assign($('info').style, { left: `${B.x - PAD * B.c}px`, width: `${B.w}px`, top: `${B.y - PAD * B.c + B.h + 8}px` });
    for (const p of ps) if (p.x == null) [p.x, p.y, p.s] = goal(p);
    sprites();
    renderHits();
    wake();
  }
  const centre = (p, at = p.at, o = p.o) => { const { w, h } = box(p, o); return [B.x + (at[0] + w / 2) * B.c, B.y + (at[1] + h / 2) * B.c]; };
  const traySize = (p) => { const { w, h } = box(p); return Math.min(T.u, T.sw / (w + 0.35), T.sh / (h + 0.35)); };
  function goal(p) {
    if (drag?.p === p && drag.on) return [drag.x, drag.y - (drag.touch ? (box(p).h / 2) * B.c + (B.tall ? 30 : 8) : 0), B.c * 1.04];
    if (p.at) return [...centre(p), B.c];
    return [...p.slot, traySize(p)];
  }

  // ---------------------------------------------------------------- drawing

  function sprites() {
    const d = Math.ceil(B.c * 1.04 * dpr);
    const ball = ([face, shade]) => {
      const c = document.createElement('canvas'); c.width = c.height = d;
      const g = c.getContext('2d'); g.scale(d, d); g.translate(0.5, 0.5);
      const disc = (x, y, r, f) => { g.fillStyle = f; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
      disc(0, 0, RAD, shade); disc(-0.03, -0.045, RAD - 0.06, face); disc(-0.15, -0.17, 0.075, 'rgba(255,255,255,0.8)');
      return c;
    };
    spr = { full: TINT.map(ball), locked: TINT.map((t) => ball(lockedTint(t))) };
  }
  const beadsAt = (p) => {
    const c = Math.cos(p.ang); const n = Math.sin(p.ang);
    return box(p).off.map(([a, b]) => { const x = a * p.fl; return [p.x + (c * x - n * b) * p.s, p.y + (n * x + c * b) * p.s]; });
  };
  /** The piece's whole shape in one colour: outline, shadow, footprint. */
  function shape(i, q, s, colour, grow = 0, dy = 0) {
    cx.strokeStyle = cx.fillStyle = colour; cx.lineCap = 'butt'; cx.lineWidth = s * NECK + grow * 2;
    cx.beginPath();
    for (const [a, b] of PIECES[i].links) { cx.moveTo(q[a][0], q[a][1] + dy); cx.lineTo(q[b][0], q[b][1] + dy); }
    cx.stroke();
    cx.beginPath();
    for (const [x, y] of q) { cx.moveTo(x + s * RAD + grow, y + dy); cx.arc(x, y + dy, s * RAD + grow, 0, 7); }
    cx.fill();
  }
  /** Faint and see-through, so it's one path: overlaps must not add up. */
  function footprint(p) {
    const u = traySize(p); const q = box(p).off.map(([a, b]) => [p.slot[0] + a * u, p.slot[1] + b * u]); const n = u * NECK;
    cx.fillStyle = 'rgba(41,32,54,0.08)';
    cx.beginPath();
    for (const [a, b] of PIECES[p.i].links) cx.rect(Math.min(q[a][0], q[b][0]) - (q[a][0] === q[b][0] ? n / 2 : 0), Math.min(q[a][1], q[b][1]) - (q[a][1] === q[b][1] ? n / 2 : 0), Math.abs(q[a][0] - q[b][0]) || n, Math.abs(q[a][1] - q[b][1]) || n);
    for (const [x, y] of q) { cx.moveTo(x + u * RAD, y); cx.arc(x, y, u * RAD, 0, 7); }
    cx.fill();
  }
  function drawPiece(p, now) {
    const s = p.s; const q = beadsAt(p); const since = wonAt ? (now - wonAt) / 1000 : -1; const locked = p.fix && !wonAt;
    if (p.shake > now) { const d = Math.sin((p.shake - now) / 28) * 4; for (const c of q) c[0] += d; }
    const line = Math.max(1.4, s * 0.06);
    if (!p.fix && !p.at) shape(p.i, q, s, INK, line, 3 + p.z * 5);
    else if (p.z > 0.02) shape(p.i, q, s, INK, line, 8 * p.z);
    if (p.i === sel && !wonAt) shape(p.i, q, s, C.info, line + 3.5);
    shape(p.i, q, s, locked ? '#8D8698' : INK, line);
    const tint = locked ? lockedTint(TINT[p.i]) : TINT[p.i];
    cx.strokeStyle = tint[1]; cx.lineWidth = s * NECK; cx.lineCap = 'butt';
    cx.beginPath(); for (const [a, b] of PIECES[p.i].links) { cx.moveTo(...q[a]); cx.lineTo(...q[b]); } cx.stroke();
    for (const [x, y] of q) {
      let d = s;
      if (wonAt && !calm.matches) { const t = since - (Math.hypot(x - B.x - B.w / 2, y - B.y - B.h / 2) / B.c) * 0.06; if (t > 0 && t < 0.45) d *= 1 + 0.12 * Math.sin((t / 0.45) * Math.PI); }
      cx.drawImage((locked ? spr.locked : spr.full)[p.i], x - d / 2, y - d / 2, d, d);
    }
  }
  let raf = 0;
  let last = 0;
  const wake = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } };
  function frame(now) {
    raf = 0;
    if (!level || !vw) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000)); last = now;
    let busy = !!drag || (wonAt && now - wonAt < 1600);
    for (const p of ps) {
      const g = goal(p); const mine = drag?.p === p && drag.on; const k = calm.matches ? 1 : 1 - Math.exp(-dt * (mine ? 38 : 17));
      p.x += (g[0] - p.x) * k; p.y += (g[1] - p.y) * k; p.s += (g[2] - p.s) * k; p.ang -= p.ang * k; p.fl += (1 - p.fl) * k; p.z += ((mine ? 1 : 0) - p.z) * k;
      if (Math.abs(g[0] - p.x) + Math.abs(g[1] - p.y) > 0.3 || Math.abs(p.ang) > 0.004 || 1 - p.fl > 0.004 || Math.abs(g[2] - p.s) > 0.05 || p.shake > now || (p.z > 0.01 && !mine)) busy = true;
    }
    cx.setTransform(dpr, 0, 0, dpr, 0, 0);
    cx.clearRect(0, 0, vw, vh);
    // The board: a card with an ink outline and a solid shadow, like everything pressable here.
    const bx = B.x - PAD * B.c; const by = B.y - PAD * B.c; const r = Math.min(20, B.c * 0.6);
    const rr = (dy, f) => { cx.fillStyle = f; cx.beginPath(); cx.roundRect(bx, by + dy, B.w, B.h, r); cx.fill(); };
    rr(4, INK); rr(0, INK);
    cx.fillStyle = C.panel; cx.beginPath(); cx.roundRect(bx + 2, by + 2, B.w - 4, B.h - 4, r - 2); cx.fill();
    for (let j = 0; j < N; j++) {
      if (level.start[j] === '#') continue;
      const x = B.x + ((j % W) + 0.5) * B.c; const y = B.y + (Math.floor(j / W) + 0.5) * B.c;
      cx.fillStyle = C.well; cx.strokeStyle = 'rgba(41,32,54,0.28)'; cx.lineWidth = 1.5;
      cx.beginPath(); cx.arc(x, y, B.c * 0.33, 0, 7); cx.fill(); cx.stroke();
    }
    // Where a piece came from, faintly.
    for (const p of ps) if (!p.fix && !wonAt && (p.at || (drag?.p === p && drag.on))) footprint(p);
    const held = ghost && (drag?.p || byI(sel));
    if (held) {
      const [gx, gy] = centre(held, ghost); const q = box(held).off.map(([a, b]) => [gx + a * B.c, gy + b * B.c]);
      shape(held.i, q, B.c, INK, 1.5); shape(held.i, q, B.c, mix(TINT[held.i][0], '#FFFFFF', 0.55));
    }
    const top = drag?.on ? drag.p : null;
    for (const p of [...ps].sort((a, b) => (b.fix - a.fix) || ((a.i === sel) - (b.i === sel)))) if (p !== top) drawPiece(p, now);
    if (top) drawPiece(top, now);
    if (busy) raf = requestAnimationFrame(frame);
  }

  // ---------------------------------------------------------------- sounds: plastic on plastic

  let lastClack = 0;
  function clack(kind, i, { delay = 0, haptic = null } = {}) {
    const now = Date.now();
    if (kind === 'tap' && now - lastClack < 70) return;
    lastClack = now;
    ctx.cue({ sound: `bead:${kind}:${PIECES[i].n}:${Math.floor(Math.random() * 3)}`, delay, ...(haptic ? { haptic } : {}) });
  }

  // ---------------------------------------------------------------- moves

  let message = null;
  let messageTimer = null;
  function say(text, tone = 'note') {
    message = { text, tone };
    clearTimeout(messageTimer);
    messageTimer = setTimeout(() => { message = null; renderInfo(); }, 3600);
    renderInfo();
  }
  const shot = () => ps.map((p) => [p.at && [...p.at], p.o]);
  const remember = (s) => { hist.push(s); if (hist.length > 200) hist.shift(); };

  function changed({ hint = false } = {}) {
    if (occ().every((v) => v >= 0)) {
      wonAt = performance.now(); sel = -1; ghost = null; message = null;
      let t = 0.12;
      for (let k = 0; k < 9; k++) { clack(k % 3 ? 'lift' : 'rest', k, { delay: t }); t += 0.035 + Math.random() * 0.03; }
      if (solo()) solved();
      setTimeout(render, 1400);
    }
    push(hint);
    render();
    wake();
  }
  function turn(op) {
    const p = drag?.on ? drag.p : byI(sel);
    if (!p || p.fix || !working()) return;
    const o = op === 'turn' ? turned(p.o) : flipped(p.o);
    const spin = () => { if (op === 'turn') p.ang -= Math.PI / 2; else p.fl = -p.fl; p.o = o; };
    if (drag?.on) { clack(op, p.i); spin(); aim(); return wake(); }
    if (p.at) {
      const { w, h } = box(p);
      const at = snapTo(p, [p.at[0] + (w - 1) / 2, p.at[1] + (h - 1) / 2], o, 1.2);
      remember(shot()); clack(op, p.i); spin(); p.at = at;
      changed();
      if (!at) say('No room to turn there, so it’s back with your pieces.');
      return;
    }
    clack(op, p.i); spin(); ghost = null; render(); wake();
  }
  function aim() {
    const g = goal(drag.p);
    const m = [(g[0] - B.x) / B.c - 0.5, (g[1] - B.y) / B.c - 0.5];
    const was = `${ghost}`;
    ghost = snapTo(drag.p, m, drag.p.o, 0.95);
    if (ghost && `${ghost}` !== was) clack('tap', drag.p.i);
    drag.over = m[0] > -1 && m[0] < W && m[1] > -1 && m[1] < H;
  }
  function put(p, j) {
    const at = placeOver(p, j);
    if (!at) { ctx.cue({ haptic: 'double' }); return say('It doesn’t fit there.', 'err'); }
    remember(shot()); p.at = at; ghost = null; clack('place', p.i, { haptic: 'tick' });
    changed();
  }

  /** Always from the board as it stands; locked pieces are never touched. */
  function hint() {
    if (!working() || drag || !S.hintsOn) return;
    const mine = ps.filter((p) => p.at && !p.fix);
    const free = ps.filter((p) => !p.at).map((p) => p.i);
    const grid = occ();
    const end = Date.now() + 2500;
    const r = solve(grid, free, { ms: 1500, rng: level.id === 'free' ? Math.random : null });
    if (r.sols[0]) {
      const s = r.sols[0];
      const left = (f) => Math.min(...s.flatMap((v, j) => (v === f ? [j % W] : [])));
      const i = free.slice().sort((a, b) => left(a) - left(b))[0];
      const [o, x, y] = locate(i, s.flatMap((v, j) => (v === i ? [j] : [])));
      remember(shot());
      Object.assign(byI(i), { o, at: [x, y] }); sel = i;
      clack('place', i, { haptic: 'tick' });
      return changed({ hint: true });
    }
    if (!r.done) return say('Couldn’t work this one out. Try moving a piece.');
    // There's no way to finish from here: the fewest of your own pieces that have to come out.
    for (let k = 1; k <= mine.length && Date.now() < end; k++) {
      let out = null;
      (function pick(from, set) {
        if (out || Date.now() > end) return;
        if (set.length === k) {
          const g = grid.map((v) => (set.some((p) => p.i === v) ? -1 : v));
          if (solve(g, [...free, ...set.map((p) => p.i)], { ms: 400 }).sols[0]) out = set;
          return;
        }
        for (let j = from; j >= 0; j--) pick(j - 1, [...set, mine[j]]);
      })(mine.length - 1, []);
      if (out) {
        sel = out[0].i; out[0].shake = performance.now() + 500;
        render(); wake();
        return say(k === 1 ? 'No finish from here. The outlined piece has to come out.' : `No finish from here. ${k} pieces have to come out.`);
      }
    }
    say('No finish from here. Take a few pieces out.');
  }
  /** Plain dead ends, said as soon as they appear: a socket nothing can cover. */
  function dead() {
    if (drag?.on) return '';
    const g = occ(); const hit = new Set(); let stuck = false;
    for (const p of ps) {
      if (p.at) continue;
      let any = false;
      for (let o = 0; o < 8; o++) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (fits(p.i, o, [x, y], g)) { any = true; for (const j of cellsAt(p.i, o, x, y)) hit.add(j); }
      if (!any) stuck = true;
    }
    return stuck ? 'Dead end: a piece has nowhere left to go.' : g.some((v, j) => v < 0 && !hit.has(j)) ? 'Dead end: an open socket can’t be filled.' : '';
  }

  // ---------------------------------------------------------------- your own progress, when you play alone

  const doneMap = () => ctx.store?.get('beadlock:done', {}) || {};
  function solved() {
    if (level.id === 'free') {
      const found = ctx.store?.get('beadlock:free', []) || [];
      const k = solutionKey(lettersOf(level, boardOut()));
      const isNew = !found.includes(k);
      if (isNew) ctx.store?.set('beadlock:free', [...found, k]);
      const n = found.length + (isNew ? 1 : 0);
      freeNote = isNew ? `${plural(n, 'different solution')} found so far.` : 'You’ve found this one before.';
    } else ctx.store?.set('beadlock:done', { ...doneMap(), [level.id]: 1 });
  }
  function pick(id) { pickerOpen = false; ctx.send({ type: 'pick', level: id }); render(); }
  function renderPicker() {
    const el = $('picker');
    el.hidden = !pickerOpen;
    if (!pickerOpen) return;
    const done = doneMap();
    setHtml(el, `<div class="bl-pick-in"><div class="bl-pick-head"><h2>Puzzles</h2><button class="icon-btn" data-do="closePicker" aria-label="Close">${icon('close')}</button></div>${TIERS.map(([t, label, note]) => `<section><h3>${label}</h3><p class="muted">${note}</p><div class="bl-grid">${LEVELS.filter((l) => l.tier === t).map((l) => `<button class="press${done[l.id] ? ' done' : ''}${l.id === level.id ? ' cur' : ''}" data-id="${l.id}" data-pick="${l.id}" aria-label="${l.name}${done[l.id] ? ', solved' : ''}">${l.no}</button>`).join('')}</div></section>`).join('')}</div>`);
  }

  // ---------------------------------------------------------------- render

  function render() {
    if (!S || !level) return;
    // Our own finish shows for a moment before the results come up.
    const settling = wonAt && performance.now() - wonAt < 1350;
    const finished = S.phase === 'over' || !!meP()?.result;
    const done = finished && !settling;
    play.hidden = false;
    over.hidden = !done;
    if (done) { pickerOpen = false; renderOver(); }
    renderPicker();
    const left = ps.filter((p) => !p.at).length;
    $('title').textContent = level.name;
    $('sub').textContent = left ? `${plural(left, 'piece')} left` : 'Every socket filled';
    const tb = $('topBtn');
    const armed = tb.dataset.armed;
    if (!armed) {
      tb.hidden = !working() || (solo() && level.id === 'free');
      tb.dataset.do = solo() ? 'picker' : 'giveUp';
      tb.textContent = solo() ? 'Puzzles' : 'Give up';
    }
    renderOthers();
    renderInfo();
    btn('turn').disabled = btn('flip').disabled = sel < 0 || !working();
    btn('hint').hidden = !S.hintsOn;
    btn('hint').disabled = !working();
    btn('undo').disabled = !hist.length || !working();
    btn('clear').disabled = !working() || !ps.some((p) => p.at && !p.fix);
    renderHits();
    renderTimer();
  }
  function renderOthers() {
    const el = $('others');
    el.hidden = solo();
    if (solo()) return;
    setHtml(el, S.order.map((pid) => {
      const p = S.players.find((x) => x.id === pid);
      const me = pid === S.you;
      const r = p.result;
      const off = !me && !r && !ctx.isOnline(pid) ? ' offline' : '';
      const state = r?.place ? `<span class="tag done">${ordinal(r.place)}</span>` : r ? '<span class="tag">out</span>' : `<span class="bl-count">${p.filled}/${S.total}</span>`;
      return `<div class="opp${me ? ' me' : ''}${off}${r && !r.place ? ' out' : ''}">${catImg(ctx.catOf?.(pid), { cls: 'opp-cat', game: 'beadlock' })}${me ? 'You' : escapeHtml(p.name)} ${state}</div>`;
    }).join(''));
  }
  function renderInfo() {
    if (!S || !level) return;
    const el = $('info');
    if (wonAt || !working()) return setHtml(el, '');
    if (message) return setHtml(el, `<span class="${message.tone}">${escapeHtml(message.text)}</span>`);
    const d = dead();
    if (d) return setHtml(el, `<span class="err">${d}</span>`);
    setHtml(el, hist.length || ps.some((p) => p.at && !p.fix) ? '' : `<span class="note">${sel >= 0 ? 'Now tap a socket, or tap the piece again to turn it.' : 'Drag a piece on, or tap it and then a socket.'}</span>`);
  }
  function renderOver() {
    const me = meP();
    const r = me?.result;
    const waiting = S.phase !== 'over';
    const first = S.players.find((p) => p.result?.place === 1);
    const mood = r?.place === 1 || (solo() && r?.place) ? 'delighted' : r?.place ? 'smug' : 'disappointed';
    setHtml($('overIcon'), moodCat(ctx.catOf?.(S.you), mood, 'beadlock'));
    const who = first && (first.id === S.you ? 'You' : first.name);
    $('overTitle').textContent = solo()
      ? (r?.place ? (level.id === 'free' ? 'Board filled!' : 'Solved!') : 'Time’s up')
      : r?.place === 1 ? 'You solved it first!' : r?.place ? `You came ${ordinal(r.place)}!` : first ? `${who} solved it` : r?.out === 'time' ? 'Time’s up' : 'Nobody solved it';
    const hints = me?.hints ? ` with ${plural(me.hints, 'hint')}` : '';
    $('overText').textContent = r?.place
      ? `${level.name} in ${fmtTime(r.ms)}${hints}.${solo() && level.id === 'free' ? ` ${freeNote}` : ''}${waiting ? ' The others are still at it.' : ''}`
      : waiting ? 'You’re out of this one. The others are still at it.' : `${level.name}. You had ${me?.filled ?? 0} of ${S.total} beads down.`;
    setHtml($('overBoard'), boardSvg(lettersOf(level, boardOut()), { loose: r?.place ? LETTERS : level.loose, label: 'Your board' }));
    const rank = (p) => (p.result?.place || (p.result ? 100 : 50)) * 100 - p.filled;
    setHtml($('overList'), solo() ? '' : S.players.slice().sort((a, b) => rank(a) - rank(b)).map((p) => {
      const res = p.result;
      const txt = res?.place ? `${fmtTime(res.ms)}${p.hints ? ` · ${plural(p.hints, 'hint')}` : ''}` : res ? { gaveUp: 'gave up', left: 'left', time: 'out of time' }[res.out] : S.phase === 'over' ? `${p.filled} of ${S.total}` : `${p.filled} of ${S.total}…`;
      return `<li class="${p.id === S.you ? 'me' : ''}"><b class="rank">${res?.place || '–'}</b>${catImg(ctx.catOf?.(p.id), { cls: 'opp-cat', game: 'beadlock' })}<span class="nm">${p.id === S.you ? 'You' : escapeHtml(p.name)}</span><span class="right">${txt}</span></li>`;
    }).join(''));
  }
  function renderTimer() {
    const el = $('timer'); const c = meta.clock;
    if (!S || S.phase !== 'playing' || !c) return (el.hidden = true);
    const left = Math.max(0, c.left - (Date.now() - c.at));
    el.hidden = false;
    el.textContent = fmtClock(left);
    el.classList.toggle('low', left <= 15000);
  }
  const timerInterval = setInterval(renderTimer, 250);

  // ---------------------------------------------------------------- the TV remote
  // Real buttons over the pieces and sockets, there only while a remote is in
  // use (beadlock.css). With a piece picked, every open socket is a place to put it.

  function renderHits() {
    const el = $('hits');
    if (!S || !level || !vw || !working()) return setHtml(el, '');
    const at = (x, y, w, h) => `left:${x.toFixed(1)}px;top:${y.toFixed(1)}px;width:${w.toFixed(1)}px;height:${h.toFixed(1)}px`;
    let html = '';
    for (const p of ps) if (!p.at && !p.fix && p.slot) html += `<button class="tile-hit" data-tile="${p.i}" style="${at(p.slot[0] - T.sw / 2 + 5, p.slot[1] - T.sh / 2 + 5, T.sw - 10, T.sh - 10)}" aria-label="${PIECES[p.i].name} piece"></button>`;
    const g = occ();
    for (let j = 0; j < N; j++) {
      const mine = g[j] >= 0 && g[j] < 12 && !byI(g[j])?.fix;
      if (mine || (g[j] < 0 && sel >= 0)) html += `<button data-target="${j}" class="cell" style="${at(B.x + (j % W) * B.c, B.y + Math.floor(j / W) * B.c, B.c, B.c)}" aria-label="Row ${Math.floor(j / W) + 1}, socket ${(j % W) + 1}${mine ? `, ${PIECES[g[j]].name} piece` : ''}"></button>`;
    }
    setHtml(el, html);
  }
  $('hits').addEventListener('focusin', (e) => {
    const j = e.target.dataset.target;
    const p = byI(sel);
    ghost = j !== undefined && p && occ()[j] < 0 ? placeOver(p, Number(j)) : null;
    wake();
  });
  $('hits').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.tile !== undefined) return tapPiece(byI(Number(b.dataset.tile)));
    const j = Number(b.dataset.target);
    const p = byI(occ()[j]);
    if (p) tapPiece(p); else if (byI(sel)) put(byI(sel), j);
  });

  // ---------------------------------------------------------------- touch

  function tapPiece(p) {
    if (sel === p.i) return turn('turn');
    sel = p.i; ghost = null;
    clack('rest', p.i, { haptic: 'tick' });
    render(); wake();
  }
  function hitAt(x, y) {
    let best = null; let bd = B.c * 0.6;
    for (const p of ps) if (p.at) for (const j of cellsAt(p.i, p.o, ...p.at)) { const d = Math.hypot(B.x + ((j % W) + 0.5) * B.c - x, B.y + (Math.floor(j / W) + 0.5) * B.c - y); if (d < bd) { bd = d; best = p; } }
    return best || ps.find((p) => !p.at && !p.fix && Math.abs(x - p.slot[0]) < T.sw / 2 && Math.abs(y - p.slot[1]) < T.sh / 2);
  }
  const xy = (e) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  cv.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (!working()) return;
    if (drag) { if (e.pointerId !== drag.id && drag.on) turn('turn'); return; }
    if (e.button) return;
    const [x, y] = xy(e);
    const p = hitAt(x, y);
    if (!p) {
      const a = Math.floor((x - B.x) / B.c); const b = Math.floor((y - B.y) / B.c);
      if (byI(sel) && a >= 0 && a < W && b >= 0 && b < H && occ()[b * W + a] < 0) return put(byI(sel), b * W + a);
      sel = -1;
      return render(), wake();
    }
    if (p.fix) { p.shake = performance.now() + 260; say('That one’s locked in place.'); return wake(); }
    try { cv.setPointerCapture(e.pointerId); } catch {}
    drag = { p, id: e.pointerId, x, y, x0: x, y0: y, touch: e.pointerType !== 'mouse', on: false, from: p.at, o0: p.o, was: shot() };
  });
  cv.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    [drag.x, drag.y] = xy(e);
    if (!drag.on && Math.hypot(drag.x - drag.x0, drag.y - drag.y0) > 7) { drag.on = true; clack('lift', drag.p.i, { haptic: 'tick' }); sel = drag.p.i; drag.p.at = null; render(); }
    if (drag.on) { aim(); wake(); }
  });
  function drop(e, cancel) {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag; const p = d.p; const g = ghost;
    drag = null;
    if (!d.on) { if (!cancel) tapPiece(p); return; }
    ghost = null;
    if (cancel || (!g && d.over && d.from)) { p.at = d.from; p.o = d.o0; clack('rest', p.i); return render(), wake(); }
    p.at = g;
    clack(g ? 'place' : 'rest', p.i, g ? { haptic: 'tick' } : {});
    if ((g || d.from) && !(g && `${g}` === `${d.from}` && p.o === d.o0)) { remember(d.was); return changed(); }
    render(); wake();
  }
  cv.addEventListener('pointerup', (e) => drop(e));
  cv.addEventListener('pointercancel', (e) => drop(e, true));
  cv.addEventListener('contextmenu', (e) => e.preventDefault());

  root.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || b.disabled || !S) return;
    if (b.dataset.pick) return pick(b.dataset.pick);
    switch (b.dataset.do) {
      case 'turn': case 'flip': return turn(b.dataset.do);
      case 'hint': return hint();
      case 'undo': { const h = hist.pop(); if (!h) return; ps.forEach((p, k) => { p.at = h[k][0]; p.o = h[k][1]; }); clack('rest', 0); return changed(); }
      case 'clear': remember(shot()); for (const p of ps) if (!p.fix) p.at = null; sel = -1; clack('lift', 0); return changed();
      case 'picker': pickerOpen = true; return render();
      case 'closePicker': pickerOpen = false; return render();
      case 'giveUp': if (confirmTwice(b, 'Sure?')) ctx.send({ type: 'giveUp' });
    }
  });
  const onKey = (e) => {
    if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || !working() || e.target.matches?.('input')) return;
    if (e.key === 'r') turn('turn'); else if (e.key === 'f') turn('flip');
  };
  window.addEventListener('keydown', onKey);
  const ro = new ResizeObserver(() => layout());
  ro.observe($('area'));

  const roundOf = (v) => `${v.puzzleNo}:${v.level.id}`;
  return {
    update(v, m = {}) {
      const isNew = !S || roundOf(v) !== round;
      S = v; meta = m;
      if (isNew) {
        round = roundOf(v); level = levelById(v.level.id); wonAt = 0; message = null; freeNote = '';
        adopt(v.board);
        if (v.phase === 'playing' && occ().every((x) => x >= 0)) wonAt = 1;
        // Alone, carry on from the first challenge of this set you haven't solved.
        if (!v.race && v.phase === 'playing' && level.no && !v.board?.some(Boolean) && doneMap()[level.id] && !carriedOn) {
          const next = LEVELS.find((l) => l.tier === level.tier && !doneMap()[l.id]);
          carriedOn = true;
          if (next) return void ctx.send({ type: 'pick', level: next.id });
        }
        carriedOn = true;
      }
      // Whatever we were holding goes back when the puzzle stops under us.
      if (drag && (v.phase === 'over' || v.players.find((p) => p.id === v.you)?.result)) { drag.p.at = drag.from; drag = ghost = null; }
      render(); wake();
    },
    error(msg) {
      if (S) adopt(S.board);
      wonAt = 0;
      say(msg, 'err');
      render();
    },
    destroy() {
      clearInterval(timerInterval); clearInterval(resend); clearTimeout(messageTimer); cancelAnimationFrame(raf); raf = -1;
      ro.disconnect();
      window.removeEventListener('keydown', onKey);
      root.innerHTML = '';
      root.classList.remove('bl', 'bl-phone');
    },
  };
}
