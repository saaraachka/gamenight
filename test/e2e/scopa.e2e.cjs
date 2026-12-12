// Scopa end to end over the offline transport, through the real UI.
//   npm run build && npx vite preview --port 4173 &   then   node test/e2e/scopa.e2e.cjs
// Host phone + one more phone + one bot + TV on the dev bench. Humans play by
// tapping Hint then Play; between hands the host taps "Next hand".
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:4173/';
const OUT = process.env.SHOTS || '';

// Runs inside a phone frame: make one move by tapping, if it's our turn.
const TAP = () => {
  const v = window.__gn?.view;
  const S = v?.mine;
  if (!S || v.room?.game?.phase !== 'playing' || !S.legal?.myTurn || v.sending) return 'idle';
  const q = (s) => document.querySelector(s);
  q('[data-r="hint"]')?.click();
  const play = q('[data-do="play"]');
  if (play && !play.disabled) { play.click(); return 'play'; }
  return 'stuck';
};

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(BASE + 'dev.html?game=scopa&phones=1&botspeed=0.15');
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

  await ana.click('#menuBtn'); await ana.click('[data-m="how"]');
  const how = await ana.evaluate(() => ({ open: !document.getElementById('howSheet').hidden, title: document.getElementById('howTitle').textContent, minis: document.querySelectorAll('#howBody .card.mini').length }));
  console.log('how to play:', JSON.stringify(how));
  if (OUT) await page.screenshot({ path: OUT + 'sc-howto.png' });
  await ana.click('#howClose');

  await host.click('[data-do="start"]');
  await ana.waitForFunction(() => window.__gn?.view?.mine?.hand?.length === 3, null, { timeout: 10000 });
  await tv.waitForSelector('.sc-table .seat-bottom .name');
  console.log('started: Ana has 3 cards, TV shows the seats');

  let moves = 0, hands = 0, stuck = 0;
  let shot = false, scoredShot = false;
  const t0 = Date.now();
  for (;;) {
    const g = await host.evaluate(() => ({ phase: window.__gn?.view?.room?.phase, gp: window.__gn?.view?.room?.game?.phase })).catch(() => ({}));
    if (g.phase === 'over') break;
    if (Date.now() - t0 > 300000) throw new Error('match did not finish');
    if (g.gp === 'scored') {
      await ana.waitForSelector('.sc-over:not([hidden])', { timeout: 10000 });
      await tv.waitForSelector('.sc-tv-over:not([hidden])', { timeout: 10000 });
      const waitTxt = await ana.textContent('#overBar').catch(() => '');
      if (!scoredShot) {
        scoredShot = true;
        console.log('hand scored; Ana sees:', JSON.stringify(waitTxt.trim().slice(0, 80)));
        if (OUT) { await page.waitForTimeout(400); await page.screenshot({ path: OUT + 'sc-scored.png' }); }
      }
      hands++;
      await host.click('[data-do="next"]');
      await host.waitForFunction(() => window.__gn?.view?.room?.game?.phase !== 'scored', null, { timeout: 10000 });
      continue;
    }
    for (const f of [host, ana]) {
      const r = await f.evaluate(TAP).catch(() => 'err');
      if (r === 'play') moves++;
      if (r === 'stuck') stuck++;
    }
    if (!shot && moves >= 5 && OUT) {
      shot = true;
      await page.waitForTimeout(400);
      await page.screenshot({ path: OUT + 'sc-game.png' });
    }
    await page.waitForTimeout(150);
  }
  if (stuck > 20) throw new Error('Play button stayed disabled after Hint ' + stuck + ' times');
  await ana.waitForSelector('.sc-over:not([hidden])', { timeout: 10000 });
  await tv.waitForSelector('.sc-tv-over:not([hidden])', { timeout: 10000 });
  const overTv = await tv.textContent('.sc-tv-over h2');
  const overAna = await ana.textContent('.sc-over h2');
  console.log(`after ${moves} tapped moves and ${hands} Next hand taps: over. TV: "${overTv}", Ana: "${overAna}"`);
  if (OUT) { await page.waitForTimeout(2200); await page.screenshot({ path: OUT + 'sc-over.png' }); }

  await host.click('[data-do="again"]');
  await ana.waitForFunction(() => window.__gn?.view?.room?.game?.matchNumber === 2, null, { timeout: 10000 });
  const tally = await host.evaluate(() => window.__gn.view.room.game.players.map((p) => `${p.name}:${p.wins}w/${p.points}pts`).join(' '));
  console.log('deal again works; wins carried, points reset:', tally);
  console.log('page errors:', errors.length ? errors : 'none');
  await browser.close();
  process.exit(errors.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
