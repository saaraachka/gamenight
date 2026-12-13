// Whiskers end to end over the offline transport, through the real UI.
//   npm run build && npx vite preview --port 4173 &   then   node test/e2e/whiskers.e2e.cjs
// Host phone + one more phone + one bot + TV on the dev bench. Humans play by
// tapping: Catch when someone forgot to meow, Meow! before a second-to-last
// card (the host forgets now and then), a card that fits (then a colour for a
// calico), Keep or Draw otherwise. Between rounds the host taps "Next round".
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:4173/';
const OUT = process.env.SHOTS || '';

// Runs inside a phone frame: make one move by tapping, if there is one.
const TAP = (forget) => {
  const v = window.__gn?.view;
  const S = v?.mine;
  if (!S || v.room?.game?.phase !== 'playing' || v.sending) return 'idle';
  const q = (s) => document.querySelector(s);
  const ready = (b) => b && !b.disabled;
  if (ready(q('.wk-phone [data-do="catch"]'))) { q('.wk-phone [data-do="catch"]').click(); return 'catch'; }
  if (ready(q('.wk-phone [data-do="meow"]'))) { q('.wk-phone [data-do="meow"]').click(); return 'late-meow'; }
  if (!S.legal?.myTurn) return 'idle';
  const colour = q('.wk-phone .actions [data-color]');
  if (ready(colour)) { colour.click(); return 'colour'; }
  const arm = q('.wk-phone [data-do="arm"]');
  if (arm && !forget && arm.getAttribute('aria-pressed') !== 'true') { arm.click(); return 'arm'; }
  // No hints on screen: find a playable card from the phone's own legal moves.
  const card = S.legal.plays.length ? q(`.wk-phone .hand [data-card="${S.legal.plays[0]}"]`) : null;
  if (card) { card.click(); return 'card'; }
  const b = q('.wk-phone .actions [data-do]');
  if (ready(b)) { b.click(); return b.dataset.do; }
  return 'stuck';
};

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(BASE + 'dev.html?game=whiskers&phones=1&botspeed=0.15');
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
  // A short match: play to 100.
  await host.click('[data-opt="target"][data-i="0"]');
  await ana.waitForFunction(() => /First to 100/.test(document.querySelector('.how-body .wk-rules')?.textContent || ''), null, { timeout: 10000 });
  const minis = await ana.evaluate(() => document.querySelectorAll('.how-body .wk-card.mini').length);
  console.log('how to play: mini cards', minis);
  if (!minis) throw new Error('How to play is missing its cards');
  if (OUT) await page.screenshot({ path: OUT + 'wk-lobby.png' });

  await host.click('[data-do="start"]');
  await ana.waitForFunction(() => window.__gn?.view?.mine?.hand?.length === 7, null, { timeout: 10000 });
  await tv.waitForSelector('.wk-table .seats .seat');
  console.log('started: Ana has 7 cards, TV shows the seats');
  if (OUT) { await page.waitForTimeout(700); await page.screenshot({ path: OUT + 'wk-start.png' }); }

  const counts = {};
  let rounds = 0, stuck = 0, n = 0;
  let shots = 0, scoredShot = false, colourShot = false, catchShot = false;
  const t0 = Date.now();
  for (;;) {
    const g = await host.evaluate(() => ({ phase: window.__gn?.view?.room?.phase, gp: window.__gn?.view?.room?.game?.phase, d: window.__gn?.view?.room?.game?.discardCount })).catch(() => ({}));
    if (g.phase === 'over') break;
    if (Date.now() - t0 > 400000) throw new Error('match did not finish');
    if (g.gp === 'scored') {
      await ana.waitForSelector('.wk-over:not([hidden])', { timeout: 10000 });
      await tv.waitForSelector('.wk-tv-over:not([hidden])', { timeout: 10000 });
      if (!scoredShot) {
        scoredShot = true;
        console.log('round scored; Ana sees:', JSON.stringify((await ana.textContent('.wk-over h2')).trim()));
        if (OUT) { await page.waitForTimeout(500); await page.screenshot({ path: OUT + 'wk-scored.png' }); }
      }
      rounds++;
      await host.click('[data-do="next"]');
      await host.waitForFunction(() => window.__gn?.view?.room?.game?.phase !== 'scored', null, { timeout: 10000 });
      continue;
    }
    for (const [f, forget] of [[host, ++n % 3 === 0], [ana, false]]) {
      const r = await f.evaluate(TAP, forget).catch(() => 'err');
      counts[r] = (counts[r] || 0) + 1;
      if (r === 'stuck') stuck++;
      if (OUT && !colourShot && r === 'card' && await f.evaluate(() => !!document.querySelector('.wk-phone .actions [data-color]'))) {
        colourShot = true;
        await page.waitForTimeout(250);
        await page.screenshot({ path: OUT + 'wk-colour.png' });
      }
    }
    if (OUT && !catchShot && await ana.evaluate(() => !!document.querySelector('.wk-phone [data-do="catch"]'))) {
      catchShot = true;
      await page.screenshot({ path: OUT + 'wk-catch.png' });
    }
    if (OUT && shots < 2 && g.d >= (shots ? 16 : 6)) {
      shots++;
      await page.waitForTimeout(500);
      await page.screenshot({ path: OUT + `wk-game-${shots}.png` });
      await tv.page().screenshot({ path: OUT + `wk-tv-${shots}.png` }).catch(() => {});
    }
    await page.waitForTimeout(120);
  }
  if (stuck > 20) throw new Error('No move available to tap ' + stuck + ' times');
  await ana.waitForSelector('.wk-over:not([hidden])', { timeout: 10000 });
  await tv.waitForSelector('.wk-tv-over:not([hidden])', { timeout: 15000 });
  const overTv = await tv.textContent('.wk-tv-over h2');
  const overAna = await ana.textContent('.wk-over h2');
  console.log(`taps ${JSON.stringify(counts)} over ${rounds} Next round taps: over. TV: "${overTv}", Ana: "${overAna}"`);
  if (OUT) { await page.waitForTimeout(1600); await page.screenshot({ path: OUT + 'wk-over.png' }); }

  await host.click('[data-do="again"]');
  await ana.waitForFunction(() => window.__gn?.view?.room?.game?.matchNumber === 2, null, { timeout: 10000 });
  const tally = await host.evaluate(() => window.__gn.view.room.game.players.map((p) => `${p.name}:${p.wins}won/${p.score}`).join(' '));
  console.log('deal again works; wins carried, scores reset:', tally);
  console.log('page errors:', errors.length ? errors : 'none');
  await browser.close();
  process.exit(errors.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
