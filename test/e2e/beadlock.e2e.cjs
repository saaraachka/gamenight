// Beadlock end to end over the offline transport, through the real UI.
//   npm run build && npx vite preview --port 4173 &   then   node test/e2e/beadlock.e2e.cjs
// Host phone + one more phone + TV on the dev bench race on one puzzle. The
// host places pieces by tapping (piece, Rotate/Flip, socket), Ana by dragging.
// Also: no way to add a bot, and a solo game with no other players.
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:4173/';
const OUT = process.env.SHOTS || '';
const assert = (ok, msg) => { if (!ok) throw new Error(msg); };

(async () => {
  const { LETTERS, locate, cellsAt, PIECES } = await import('../../src/games/beadlock/pieces.js');
  const { levelById } = await import('../../src/games/beadlock/levels.js');
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(BASE + 'dev.html?game=beadlock&phones=1');
  const frame = async (pred) => {
    for (let i = 0; i < 100; i++) {
      const f = page.frames().find(pred);
      if (f) return f;
      await page.waitForTimeout(100);
    }
    throw new Error('frame not found');
  };
  const host = await frame((f) => f.url().includes('slot=h'));
  const ana = await frame((f) => f.url().includes('slot=p0'));
  const tv = await frame((f) => f.url().includes('/tv/'));
  await ana.waitForFunction(() => window.__gn?.view?.status === 'joined', null, { timeout: 15000 });
  await host.waitForSelector('[data-do="start"]:not(:disabled)');
  assert(await host.locator('[data-do="bot"]').count() === 0, 'no Bot button in the room');
  assert(await host.locator('[data-opt="finish"]').count() === 2, 'race settings show with friends');
  if (OUT) await page.screenshot({ path: OUT + 'bl-lobby.png' });
  await host.click('[data-do="start"]');
  await ana.waitForSelector('.bl-phone .others .opp');
  await tv.waitForSelector('.bl-table .seat');
  await page.waitForTimeout(1900); // "Go!"
  assert(!(await host.isVisible('.actions [data-do="hint"]')), 'hints are off in a race');

  const level = levelById(await host.evaluate(() => window.__gn.view.room.game.level.id));
  const plan = [...level.loose].map((L) => { const i = LETTERS.indexOf(L); return [i, locate(i, [...level.solution].flatMap((c, j) => (c === L ? [j] : [])))]; });
  // Where things are on the canvas, from the (hidden) remote buttons' positions.
  const spot = (f, sel) => f.evaluate((s) => { const st = document.querySelector(s)?.style; const r = document.querySelector('.bl-phone canvas').getBoundingClientRect(); return st ? [r.x + parseFloat(st.left) + parseFloat(st.width) / 2, r.y + parseFloat(st.top) + parseFloat(st.height) / 2, parseFloat(st.width)] : null; }, sel);
  const at = async (f, x, y) => { const b = await (await f.frameElement()).boundingBox(); const k = b.width / await f.evaluate(() => innerWidth); return [b.x + x * k, b.y + y * k]; };
  const tap = async (f, sel) => { const [x, y] = await spot(f, sel); await page.mouse.click(...await at(f, x, y)); };
  const placed = (f, i) => f.evaluate((k) => window.__gn.view.mine.board[k], i);

  async function place(f, [i, [o, x, y]], how) {
    await tap(f, `.bl-hits [data-tile="${i}"]`);
    if (o >= 4) await f.click('.actions [data-do="flip"]');
    for (let k = 0; k < o % 4; k++) await f.click('.actions [data-do="turn"]');
    await page.waitForTimeout(250);
    const want = cellsAt(i, o, x, y).sort((a, b) => a - b).join();
    const right = async () => { await page.waitForTimeout(150); const p = await placed(f, i); return p && cellsAt(i, ...p).sort((a, b) => a - b).join() === want; };
    if (how === 'drag') {
      const { w, h } = PIECES[i].or[o];
      const cell = await spot(f, '.bl-hits [data-target]');
      const j = Number(await f.evaluate(() => document.querySelector('.bl-hits [data-target]').dataset.target));
      const cx = cell[0] + (x + w / 2 - ((j % 11) + 0.5)) * cell[2];
      const cy = cell[1] + (y + h / 2 - (Math.floor(j / 11) + 0.5)) * cell[2];
      const [sx, sy] = await spot(f, `.bl-hits [data-tile="${i}"]`);
      await page.mouse.move(...await at(f, sx, sy));
      await page.mouse.down();
      await page.mouse.move(...await at(f, cx + 12, cy + 4), { steps: 4 });
      await page.mouse.move(...await at(f, cx + 4, cy - 3));
      if (OUT) { await page.waitForTimeout(300); await page.screenshot({ path: OUT + 'bl-drag.png' }); }
      await page.mouse.up();
      return assert(await right() || await f.evaluate(() => window.__gn.view.mine.players.find((p) => p.id === window.__gn.view.you).result), 'dragging puts the piece where it was dropped');
    }
    for (const j of cellsAt(i, o, x, y)) {
      await tap(f, `.bl-hits [data-target="${j}"]`);
      if (await right() || await f.evaluate(() => window.__gn.view.mine.players.find((p) => p.id === window.__gn.view.you).result)) return;
      await f.click('.actions [data-do="undo"]');
      await page.waitForTimeout(100);
      await tap(f, `.bl-hits [data-tile="${i}"]`);
    }
    throw new Error(`could not tap piece ${i} into place`);
  }

  await place(host, plan[0], 'tap');
  await ana.waitForFunction(() => window.__gn.view.room.game.players[0].filled > 0, null, { timeout: 5000 });
  assert(await ana.evaluate(() => window.__gn.view.room.game.players.every((p) => p.board === null)), 'boards stay secret');
  console.log('host placed one by tapping; Ana sees', await ana.textContent('.others .opp:not(.me)'));
  if (OUT) await page.screenshot({ path: OUT + 'bl-race.png' });
  for (const p of plan) await place(ana, p, 'drag');
  await host.waitForFunction(() => window.__gn.view.room.game.players[1].result?.place === 1, null, { timeout: 5000 });
  await ana.waitForSelector('.bl-over:not([hidden])', { timeout: 5000 });
  console.log('Ana dragged the rest and sees:', JSON.stringify(await ana.textContent('.bl-over h2')));
  assert(await host.isVisible('.bl-play') && !(await host.isVisible('.bl-over')), 'the host can keep going');
  if (OUT) await page.screenshot({ path: OUT + 'bl-first.png' });
  for (const p of plan.slice(1)) await place(host, p, 'tap');
  await tv.waitForSelector('.bl-tv-over:not([hidden])', { timeout: 8000 });
  await host.waitForSelector('#overBar [data-do="again"]');
  console.log('over. TV:', JSON.stringify(await tv.textContent('.bl-tv-over h2')), 'host:', JSON.stringify(await host.textContent('.bl-over h2')));
  if (OUT) { await page.waitForTimeout(1500); await page.screenshot({ path: OUT + 'bl-over.png' }); }
  await host.click('[data-do="again"]');
  await ana.waitForFunction(() => window.__gn.view.room.game.puzzleNo === 2 && window.__gn.view.mine.board.every((x) => !x), null, { timeout: 5000 });
  assert(await ana.evaluate(() => window.__gn.view.room.game.level.id) !== level.id, 'next puzzle is a new one');
  console.log('next puzzle:', await ana.evaluate(() => window.__gn.view.room.game.level.name));

  // Alone.
  const solo = await (await browser.newContext({ viewport: { width: 390, height: 760 }, hasTouch: true })).newPage();
  solo.on('pageerror', (e) => errors.push(String(e)));
  await solo.goto(BASE + '?net=local');
  await solo.fill('#nameInput', 'Sarah');
  await solo.click('#soloBtn');
  await solo.click('[data-kind="puzzles"]');
  await solo.click('.game-card[data-game="beadlock"]');
  await solo.waitForSelector('[data-do="start"]');
  assert(await solo.locator('[data-do="bot"]').count() === 0, 'no Bot button alone');
  assert(await solo.evaluate(() => window.__gn.view.room.players.length) === 1, 'just you');
  await solo.click('[data-do="start"]');
  await solo.click('[data-do="picker"]');
  await solo.click('[data-pick="hard-3"]');
  await solo.waitForFunction(() => window.__gn.view.room.game.level.id === 'hard-3');
  for (let k = 0; k < 12 && await solo.evaluate(() => window.__gn.view.room.phase) === 'playing'; k++) { await solo.click('.actions [data-do="hint"]'); await solo.waitForTimeout(120); }
  await solo.click('[data-do="again"]');
  await solo.waitForFunction(() => window.__gn.view.room.game.level.id === 'hard-4', null, { timeout: 5000 });
  console.log('alone: hints finish Hard 3, Next puzzle is Hard 4');
  console.log('page errors:', errors.length ? errors : 'none');
  await browser.close();
  process.exit(errors.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
