// The TV remote, end to end: only arrow keys, Enter and Back, on a page the
// size of a Fire TV's (960x540) with a Fire TV user agent. No clicks or taps.
//   npm run build && npx vite preview --port 4173 &   then   node test/e2e/remote.e2e.cjs [game…]
// Walks the home screen, text fields, dialogs and Back, joins a room and opens
// the TV page, then plays each game (in parallel) by moving the focus to
// controls and pressing Enter.
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:4173/';
const OUT = process.env.SHOTS || '';
const UA = 'Mozilla/5.0 (Linux; Android 9; AFTKA Build/PS7633) AppleWebKit/537.36 (KHTML, like Gecko) Silk/120.4.1 like Chrome/120.0.6099.230 Safari/537.36';
const GAMES = process.argv.slice(2).length ? process.argv.slice(2) : ['durak', 'bigtwo', 'threerows', 'scopa', 'scala40', 'mahjong', 'tessera', 'kozel', 'whiskers', 'beadlock'];
const PLAY_MS = Number(process.env.PLAY_MS || 25000);
const assert = (ok, msg) => { if (!ok) throw new Error(msg); };

const focused = (page) => page.evaluate(() => {
  const e = document.activeElement;
  return e === document.body ? 'BODY' : `${e.id ? '#' + e.id : e.className}|${e.dataset.do || e.dataset.game || ''}|${e.textContent.trim().slice(0, 24)}`;
});
const settle = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

/** Move the focus to `sel` with arrow keys alone. */
async function go(page, sel, max = 60) {
  const seen = new Map();
  let trail = [];
  for (let n = 0; n < max; n++) {
    await settle(page);
    const step = await page.evaluate((s) => {
      const ok = (e) => e.getClientRects().length && !e.disabled;
      const ts = [...document.querySelectorAll(s)].filter(ok);
      const a = document.activeElement;
      if (!ts.length) return 'gone';
      if (ts.includes(a)) return 'there';
      if (a === document.body) return { k: ['ArrowDown'], id: 'body' };
      const r = a.getBoundingClientRect();
      const t = ts.map((e) => e.getBoundingClientRect()).sort((p, q) => Math.hypot(p.x - r.x, p.y - r.y) - Math.hypot(q.x - r.x, q.y - r.y))[0];
      const dx = t.x + t.width / 2 - r.x - r.width / 2;
      const dy = t.y + t.height / 2 - r.y - r.height / 2;
      const h = dx > 0 ? ['ArrowRight', 'ArrowLeft'] : ['ArrowLeft', 'ArrowRight'];
      const v = dy > 0 ? ['ArrowDown', 'ArrowUp'] : ['ArrowUp', 'ArrowDown'];
      const apart = t.top >= r.bottom - 14 || t.bottom <= r.top + 14;
      return { k: apart ? [v[0], h[0], h[1], v[1]] : [h[0], v[0], v[1], h[1]], id: `${Math.round(r.x)},${Math.round(r.y)}` };
    }, sel);
    if (step === 'there') return true;
    if (step === 'gone') return false;
    const c = seen.get(step.id) || 0;
    seen.set(step.id, c + 1);
    const k = step.k[c % step.k.length];
    trail.push(k.slice(5));
    await page.keyboard.press(k);
  }
  throw new Error(`can't reach ${sel} from the remote; at ${await focused(page)} after ${trail.join(' ')}`);
}
const ok = async (page, sel) => { if (!(await go(page, sel))) return false; await page.keyboard.press('Enter'); await settle(page); return true; };

async function open(browser, path, errors) {
  const ctx = await browser.newContext({ viewport: { width: 960, height: 540 }, userAgent: UA });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(BASE + path);
  return page;
}
const shot = (page, name) => OUT && page.screenshot({ path: `${OUT}remote-${name}.png` });

/** Show a game's tab on the game list, with the remote. */
async function tab(page, game) {
  for (const k of await page.$$eval('.screen:not([hidden]) [data-kind]', (l) => l.map((b) => b.dataset.kind))) {
    if (await page.$(`.screen:not([hidden]) .game-card[data-game="${game}"]`)) return;
    await ok(page, `.screen:not([hidden]) [data-kind="${k}"]`);
    await settle(page);
  }
}

async function shell(browser, errors) {
  const page = await open(browser, '?net=local', errors);
  await page.waitForSelector('#home:not([hidden])');
  await settle(page);
  const field = () => page.evaluate(() => ({ id: document.activeElement.id, ro: document.activeElement.readOnly, v: document.activeElement.value }));
  let f = await field();
  assert(f.id === 'nameInput' && f.ro, 'home should start on the empty name field, not yet typing: ' + JSON.stringify(f));
  await shot(page, 'home');
  await page.keyboard.press('Enter');
  f = await field();
  assert(f.id === 'nameInput' && !f.ro, 'OK should open the name field for typing');
  await page.keyboard.type('Sarah');
  await page.keyboard.press('Enter');
  await settle(page);
  assert(await page.inputValue('#nameInput') === 'Sarah' && (await field()).id !== 'nameInput', 'Enter should finish the name and move on');
  // The code field.
  assert(await ok(page, '#codeInput'), 'code field reachable');
  await page.keyboard.type('ab');
  await page.keyboard.press('Enter');
  assert(/4 letters/.test(await page.textContent('#homeError')), 'short code is refused');
  await page.keyboard.press('Enter');
  assert(!(await field()).ro, 'OK reopens the code field');
  for (let i = 0; i < 2; i++) await page.keyboard.press('Backspace');
  await page.keyboard.press('ArrowUp');
  assert((await field()).id !== 'codeInput', 'up leaves the field');
  // Cat picker, and Back returns to its button.
  await ok(page, '#catBtn');
  assert(await page.isVisible('#catSheet'), 'cat picker opens');
  await shot(page, 'cats');
  await ok(page, '#catRandom');
  await page.goBack().catch(() => {});
  await settle(page);
  assert(!(await page.isVisible('#catSheet')) && await page.isVisible('#home'), 'Back closes the picker and stays home');
  assert(/catBtn/.test(await focused(page)), 'focus returns to the cat button: ' + await focused(page));
  // Hub and back.
  await ok(page, '#soloBtn');
  assert(await page.isVisible('#hub'), 'hub opens');
  await shot(page, 'hub');
  await tab(page, 'whiskers');
  await go(page, '.game-card[data-game="whiskers"]');
  await page.goBack().catch(() => {});
  await settle(page);
  assert(await page.isVisible('#home'), 'Back from the hub goes home');
  // A room: every lobby page, the menu and the QR sheet.
  await ok(page, '#roomBtn');
  await page.waitForSelector('[data-do="choose"]');
  await settle(page);
  assert(/choose/.test(await focused(page)), 'room starts on Choose a game: ' + await focused(page));
  await shot(page, 'room');
  const code = await page.evaluate(() => window.__gn.view.code);
  await ok(page, '#codeChip');
  assert(await page.isVisible('#qrSheet'), 'QR opens');
  await page.keyboard.press('Escape');
  assert(!(await page.isVisible('#qrSheet')), 'Escape closes the QR');
  await page.goBack().catch(() => {});
  await settle(page);
  assert(await page.isVisible('#sheet') && await page.isVisible('#room'), 'Back in a room opens the menu, never leaves');
  await shot(page, 'menu');
  await go(page, '[data-m="end"]');
  await ok(page, '[data-m="how"]');
  assert(await page.isVisible('#howSheet'), 'rules open');
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowDown');
  assert(await page.evaluate(() => document.getElementById('howBody').scrollTop) > 100, 'Down scrolls the rules');
  await ok(page, '#howClose');
  await ok(page, '[data-do="choose"]');
  await tab(page, 'whiskers');
  await ok(page, '.game-card[data-game="whiskers"]');
  await page.waitForSelector('[data-do="start"]');
  await ok(page, '[data-do="bot"]');
  await ok(page, '[data-opt="stacking"]');
  await go(page, '[data-do="start"]');
  await shot(page, 'lobby');

  // The TV page joins the same room.
  const tv = await page.context().newPage();
  tv.on('pageerror', (e) => errors.push(String(e)));
  await tv.goto(BASE + 'tv/?net=local');
  await tv.waitForSelector('#enter:not([hidden])');
  await settle(tv);
  assert(/enterCode/.test(await focused(tv)), 'TV page starts on the code field: ' + await focused(tv));
  await tv.keyboard.press('Enter');
  await tv.keyboard.type(code);
  await tv.keyboard.press('Enter');
  await tv.waitForSelector('#lobby:not([hidden])');
  await shot(tv, 'tv-lobby');
  await page.bringToFront();
  await ok(page, '[data-do="start"]');
  await tv.waitForSelector('#game:not([hidden])');
  await tv.bringToFront();
  await tv.waitForTimeout(300);
  assert(await focused(tv) === 'BODY', 'no button focused during play');
  await tv.goBack().catch(() => {});
  assert(/roomBtn/.test(await focused(tv)), 'first Back offers Change room: ' + await focused(tv));
  await tv.goBack().catch(() => {});
  await tv.waitForSelector('#enter:not([hidden])');
  console.log('shell ok: home, text entry, cats, hub, room, menu, rules, lobby, TV page, Back');

  // Touch turns it off again.
  const p2 = await open(browser, '?net=local', errors);
  await p2.waitForSelector('#home:not([hidden])');
  await p2.mouse.click(5, 5);
  await p2.click('#nameInput');
  await p2.keyboard.type('Touch');
  assert(await p2.inputValue('#nameInput') === 'Touch' && !(await p2.evaluate(() => document.body.classList.contains('remote'))), 'mouse and touch work as before');
}

// ---------------------------------------------------------------- the games
// Each returns the selector to press next (or null to wait), reading only the DOM.

const A = '.game-root .actions ';
const NEXT = {
  durak: () => {
    const q = (s) => document.querySelector(s);
    const v = window.__gn.view.mine;
    const L = v.legal;
    for (const d of ['attack', 'defend', 'done']) if (q(`.dk-phone .actions [data-do="${d}"]:not(:disabled)`)) return `.actions [data-do="${d}"]`;
    const open = v.table.findIndex((x) => !x.d);
    const beats = Object.entries(L.defend || {}).find(([, t]) => (Array.isArray(t) ? t.length : 1));
    if (q('.dk-phone .hand .card.sel') && q('.card.target')) {
      const t = L.defend[q('.hand .card.sel').dataset.card];
      return `.table-cards .card.target[data-target="${Array.isArray(t) ? t[0] : open}"]`;
    }
    if (L.attack?.length && !v.table.length) return `.hand [data-card="${L.attack[0]}"]`;
    if (beats && v.pending?.kind === 'defend') return `.hand [data-card="${beats[0]}"]`;
    return L.canTake ? '.actions [data-do="take"]' : null;
  },
  bigtwo: () => {
    const q = (s) => document.querySelector(s);
    if (q('.b2-phone .actions [data-do="play"]:not(:disabled)')) return '.actions [data-do="play"]';
    if (!window.__gn.view.mine.legal.myTurn) return null;
    if (/Nothing in your hand/.test(q('.info').textContent)) return '.actions [data-do="pass"]';
    return '[data-r="hint"]';
  },
  // Two cards into the back row by hand, one taken back, then Suggest and lock in.
  threerows: () => {
    const q = (s) => document.querySelector(s);
    const v = window.__gn.view.mine;
    if (v.phase !== 'arrange' || v.set) return null;
    if (window.__hand !== v.handNo) { window.__hand = v.handNo; window.__k = 0; }
    const k = ++window.__k;
    if (k < 3) return '.tr-phone .hand .card:not(.sel)';
    if (k === 3) return '.tr-lbl[data-row="back"]';
    if (k === 4) return '.tr-row .card';
    if (k === 5) return '.actions [data-do="take"]';
    return q('.tr-phone .actions [data-do="set"]:not(:disabled)') ? '.actions [data-do="set"]' : '[data-r="suggest"]';
  },
  scopa: () => {
    const q = (s) => document.querySelector(s);
    if (!window.__gn.view.mine.legal.myTurn) return null;
    const opt = q('.sc-phone .options .opt:not(.on)');
    if (opt && !window.__tried) { window.__tried = 1; return '.options .opt:not(.on)'; }
    if (q('.sc-phone .actions [data-do="play"]:not(:disabled)')) return '.actions [data-do="play"]';
    window.__tried = 0;
    return '.sc-phone .hand .card';
  },
  mahjong: () => {
    const q = (s) => document.querySelector(s);
    for (const s of ['.btn.win', '.btn.call', '[data-do="pass"]', '[data-do="discard"]:not(:disabled)']) if (q('.mj-phone .actions ' + s)) return '.mj-phone .actions ' + s;
    return window.__gn.view.mine.legal.myTurn ? '[data-r="hint"]' : null;
  },
  kozel: () => {
    const q = (s) => document.querySelector(s);
    if (q('.kz-phone .kz-end.can') && !(window.__n = !window.__n)) return '.kz-end.can';
    for (const s of ['.actions .btn:not(:disabled)', '.must-act .hand .kz-tile.can']) if (q('.kz-phone ' + s)) return '.kz-phone ' + s;
    return null;
  },
  whiskers: () => {
    const q = (s) => document.querySelector(s);
    for (const s of ['.actions [data-color]:not(:disabled)', '.calls [data-do="catch"]', '.calls [data-do="arm"][aria-pressed="false"]', '.must-act .hand .wk-card.can', '.actions [data-do]:not(:disabled)']) if (q('.wk-phone ' + s)) return '.wk-phone ' + s;
    return null;
  },
  // A piece, a socket for it, take it back; then hints until it's solved.
  beadlock: () => {
    const q = (s) => document.querySelector(s);
    if (!q('.bl-hits [data-tile]')) return null;
    window.__k = (window.__k || 0) + 1;
    if (window.__k === 1) return '.bl-hits [data-tile]';
    if (window.__k === 2) return '.bl-hits [data-target]';
    if (window.__k === 3 && !q('.actions [data-do="undo"]').disabled) return '.actions [data-do="undo"]';
    return '.actions [data-do="hint"]';
  },
};

async function cardPlanner(game) {
  if (game === 'scala40') {
    const { analyzeMeld } = await import('../../src/games/scala40/melds.js');
    return async (page, did) => {
      const s = await page.evaluate(() => ({ v: window.__gn.view.mine, draw: !!document.querySelector('.s4-phone .actions [data-do="draw"]') }));
      const v = s.v;
      if (v.phase !== 'playing' || v.turn?.pid !== v.you) return false;
      if (s.draw) { await ok(page, '.actions [data-do="draw"]'); did.draw = (did.draw || 0) + 1; return true; }
      if (!v.turn.drawn) return false;
      const me = v.players.find((p) => p.id === v.you);
      const minRun = v.settings.rules === 'classic' ? 3 : 4;
      const melds = [];
      const H = v.hand;
      for (let a = 0; a < H.length; a++) for (let b = a + 1; b < H.length; b++) for (let c = b + 1; c < H.length; c++) {
        const try_ = (m) => { const r = analyzeMeld(m, { minRun }); if (r.ok) melds.push({ m, pts: r.meld.points }); };
        try_([H[a], H[b], H[c]]);
        for (let d = c + 1; d < H.length; d++) try_([H[a], H[b], H[c], H[d]]);
      }
      melds.sort((x, y) => y.pts - x.pts);
      const plan = []; const used = new Set(); let pts = 0;
      for (const x of melds) if (!x.m.some((c) => used.has(c)) && used.size + x.m.length < H.length) { plan.push(x.m); x.m.forEach((c) => used.add(c)); pts += x.pts; }
      const sel = (c) => `.hand .card[data-card="${c}"]`;
      if (me.opened || pts >= 40) for (const m of plan) {
        for (const c of m) await ok(page, sel(c));
        if (await ok(page, '.actions [data-do="meld"]')) did.meld = (did.meld || 0) + 1;
      }
      // Once open: put a card on a glowing meld.
      if (me.opened) for (const c of H.filter((x) => !used.has(x)).slice(0, -1)) {
        await ok(page, sel(c));
        if (await page.$('.melds .meld.target')) {
          await ok(page, '.melds .meld.target');
          if (await page.$('[data-do="choiceAdd"]')) await ok(page, '[data-do="choiceAdd"]');
          did.add = (did.add || 0) + 1;
          break;
        }
        await ok(page, `${sel(c)}.sel`);
      }
      for (const c of await page.$$eval('.hand .card', (l) => l.map((e) => e.dataset.card).reverse())) {
        await ok(page, sel(c));
        if (await page.$('.actions [data-do="discard"]')) { await ok(page, '.actions [data-do="discard"]'); did.discard = (did.discard || 0) + 1; break; }
        await ok(page, `${sel(c)}.sel`);
      }
      return true;
    };
  }
  const { findMove } = await import('../../src/games/tessera/bot.js');
  return async (page, did) => {
    const s = await page.evaluate(() => {
      const v = window.__gn.view; const g = v.room.game;
      return g.phase === 'playing' && g.currentPlayerId === v.mine.you && !v.sending ? { board: g.board.map((b) => b.tiles), rack: v.mine.rack, melded: v.mine.hasMelded, strict: g.settings.strictJokers, turn: g.turnNumber } : null;
    });
    if (!s) return false;
    const move = findMove({ board: s.board, rack: s.rack, hasMelded: s.melded, strictJokers: s.strict, budgetMs: 200 });
    const key = (t) => [...t].sort().join();
    let committed = false;
    if (move) {
      const have = s.board.map(key);
      for (const t of move.sets) {
        const i = have.indexOf(key(t));
        if (i >= 0) { have[i] = null; continue; }
        const at = (id) => `.sets .tile[data-id="${id}"], .rack .tile[data-id="${id}"]`;
        await ok(page, at(t[0]));
        await ok(page, '.new-set');
        const n = await page.$$eval('.sets .set[data-set]', (l) => l.length - 1);
        for (const id of t.slice(1)) { await ok(page, at(id)); await ok(page, `.sets .set[data-set="${n}"]`); did.toSet = (did.toSet || 0) + 1; }
      }
      if (await page.$('[data-r="commit"]:not(:disabled)')) { await ok(page, '[data-r="commit"]'); committed = true; }
    }
    if (!committed) await ok(page, '[data-r="draw"]');
    const res = await page.waitForFunction((t) => (window.__gn.view.room.game.turnNumber !== t || window.__gn.view.room.phase === 'over' ? 'moved' : document.querySelector('.info .errors')?.textContent), s.turn, { timeout: 8000 }).then((h) => h.jsonValue());
    assert(res === 'moved', 'tessera move refused: ' + res);
    did[committed ? 'commit' : 'draw'] = (did[committed ? 'commit' : 'draw'] || 0) + 1;
    return true;
  };
}

async function play(browser, game, errors) {
  const page = await open(browser, '?net=local&botspeed=0.05', errors);
  await page.waitForSelector('#home:not([hidden])');
  await ok(page, '#soloBtn');
  await tab(page, game);
  await ok(page, `.game-card[data-game="${game}"]`);
  await page.waitForSelector('[data-do="start"]:not(:disabled)');
  await settle(page);
  assert(/start/.test(await focused(page)), `${game}: lobby should start on Start, is on ${await focused(page)}`);
  if (await page.$('.toggle[data-opt]')) await ok(page, '.toggle[data-opt]');
  if (await page.$('.toggle[data-opt]')) await ok(page, '.toggle[data-opt]'); // and back
  await ok(page, '[data-do="start"]');
  await page.waitForSelector('.game-root');
  await page.waitForTimeout(400);
  assert(/^(card|tile|kz-tile|wk-card)/.test(await focused(page)), `${game}: the game should start on your hand, is on ${await focused(page)}`);
  await shot(page, `${game}-start`);
  // Every card in the hand can be reached (a long hand is two rows), and the
  // menu reached and closed with Back.
  const HAND = '[data-r="hand"] > *, .rack > *';
  const size = await page.$$eval(HAND, (l) => l.length);
  for (let i = 0; i < size; i++) {
    await page.evaluate(([s, n]) => document.querySelectorAll(s)[n]?.setAttribute('data-want', ''), [HAND, i]);
    await go(page, '[data-want]');
    await page.evaluate(() => document.querySelector('[data-want]')?.removeAttribute('data-want'));
  }
  await go(page, '#menuBtn');
  await page.keyboard.press('Enter');
  await page.goBack().catch(() => {});
  await settle(page);
  assert(await page.isVisible('#stage') && !(await page.isVisible('#sheet')), `${game}: Back closes the menu`);

  const did = {};
  const planner = NEXT[game] ? null : await cardPlanner(game);
  const t0 = Date.now();
  let shots = 0;
  while (Date.now() - t0 < PLAY_MS) {
    if (await page.isVisible('#overBar')) {
      await page.waitForTimeout(200);
      assert(/again|next/.test(await focused(page)), `${game}: results should start on the next game, is on ${await focused(page)}`);
      if (!did.rounds) await shot(page, `${game}-over`);
      await page.keyboard.press('Enter');
      did.rounds = (did.rounds || 0) + 1;
      await page.waitForTimeout(150);
      continue;
    }
    if (planner) { if (!(await planner(page, did))) await page.waitForTimeout(60); } else {
      const sel = await page.evaluate(NEXT[game]);
      if (!sel) { await page.waitForTimeout(40); continue; }
      const what = sel.replace(/="[^"]*\d[^"]*"/, '').replace(A, '').slice(-28);
      if (await ok(page, sel)) did[what] = (did[what] || 0) + 1;
    }
    if (shots < 1 && Date.now() - t0 > PLAY_MS * 0.3) { shots++; await shot(page, `${game}-play`); }
  }
  await settle(page);
  assert(await focused(page) !== 'BODY', `${game}: focus was lost`);
  assert(Object.values(did).reduce((a, b) => a + b, 0) >= 8, `${game}: too few moves ${JSON.stringify(did)}`);
  console.log(game, 'ok:', JSON.stringify(did));
  await page.context().close();
}

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const jobs = GAMES.map((g) => [g, () => play(browser, g, errors)]);
  if (!process.argv[2]) jobs.unshift(['shell', () => shell(browser, errors)]);
  let failed = 0;
  await Promise.all(jobs.map(([name, f]) => f().catch((e) => { failed++; console.error(`${name} FAILED:`, e.message.split('\n')[0]); })));
  console.log('page errors:', errors.length ? errors : 'none');
  await browser.close();
  process.exit(failed || errors.length ? 1 : 0);
})();
