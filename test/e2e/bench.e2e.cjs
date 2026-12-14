// End-to-end over the offline transport, through the real UI.
//   npm run build && npx vite preview --port 4173 &   then   node test/e2e/bench.e2e.cjs
// Host phone + one more phone + one bot + TV on the dev bench; plays a whole
// game by tapping cards and buttons, reloads a phone and the host mid-game.
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:4173/';
const OUT = process.env.SHOTS || '';

// Runs inside a phone frame: make one move by tapping, if it's our turn.
const TAP = () => {
  const v = window.__gn?.view;
  const S = v?.mine;
  if (!S || S.phase !== 'playing' || !S.legal || v.sending) return 'idle';
  const p = S.pending;
  if (!p || !p.actors.includes(S.you)) return 'wait';
  const q = (s) => document.querySelector(s);
  const tapCard = (c) => q(`.hand .card[data-card="${c}"]`)?.click();
  const L = S.legal;
  // A tap raises a card (a second tap lowers it); the button at the bottom plays it.
  const press = (what) => q(`[data-do="${what}"]`)?.click();
  if (p.kind === 'lead') { tapCard(L.attack[0]); press('attack'); return 'lead'; }
  if (p.kind === 'defend') {
    const opts = Object.entries(L.defend);
    if (!opts.length) { q('[data-do="take"]')?.click(); q('[data-do="take"]')?.click(); return 'take'; }
    const [card, targets] = opts[0];
    tapCard(card);
    const uncovered = S.table.filter((x) => !x.d).length;
    if (uncovered > 1) q(`.card.target[data-target="${targets[0]}"]`)?.click(); // pick which attack card to beat
    press('defend');
    return 'defend';
  }
  if (L.attack.length && Math.random() < 0.4) { tapCard(L.attack[0]); press('attack'); return 'throw'; }
  q('[data-do="done"]')?.click();
  return 'done';
};

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => /\[host\]/.test(m.text()) && console.log('  console:', m.text()));
  await page.goto(BASE + 'dev.html?phones=1&botspeed=0.15');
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
  console.log('lobby: 3 players, TV sees them');
  if (OUT) await page.screenshot({ path: OUT + 'bench-lobby.png' });
  await host.click('[data-do="start"]');
  await ana.waitForSelector('.dk-phone .hand .card', { timeout: 10000 });
  await tv.waitForSelector('.dk-table .seat-bottom .name', { timeout: 10000 });
  console.log('game started on both phones and the TV');

  let moves = 0;
  let reloadedPhone = false;
  let reloadedHost = false;
  const t0 = Date.now();
  let hostF = host;
  let anaF = ana;
  while (Date.now() - t0 < 240000) {
    const phase = await hostF.evaluate(() => window.__gn?.view?.room?.phase).catch(() => null);
    if (phase === 'over') break;
    for (const f of [hostF, anaF]) {
      const r = await f.evaluate(TAP).catch(() => 'gone');
      if (!['idle', 'wait', 'gone'].includes(r)) moves++;
    }
    if (moves === 6 && OUT) await page.screenshot({ path: OUT + 'bench-game.png' });
    if (moves >= 8 && !reloadedPhone) {
      reloadedPhone = true;
      await page.waitForTimeout(1500); // let the throttled save land
      await anaF.evaluate(() => location.reload());
      await page.waitForTimeout(400);
      anaF = await frame((f) => f.url().includes('slot=p0'));
      await anaF.waitForFunction(() => window.__gn?.view?.mine?.hand, null, { timeout: 15000 });
      await page.waitForTimeout(800);
      // The truth: what the host holds for Ana's seat right now.
      const anaDev = await anaF.evaluate(() => window.__gn.view.room.players.find((p) => p.id === window.__gn.view.you).dev);
      const before = await hostF.evaluate((dev) => { const R = window.__gn.session.room; const pid = R.players.find((p) => p.dev === dev).id; return R.gs.hands[pid].slice().sort().join(); }, anaDev);
      const after = await anaF.evaluate(() => window.__gn.view.mine.hand.slice().sort().join());
      console.log('phone reloaded mid-game; hand matches the host:', before === after);
      if (before !== after) throw new Error('hand changed across reload');
    }
    if (moves >= 16 && !reloadedHost) {
      reloadedHost = true;
      await page.waitForTimeout(1500);
      // The host's phone goes away (app closed / phone locked) for a while.
      const hostUrl = hostF.url();
      await hostF.evaluate(() => { location.href = 'about:blank'; });
      await anaF.waitForFunction(() => window.__gn?.view?.paused, null, { timeout: 20000 });
      console.log('host gone: phone shows Paused');
      if (OUT) await page.screenshot({ path: OUT + 'bench-paused.png' });
      const blank = page.frames().find((f) => f.url() === 'about:blank');
      await blank.goto(hostUrl);
      hostF = await frame((f) => f.url().includes('slot=h'));
      await hostF.waitForFunction(() => window.__gn?.view?.room?.phase === 'playing', null, { timeout: 15000 });
      await anaF.waitForFunction(() => !window.__gn?.view?.paused, null, { timeout: 15000 });
      console.log('host back: game resumed');
    }
    if ((Date.now() - t0) % 20000 < 260) console.log('…', await hostF.evaluate(() => JSON.stringify(window.__gn.view.room.game?.pending)).catch(() => '?'));
    await page.waitForTimeout(250);
  }
  const phase = await hostF.evaluate(() => window.__gn.view.room.phase);
  console.log(`after ${moves} tapped moves (+ bot moves): phase = ${phase}`);
  if (phase !== 'over') {
    console.log('ANA sees:', await anaF.evaluate(() => JSON.stringify({ you: window.__gn.view.you, seq: window.__gn.view.room.seq, pending: window.__gn.view.mine.pending, legal: window.__gn.view.mine.legal, hand: window.__gn.view.mine.hand, sending: window.__gn.view.sending, buttons: [...document.querySelectorAll('#actions button, .actions button')].map((b) => b.textContent) })));
    console.log('HOST has:', await hostF.evaluate(() => { const R = window.__gn.session.room; return JSON.stringify({ seq: R.seq, players: R.players, keys: Object.keys(R.keys), nonces: R.nonces, hand: R.gs.hands.p2 }); }));
    throw new Error('game did not finish');
  }
  await tv.waitForSelector('.dk-tv-over:not([hidden])', { timeout: 10000 });
  await anaF.waitForSelector('.dk-over:not([hidden])', { timeout: 10000 });
  console.log('game over shown on TV and phone:', await tv.textContent('.dk-tv-over h2'));
  if (OUT) await page.screenshot({ path: OUT + 'bench-over.png' });
  await hostF.click('[data-do="again"]');
  await anaF.waitForSelector('.dk-play:not([hidden])', { timeout: 10000 });
  console.log('deal again works');
  console.log('page errors:', errors.length ? errors : 'none');
  await browser.close();
  if (errors.length) process.exit(1);
})().catch((e) => { console.error(e); process.exit(1); });
