// Mahjong end to end over the offline transport, through the real UI.
//   npm run build && npx vite preview --port 4173 &   then   node test/e2e/mahjong.e2e.cjs
// Host phone + one more phone + TV on the dev bench; bots fill the other two
// seats at Start. Humans play by tapping: Mahjong when they can, a call now and
// then, otherwise Pass; on their turn Hint then Discard. Between hands the host
// taps "Next hand". HANDS=n sets how many hands to play (default 2).
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:4173/';
const OUT = process.env.SHOTS || '';
const HANDS = Number(process.env.HANDS || 2);

// Runs inside a phone frame: make one move by tapping, if one is due.
const TAP = () => {
  const v = window.__gn?.view;
  const S = v?.mine;
  if (!S || v.room?.game?.phase !== 'playing' || !S.legal || v.sending) return 'idle';
  const q = (s) => document.querySelector(s);
  const L = S.legal;
  if (L.claim && !L.responded) {
    const win = q('[data-do="claim"][data-claim="win"]');
    if (win) { win.click(); return 'claim-win'; }
    const call = q('[data-do="claim"][data-claim="pung"]') || q('[data-do="claim"][data-claim="chow"]');
    if (call && Math.random() < 0.5) { call.click(); return 'claim'; }
    const pass = q('[data-do="pass"]');
    if (pass) { pass.click(); return 'pass'; }
    return 'stuck';
  }
  if (!L.myTurn) return 'idle';
  const win = q('[data-do="win"]');
  if (win) { win.click(); return 'win'; }
  q('[data-r="hint"]')?.click();
  const d = q('[data-do="discard"]');
  if (d && !d.disabled) { d.click(); return 'discard'; }
  return 'stuck';
};

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(BASE + 'dev.html?game=mahjong&phones=1&botspeed=0.15');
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

  await host.waitForSelector('[data-do="start"]');
  await ana.waitForFunction(() => window.__gn?.view?.status === 'joined', null, { timeout: 15000 });
  await tv.waitForFunction(() => window.__gn?.view?.room?.players?.length === 2, null, { timeout: 10000 });
  console.log('lobby: 2 people, TV sees them; game is', await host.evaluate(() => window.__gn.view.room.gameId));

  await ana.click('#menuBtn'); await ana.click('[data-m="how"]');
  const how = await ana.evaluate(() => ({ open: !document.getElementById('howSheet').hidden, title: document.getElementById('howTitle').textContent, minis: document.querySelectorAll('#howBody .tile.mini').length }));
  console.log('how to play:', JSON.stringify(how));
  if (how.minis < 10) throw new Error('how-to tiles missing');
  if (OUT) await page.screenshot({ path: OUT + 'mj-howto.png' });
  await ana.click('#howClose');

  await host.click('[data-do="start"]');
  await ana.waitForFunction(() => (window.__gn?.view?.mine?.hand?.length ?? 0) >= 13, null, { timeout: 10000 });
  const seated = await host.evaluate(() => window.__gn.view.room.players.length);
  await tv.waitForSelector('.mj-table .seat-bottom .name');
  console.log(`started: ${seated} seats (bots filled in), Ana has ${await ana.evaluate(() => window.__gn.view.mine.hand.length)} tiles, TV shows the seats`);
  if (seated !== 4) throw new Error('bots did not fill the table');

  const counts = {};
  let hands = 0, shot = false, claimShot = false;
  const t0 = Date.now();
  for (;;) {
    if (Date.now() - t0 > 300000) throw new Error('hands did not finish');
    const g = await host.evaluate(() => ({ phase: window.__gn?.view?.room?.phase, n: window.__gn?.view?.room?.game?.gameNumber })).catch(() => ({}));
    if (g.phase === 'over') {
      await ana.waitForSelector('.mj-over:not([hidden])', { timeout: 10000 });
      await tv.waitForSelector('.mj-tv-over:not([hidden])', { timeout: 10000 });
      hands++;
      const tvTitle = await tv.textContent('.mj-tv-over h2');
      const anaTitle = await ana.textContent('.mj-over h2');
      const bar = await host.textContent('[data-do="again"]').catch(() => '');
      console.log(`hand ${hands} over. TV: "${tvTitle}", Ana: "${anaTitle}", host button: "${bar.trim()}"`);
      if (hands === 1 && OUT) { await page.waitForTimeout(2400); await page.screenshot({ path: OUT + 'mj-over.png' }); }
      if (hands >= HANDS) break;
      await host.click('[data-do="again"]');
      await host.waitForFunction((n) => window.__gn?.view?.room?.phase === 'playing' && window.__gn.view.room.game.gameNumber > n, g.n, { timeout: 10000 });
      continue;
    }
    for (const f of [host, ana]) {
      const r = await f.evaluate(TAP).catch(() => 'err');
      if (r !== 'idle') counts[r] = (counts[r] || 0) + 1;
      if (!claimShot && OUT && r === 'idle') {
        const open = await f.evaluate(() => !!document.querySelector('.mj-phone .claiming')).catch(() => false);
        if (open) { claimShot = true; await page.screenshot({ path: OUT + 'mj-claim.png' }); }
      }
    }
    if (!shot && (counts.discard || 0) >= 6 && OUT) {
      shot = true;
      await page.waitForTimeout(400);
      await page.screenshot({ path: OUT + 'mj-game.png' });
    }
    await page.waitForTimeout(150);
  }
  if ((counts.stuck || 0) > 20) throw new Error('a phone was stuck ' + counts.stuck + ' times');
  if (!counts.discard) throw new Error('nobody discarded by tapping');
  const tally = await host.evaluate(() => window.__gn.view.room.game.players.map((p) => `${p.name}:${p.points}pts/${p.wins}w`).join(' '));
  console.log('taps:', JSON.stringify(counts));
  console.log('points after', hands, 'hands:', tally);
  console.log('page errors:', errors.length ? errors : 'none');
  await browser.close();
  process.exit(errors.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
