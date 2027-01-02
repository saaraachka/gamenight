// The word games end to end over the offline transport, through the real UI.
//   npm run build && npx vite preview --port 4173 &   then   node test/e2e/words.e2e.cjs
// The tabs on the game list, then each game with a host, a second phone, a bot
// and a TV, played by tapping.
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:4173/';
const OUT = process.env.SHOTS || '';
const assert = (ok, msg) => { if (!ok) throw new Error(msg); };

(async () => {
  const { loadWords, wordsFrom } = await import('../../src/core/words/index.js');
  const { solve } = await import('../../src/games/litter/bot.js');
  const { chooseBotAction } = await import('../../src/games/crosspatch/bot.js');
  await loadWords();
  const browser = await chromium.launch();
  const errors = [];
  const ctx = await browser.newContext({ serviceWorkers: 'block', hasTouch: true });
  const open = async (path, w = 390, h = 760) => {
    const p = await ctx.newPage();
    await p.setViewportSize({ width: w, height: h });
    p.on('pageerror', (e) => errors.push(String(e)));
    await p.goto(BASE + path);
    return p;
  };
  const shot = (p, n) => OUT && p.screenshot({ path: `${OUT}w-${n}.png` });
  const mine = (p) => p.evaluate(() => window.__gn.view.mine);

  // ---------------------------------------------------------------- tabs
  const hub = await open('?net=local&slot=hub', 360, 700);
  await hub.click('#soloBtn');
  const tabs = await hub.$$eval('#hubGrid [role="tab"]', (l) => l.map((b) => b.textContent));
  console.log('tabs:', tabs.join(', '));
  assert(tabs.join() === 'Cards,Tiles,Words,Party,Puzzles', 'five tabs');
  assert(await hub.$eval('.kind-tabs', (e) => e.scrollWidth <= e.clientWidth), 'tabs fit a small phone');
  for (const k of ['cards', 'tiles', 'words', 'party', 'puzzles']) {
    await hub.click(`#hubGrid [data-kind="${k}"]`);
    assert(await hub.$eval('#hubGrid [aria-selected="true"]', (b) => b.dataset.kind) === k, `${k} opens`);
    await hub.waitForTimeout(350);
    await shot(hub, `tab-${k}`);
  }
  await hub.reload();
  await hub.click('#soloBtn');
  assert(await hub.$eval('#hubGrid [aria-selected="true"]', (b) => b.dataset.kind) === 'puzzles', 'remembers the tab');
  const swipe = (dx) => hub.evaluate((d) => {
    const el = document.querySelector('#hub .home-scroll');
    const t = (x) => new Touch({ identifier: 1, target: el, clientX: x, clientY: 400 });
    el.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, touches: [t(200)], changedTouches: [t(200)] }));
    el.dispatchEvent(new TouchEvent('touchend', { bubbles: true, touches: [], changedTouches: [t(200 + d)] }));
  }, dx);
  await swipe(120);
  await swipe(120);
  assert(await hub.$eval('#hubGrid [aria-selected="true"]', (b) => b.dataset.kind) === 'words', 'swiping changes tab');
  await hub.click('.game-card[data-game="anagrams"]');
  await hub.waitForSelector('[data-do="start"]:not(:disabled)');
  await hub.close();

  // A room's list has the same tabs.
  const rm = await open('?net=local&slot=rm');
  await rm.fill('#nameInput', 'Sam');
  await rm.click('#roomBtn');
  await rm.click('[data-do="choose"]');
  await rm.click('#lobby [data-kind="words"]');
  await rm.waitForTimeout(350);
  await shot(rm, 'room-tabs');
  await rm.click('#lobby .game-card[data-game="litter"]');
  await rm.waitForTimeout(300);
  await shot(rm, 'lobby');
  await rm.close();

  async function table(game, bots = 1, speed = '0.1') {
    const code = Array.from({ length: 4 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[Math.floor(Math.random() * 24)]).join('');
    const host = await open(`?net=local&slot=h${game}&host=${game}&name=Sam&code=${code}&botspeed=${speed}`);
    await host.waitForSelector('[data-do="bot"]');
    const ana = await open(`?net=local&slot=p${game}&join=${code}&name=Ana&autojoin=1`, 360, 640);
    await ana.waitForFunction(() => window.__gn?.view?.status === 'joined');
    const tv = await open(`tv/?net=local&room=${code}`, 1280, 720);
    await host.bringToFront();
    for (let i = 0; i < bots; i++) await host.click('[data-do="bot"]');
    return { host, ana, tv, done: () => Promise.all([host, ana, tv].map((p) => p.close())) };
  }

  // ---------------------------------------------------------------- Anagrams
  {
    const { host, ana, tv, done } = await table('anagrams', 2, '0.6');
    await host.click('[data-opt="time"][data-i="0"]');
    await host.click('[data-opt="rounds"][data-i="1"]');
    await host.click('[data-do="start"]');
    await ana.bringToFront();
    await ana.waitForSelector('.an-ready:not([hidden])');
    await ana.waitForTimeout(700);
    await shot(ana, 'an-ready');
    await ana.waitForSelector('.an-ready', { state: 'hidden', timeout: 9000 });
    await ana.waitForTimeout(1900);
    const letters = (await mine(ana)).letters;
    const type = async (w) => {
      const used = [];
      for (const l of w.toUpperCase()) { const i = letters.findIndex((x, k) => x === l && !used.includes(k)); used.push(i); await ana.click(`.an-letters [data-tile="${i}"]`); }
    };
    const words = wordsFrom(letters);
    await type(words[0]);
    await shot(ana, 'an-word');
    await ana.click('[data-do="enter"]');
    for (const w of words.slice(-4)) { await type(w); await ana.click('[data-do="enter"]'); }
    await type(words.at(-1));
    await ana.click('[data-do="enter"]');
    assert(/already have/.test(await ana.textContent('.an-phone .info')), 'says you have it');
    await shot(ana, 'an-play');
    await ana.waitForFunction(() => window.__gn.view.mine.mine.length === 5);
    await tv.bringToFront();
    await tv.waitForTimeout(400);
    await shot(tv, 'an-tv');
    await tv.waitForFunction(() => window.__gn.view.room.game.phase === 'reveal', null, { timeout: 40000 });
    await tv.waitForTimeout(500);
    await shot(tv, 'an-tv-reveal');
    await ana.bringToFront();
    await ana.waitForTimeout(300);
    await shot(ana, 'an-reveal');
    await host.bringToFront();
    await host.waitForTimeout(300);
    await shot(host, 'an-host-reveal');
    await host.click('#overBar [data-do="next"]');
    await host.waitForFunction(() => window.__gn.view.mine.roundNo === 2);
    await done();
    console.log('anagrams ok');
  }

  // ---------------------------------------------------------------- Letter Litter
  {
    const { host, ana, tv, done } = await table('litter', 2, '0.25');
    await host.click('[data-opt="hand"][data-i="0"]');
    await host.click('[data-opt="more"][data-i="0"]');
    await host.click('[data-do="start"]');
    await ana.bringToFront();
    await ana.waitForSelector('.lt-rack .ltile');
    await ana.waitForTimeout(1900);
    await shot(ana, 'lt-deal');
    // The quick way: a square, then letters in a row.
    const sq = (x, y) => `.lt-sq[data-x="${x}"][data-y="${y}"]`;
    await ana.click(sq(0, 0));
    await ana.waitForTimeout(150);
    await shot(ana, 'lt-cursor');
    for (let i = 0; i < 3; i++) await ana.click('.lt-rack .ltile');
    assert(await ana.$(`${sq(2, 0)} .ltile`), 'three in a row');
    await ana.click('[data-do="draw"]');
    assert(/still have/.test(await ana.textContent('.lt-phone .info')), 'says tiles are left');
    await ana.click(`${sq(0, 0)}`);
    await ana.click('[data-do="take"]');
    await ana.click('[data-do="clear"]');
    assert(!(await ana.$('.lt-sq .ltile')), 'cleared');
    async function build(p) {
      const v = await mine(p);
      const tiles = Object.fromEntries(v.hand.map((t) => [t.id, t.l]));
      const s = solve(v.hand.map((t) => t.id), tiles, Math.random, 200, 2000);
      await p.click('[data-do="clear"]', { timeout: 300 }).catch(() => {});
      for (const [id, [x, y]] of Object.entries(s.at).sort((a, b) => Math.hypot(...a[1]) - Math.hypot(...b[1]))) {
        await p.click(`.lt-rack [data-tile="${id}"]`);
        await p.click(sq(x, y));
      }
      return s.loose;
    }
    let shown = false;
    const t0 = Date.now();
    for (;;) {
      const g = await ana.evaluate(() => window.__gn.view.room.game.phase);
      if (g === 'over') break;
      assert(Date.now() - t0 < 150000, 'litter did not finish');
      const loose = await build(ana).catch(() => null);
      if (loose === null) continue;
      if (!shown) {
        shown = true;
        await shot(ana, 'lt-built');
        await tv.bringToFront();
        await tv.waitForTimeout(1500);
        await shot(tv, 'lt-tv');
        await ana.bringToFront();
      }
      if (loose.length) { await ana.click(`.lt-rack [data-tile="${loose[0]}"]`).catch(() => {}); await ana.click('[data-do="swap"]', { timeout: 500 }).catch(() => {}); }
      else await ana.click('[data-do="draw"]', { timeout: 500 }).catch(() => {});
      await ana.waitForTimeout(250);
      if (!loose.length) await shot(ana, 'lt-drew');
    }
    assert(shown, 'Ana built a crossword');
    await ana.waitForTimeout(400);
    await shot(ana, 'lt-over');
    await tv.bringToFront();
    await tv.waitForTimeout(400);
    await shot(tv, 'lt-tv-over');
    await done();
    console.log('litter ok');
  }

  // ---------------------------------------------------------------- Crosspatch
  {
    const { host, ana, tv, done } = await table('crosspatch', 2, '0.02');
    await host.click('[data-do="start"]');
    const sq = (x, y) => `.cp-sq[data-x="${x}"][data-y="${y}"]`;
    let plays = 0;
    let n = 0;
    const t0 = Date.now();
    for (;;) {
      assert(Date.now() - t0 < 240000, 'crosspatch did not finish');
      const gs = await host.evaluate(() => window.__gn.session.room.gs);
      if (gs.phase === 'over') break;
      const p = gs.players.find((x) => x.id === gs.turn);
      if (p.bot) { await host.waitForTimeout(40); continue; }
      const page = p.name === 'Sam' ? host : ana;
      await page.bringToFront();
      await page.waitForFunction((t) => window.__gn.view.mine?.turnNo === t, gs.turnNo);
      const a = chooseBotAction({ ...gs, settings: { bots: 'sharp' } }, gs.turn);
      if (!n++) { await page.waitForTimeout(1900); await shot(page, 'cp-start'); }
      if (a.type === 'play') {
        for (const t of a.tiles) {
          await page.click(`.cp-rack [data-tile="${t.id}"]`);
          await page.click(sq(t.x, t.y));
          if (t.as) { if (page === ana) await shot(page, 'cp-blank'); await page.click(`[data-letter="${t.as}"]`); }
        }
        if (plays === 6) await shot(page, 'cp-laid');
        await page.click('[data-do="play"]');
        plays++;
      } else if (a.type === 'swap') {
        await page.click('[data-do="swapping"]');
        for (const id of a.ids) await page.click(`.cp-rack [data-tile="${id}"]`);
        await shot(page, 'cp-swap');
        await page.click('[data-do="swap"]');
      } else { await page.click('[data-do="pass"]'); await page.click('[data-do="pass"]'); }
      await host.waitForFunction((t) => window.__gn.session.room.gs.turnNo !== t || window.__gn.session.room.gs.phase === 'over', gs.turnNo, { timeout: 5000 }).catch(async () => { throw new Error(`move refused: ${await page.textContent('.cp-phone .info')}`); });
      if (plays === 7) {
        plays++;
        await ana.bringToFront();
        await ana.waitForTimeout(400);
        await shot(ana, 'cp-mid');
        await tv.bringToFront();
        await tv.waitForTimeout(400);
        await shot(tv, 'cp-tv');
      }
    }
    for (const [p, name] of [[ana, 'cp-over'], [tv, 'cp-tv-over']]) { await p.bringToFront(); await p.waitForTimeout(500); await shot(p, name); }
    await host.bringToFront();
    await host.click('#menuBtn');
    await host.click('[data-m="how"]');
    await host.waitForTimeout(300);
    await shot(host, 'cp-how');
    await done();
    console.log('crosspatch ok');
  }

  console.log('page errors:', errors.length ? errors : 'none');
  await browser.close();
  process.exit(errors.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
