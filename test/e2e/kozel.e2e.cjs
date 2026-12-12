// Kozel end to end over the offline transport, through the real UI.
//   npm run build && npx vite preview --port 4173 &   then   node test/e2e/kozel.e2e.cjs
// Host phone + one more phone + one bot + TV on the dev bench. Humans play by
// tapping: a lifted tile, then an end when it fits both; Draw or Pass when
// nothing fits. Between rounds the host taps "Next round". Ends at the goat.
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:4173/';
const OUT = process.env.SHOTS || '';

// Runs inside a phone frame: make one move by tapping, if it's our turn.
const TAP = () => {
  const v = window.__gn?.view;
  const S = v?.mine;
  if (!S || v.room?.game?.phase !== 'playing' || !S.legal?.myTurn || v.sending) return 'idle';
  const q = (s) => document.querySelector(s);
  const end = q('.kz-phone .actions [data-end]');
  if (end && !end.disabled) { end.click(); return 'end'; }
  const tile = q('.kz-phone .hand .kz-tile.can');
  if (tile) { tile.click(); return 'tile'; }
  const b = q('.kz-phone .actions [data-do]');
  if (b && !b.disabled) { b.click(); return b.dataset.do; }
  return 'stuck';
};

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(BASE + 'dev.html?game=kozel&phones=1&botspeed=0.15');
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
  for (const f of [host, ana, tv]) f.page().on('pageerror', (e) => errors.push(String(e)));

  await host.waitForSelector('[data-do="bot"]');
  await ana.waitForFunction(() => window.__gn?.view?.status === 'joined', null, { timeout: 15000 });
  await host.click('[data-do="bot"]');
  await tv.waitForFunction(() => window.__gn?.view?.room?.players?.length === 3, null, { timeout: 10000 });
  console.log('lobby: 3 players, TV sees them; game is', await host.evaluate(() => window.__gn.view.room.gameId));
  // A short match: goat at 51.
  await host.click('[data-opt="target"][data-i="0"]');
  // How to play sits on the game page, with real mini tiles and the room's goat line.
  await ana.waitForFunction(() => /reaches 51 first/.test(document.querySelector('.how-body .kz-rules')?.textContent || ''), null, { timeout: 10000 });
  const how = await ana.evaluate(() => ({ minis: document.querySelectorAll('.how-body .kz-tile.mini').length, zz: /counts 25/.test(document.querySelector('.how-body').textContent) }));
  console.log('how to play:', JSON.stringify(how));
  if (!how.minis || !how.zz) throw new Error('How to play is missing its tiles or the 0-0 rule');
  if (OUT) await page.screenshot({ path: OUT + 'kz-howto.png' });
  if (OUT) await page.screenshot({ path: OUT + 'kz-lobby.png' });

  await host.click('[data-do="start"]');
  await ana.waitForFunction(() => window.__gn?.view?.mine?.hand?.length === 7, null, { timeout: 10000 });
  await tv.waitForSelector('.kz-table .seats .seat');
  console.log('started: Ana has 7 tiles, TV shows the seats');
  if (OUT) { await page.waitForTimeout(600); await page.screenshot({ path: OUT + 'kz-start.png' }); }

  const counts = {};
  let rounds = 0, stuck = 0, fish = 0;
  let shots = 0, scoredShot = false, bothEndsShot = false;
  const t0 = Date.now();
  for (;;) {
    const g = await host.evaluate(() => ({ phase: window.__gn?.view?.room?.phase, gp: window.__gn?.view?.room?.game?.phase, kind: window.__gn?.view?.room?.game?.roundResult?.kind, line: window.__gn?.view?.room?.game?.line?.length })).catch(() => ({}));
    if (g.phase === 'over') break;
    if (Date.now() - t0 > 400000) throw new Error('match did not finish');
    if (g.gp === 'scored') {
      await ana.waitForSelector('.kz-over:not([hidden])', { timeout: 10000 });
      await tv.waitForSelector('.kz-tv-over:not([hidden])', { timeout: 10000 });
      if (g.kind === 'fish') fish++;
      if (!scoredShot || (g.kind === 'fish' && fish === 1)) {
        scoredShot = true;
        console.log(`round scored (${g.kind}); Ana sees:`, JSON.stringify((await ana.textContent('#overBar')).trim().slice(0, 80)));
        if (OUT) { await page.waitForTimeout(500); await page.screenshot({ path: OUT + `kz-scored-${g.kind}.png` }); }
      }
      rounds++;
      await host.click('[data-do="next"]');
      await host.waitForFunction(() => window.__gn?.view?.room?.game?.phase !== 'scored', null, { timeout: 10000 });
      continue;
    }
    for (const f of [host, ana]) {
      const r = await f.evaluate(TAP).catch(() => 'err');
      counts[r] = (counts[r] || 0) + 1;
      if (r === 'stuck') stuck++;
      if (r === 'tile' && !bothEndsShot && OUT) {
        const picking = await f.evaluate(() => !!document.querySelector('.kz-phone .actions [data-end]'));
        if (picking) { bothEndsShot = true; await page.waitForTimeout(250); await page.screenshot({ path: OUT + 'kz-pick-end.png' }); }
      }
    }
    if (OUT && shots < 2 && g.line >= (shots ? 18 : 8)) {
      shots++;
      await page.waitForTimeout(500);
      await page.screenshot({ path: OUT + `kz-game-${shots}.png` });
      await tv.page().screenshot({ path: OUT + `kz-tv-${shots}.png` }).catch(() => {});
    }
    await page.waitForTimeout(120);
  }
  if (stuck > 20) throw new Error('No move available to tap ' + stuck + ' times');
  await ana.waitForSelector('.kz-over:not([hidden])', { timeout: 10000 });
  await tv.waitForSelector('.kz-tv-over:not([hidden])', { timeout: 15000 });
  const overTv = await tv.textContent('.kz-tv-over h2');
  const overAna = await ana.textContent('.kz-over h2');
  console.log(`taps ${JSON.stringify(counts)} over ${rounds} Next round taps (${fish} fish): over. TV: "${overTv}", Ana: "${overAna}"`);
  if (OUT) { await page.waitForTimeout(1600); await page.screenshot({ path: OUT + 'kz-goat.png' }); }

  await host.click('[data-do="again"]');
  await ana.waitForFunction(() => window.__gn?.view?.room?.game?.matchNumber === 2, null, { timeout: 10000 });
  const tally = await host.evaluate(() => window.__gn.view.room.game.players.map((p) => `${p.name}:${p.goats}goat/${p.score}`).join(' '));
  console.log('deal again works; goats carried, scores reset:', tally);
  console.log('page errors:', errors.length ? errors : 'none');
  await browser.close();
  process.exit(errors.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
