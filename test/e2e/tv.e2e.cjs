// Every game on the TV, at Fire TV's page size, over the offline transport:
//   npm run build && npx vite preview --port 4173 &   then   node test/e2e/tv.e2e.cjs [game…]
// For each game in the registry: the lobby shows its name and picture, and its
// table is really on screen once the host starts. Then the same with a TV page
// left open since before the game was added: it has to fetch the new version.
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:4173/';
const OUT = process.env.SHOTS || '';
const assert = (ok, msg) => { if (!ok) throw new Error(msg); };

/** Serve a build without `game`: on the first page load only if `healed`, else always. */
async function hideGame(ctx, game, loads, healed) {
  await ctx.route(/\/assets\/registry-.*\.js/, async (route) => {
    loads.n++;
    const res = await route.fetch();
    const body = await res.text();
    const old = body.replace(new RegExp(`id:([\`"'])${game}\\1`), (_, q) => `id:${q}not-${game}${q}`);
    assert(old !== body, `${game} not found in the build`);
    route.fulfill({ response: res, body: loads.n > 1 && healed ? body : old });
  });
}

async function run(browser, game, { stale = false, healed = true } = {}) {
  const label = `${game}${stale ? (healed ? ' (old TV page)' : ' (no update out yet)') : ''}`;
  const errors = [];
  // One context, so the pages share the in-browser bus; the service worker
  // would hide the build files from route().
  const ctx = await browser.newContext({ viewport: { width: 960, height: 540 }, serviceWorkers: 'block' });
  const open = async (path) => {
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errors.push(String(e)));
    await p.goto(BASE + path);
    return p;
  };
  const code = Array.from({ length: 4 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[Math.floor(Math.random() * 24)]).join('');
  const host = await open(`?net=local&slot=h&host=${game}&name=Sam&code=${code}`);
  await host.waitForFunction(() => window.__gn?.view?.room);
  for (const [i, name] of ['Ana', 'Ben'].entries()) {
    const p = await open(`?net=local&slot=p${i}&join=${code}&name=${name}&autojoin=1`);
    await p.waitForFunction(() => window.__gn?.view?.status === 'joined');
  }
  const loads = { n: 0 };
  if (stale) await hideGame(ctx, game, loads, healed);
  const tv = await ctx.newPage();
  tv.on('pageerror', (e) => errors.push(String(e)));
  await tv.goto(`${BASE}tv/?net=local&room=${code}`);
  if (stale && !healed) {
    await tv.waitForSelector('#wait:not([hidden])');
    await tv.waitForTimeout(3000);
    assert(loads.n === 2, `${label}: should try once, then wait (${loads.n} loads)`);
    assert(/updating/i.test(await tv.textContent('#waitTitle')), `${label}: says it needs an update`);
  } else {
    await tv.waitForSelector('#lobby:not([hidden]) #lobbyGame .game-art > *', { state: 'attached' });
    assert((await tv.textContent('#lobbyGame')).trim(), `${label}: no name in the lobby`);
    if (OUT) await tv.screenshot({ path: `${OUT}tv-${game}-lobby.png` });
    await host.bringToFront();
    await host.click('[data-do="start"]:not(:disabled)');
    await tv.bringToFront();
    await tv.waitForSelector('#game:not([hidden]) #table > *');
    await tv.waitForTimeout(2500); // deals and "Go!"
    const seen = await tv.evaluate(() => {
      const t = document.getElementById('table');
      const on = (e) => { const r = e.getBoundingClientRect(); return e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && r.width > 2 && r.height > 2; };
      const names = ['Sam', 'Ana', 'Ben'].filter((n) => {
        const w = document.createTreeWalker(t, NodeFilter.SHOW_TEXT);
        while (w.nextNode()) {
          if (!w.currentNode.data.includes(n) || !on(w.currentNode.parentElement)) continue;
          const r = w.currentNode.parentElement.getBoundingClientRect();
          if (r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight) return true;
        }
        return false;
      });
      const clipped = [...t.querySelectorAll('.seat, .bl-board, .tt-seat, .tt-q, .hb-seat, .hb-q, .hb-answer')].filter(on).filter((e) => { const r = e.getBoundingClientRect(); return r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1; }).length;
      return { names, clipped, size: [...t.querySelectorAll('*')].filter(on).length };
    });
    if (OUT) await tv.screenshot({ path: `${OUT}tv-${game}-table${stale ? '-old' : ''}.png` });
    assert(seen.names.length === 3, `${label}: players on screen: ${seen.names.join(', ') || 'none'}`);
    assert(!seen.clipped, `${label}: ${seen.clipped} things off screen`);
  }
  assert(!errors.length, `${label}: page errors: ${errors.join(' | ')}`);
  await ctx.close();
  console.log('ok  ', label);
}

(async () => {
  const browser = await chromium.launch();
  const probe = await browser.newPage();
  await probe.goto(BASE + 'dev.html');
  await probe.waitForSelector('#game option', { state: 'attached' });
  const all = await probe.$$eval('#game option', (o) => o.map((x) => x.value));
  await probe.close();
  const games = process.argv.slice(2).length ? process.argv.slice(2) : all;
  const jobs = [...games.map((g) => [g]), [games.at(-1), { stale: true }], ...(games.includes('beadlock') && games.at(-1) !== 'beadlock' ? [['beadlock', { stale: true }]] : []), [games.at(-1), { stale: true, healed: false }]];
  let failed = 0;
  const worker = async () => {
    for (let j; (j = jobs.shift());) await run(browser, ...j).catch((e) => { failed++; console.error('FAIL', j[0], JSON.stringify(j[1] || {}), e.message.split('\n')[0]); });
  };
  await Promise.all([worker(), worker(), worker()]);
  await browser.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
