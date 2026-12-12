// Big Two end to end over the offline transport, through the real UI.
//   npm run build && npx vite preview --port 4173 &   then   node test/e2e/bigtwo.e2e.cjs
// Host phone + one more phone + two bots + TV on the dev bench. Humans play by
// tapping Hint then Play (or Pass), the way a new player would.
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:4173/';
const OUT = process.env.SHOTS || '';

// Runs inside a phone frame: make one move by tapping, if it's our turn.
const TAP = () => {
  const v = window.__gn?.view;
  const S = v?.mine;
  if (!S || S.phase !== 'playing' || !S.legal?.myTurn || v.sending) return 'idle';
  const q = (s) => document.querySelector(s);
  if (S.legal.canPass && Math.random() < 0.25) { q('[data-do="pass"]')?.click(); return 'pass'; }
  q('[data-r="hint"]')?.click();
  const play = q('[data-do="play"]');
  if (play && !play.disabled) { play.click(); return 'play'; }
  q('[data-do="pass"]')?.click();
  return 'pass';
};

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(BASE + 'dev.html?game=bigtwo&phones=1&botspeed=0.15');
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
  await host.click('[data-do="bot"]');
  await tv.waitForFunction(() => window.__gn?.view?.room?.players?.length === 4, null, { timeout: 10000 });
  console.log('lobby: 4 players, TV sees them; game is', await host.evaluate(() => window.__gn.view.room.gameId));

  await ana.click('#menuBtn'); await ana.click('[data-m="how"]');
  const how = await ana.evaluate(() => ({ open: !document.getElementById('howSheet').hidden, title: document.getElementById('howTitle').textContent, minis: document.querySelectorAll('#howBody .card.mini').length }));
  console.log('how to play:', JSON.stringify(how));
  if (OUT) await page.screenshot({ path: OUT + 'b2-howto.png' });
  await ana.click('#howClose');

  await host.click('[data-do="start"]');
  await ana.waitForFunction(() => window.__gn?.view?.mine?.hand?.length === 13, null, { timeout: 10000 });
  await tv.waitForSelector('.b2-table .seat-bottom .name');
  console.log('started: Ana has 13 cards, TV shows the seats');

  let moves = 0;
  let shot = false;
  const t0 = Date.now();
  for (;;) {
    const phase = await host.evaluate(() => window.__gn?.view?.room?.phase).catch(() => null);
    if (phase === 'over') break;
    if (Date.now() - t0 > 240000) throw new Error('game did not finish');
    for (const f of [host, ana]) {
      const r = await f.evaluate(TAP).catch(() => 'err');
      if (r === 'play' || r === 'pass') moves++;
    }
    if (!shot && moves >= 6 && OUT) {
      shot = true;
      await page.waitForTimeout(400);
      await page.screenshot({ path: OUT + 'b2-game.png' });
    }
    await page.waitForTimeout(150);
  }
  await ana.waitForSelector('.b2-over:not([hidden])', { timeout: 10000 });
  await tv.waitForSelector('.b2-tv-over:not([hidden])', { timeout: 10000 });
  const overTv = await tv.textContent('.b2-tv-over h2');
  const overAna = await ana.textContent('.b2-over h2');
  console.log(`after ${moves} tapped moves: over. TV: "${overTv}", Ana: "${overAna}"`);
  if (OUT) { await page.waitForTimeout(1800); await page.screenshot({ path: OUT + 'b2-over.png' }); }

  await host.click('[data-do="again"]').catch(async () => host.click('text=Deal again'));
  await ana.waitForFunction(() => window.__gn?.view?.room?.game?.gameNumber === 2, null, { timeout: 10000 });
  const lobbyTally = await host.evaluate(() => window.__gn.view.room.game.players.map((p) => `${p.name}:${p.points}`).join(' '));
  console.log('deal again works; points carried:', lobbyTally);
  console.log('page errors:', errors.length ? errors : 'none');
  await browser.close();
  process.exit(errors.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
