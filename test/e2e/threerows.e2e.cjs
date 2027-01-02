// Three Rows end to end over the offline transport, through the real UI.
//   npm run build && npx vite preview --port 4173 &   then   node test/e2e/threerows.e2e.cjs
// Host phone + one more phone + two bots + TV. Ana lays out her rows by tapping
// cards into them, tries a wrong order first, swaps, and changes her mind.
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:4173/';
const OUT = process.env.SHOTS || '';
const assert = (ok, msg) => { if (!ok) throw new Error(msg); };

(async () => {
  const { bestRows } = await import('../../src/games/threerows/bot.js');
  const browser = await chromium.launch();
  const errors = [];
  const ctx = await browser.newContext({ serviceWorkers: 'block' });
  const open = async (path, w = 390, h = 760) => {
    const p = await ctx.newPage();
    await p.setViewportSize({ width: w, height: h });
    p.on('pageerror', (e) => errors.push(String(e)));
    await p.goto(BASE + path);
    return p;
  };
  const shot = (p, n) => OUT && p.screenshot({ path: `${OUT}tr-${n}.png` });
  const code = Array.from({ length: 4 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[Math.floor(Math.random() * 24)]).join('');

  // The game list: sections, each with its games.
  const hub = await open('?net=local&slot=hub');
  await hub.click('#soloBtn');
  const sections = await hub.$$eval('#hubGrid .game-section', (l) => l.map((s) => `${s.querySelector('h2').textContent}: ${s.querySelectorAll('.game-card').length}`));
  console.log('sections:', sections.join(', '));
  assert(sections.length === 4, 'four sections');
  if (OUT) await hub.screenshot({ path: `${OUT}tr-hub.png` });
  if (OUT) { await hub.setViewportSize({ width: 390, height: 2000 }); await shot(hub, 'hub-all'); }
  await hub.close();

  const host = await open(`?net=local&slot=h&host=threerows&name=Sam&code=${code}&botspeed=0.1`);
  await host.waitForSelector('[data-do="bot"]');
  const ana = await open(`?net=local&slot=p0&join=${code}&name=Ana&autojoin=1`, 360, 640);
  await ana.waitForFunction(() => window.__gn?.view?.status === 'joined');
  const tv = await open(`tv/?net=local&room=${code}`, 1280, 720);
  await host.bringToFront();
  await host.click('[data-do="bot"]');
  await host.click('[data-do="bot"]');
  await host.click('[data-i="1"][data-opt="hands"]'); // three hands
  await host.waitForTimeout(300);
  await shot(host, 'lobby');
  await host.click('[data-do="start"]');

  await ana.bringToFront();
  await ana.waitForSelector('.tr-phone .hand .card');
  await ana.waitForTimeout(1900);
  await shot(ana, 'deal');
  const card = (c) => `.tr-phone [data-card="${c}"]`;
  const hand = await ana.evaluate(() => window.__gn.view.mine.hand);
  const want = bestRows(hand);
  const fill = async (row, cards) => { for (const c of cards) await ana.click(card(c)); await ana.click(`.tr-lbl[data-row="${row}"]`); };
  await ana.click(card(want.back[0]));
  await ana.waitForTimeout(250);
  await shot(ana, 'picked');
  await ana.click(card(want.back[0]));
  // Middle and back the wrong way round: refused, in words, and nothing is sent.
  await fill('front', want.front);
  await fill('middle', want.back);
  await ana.waitForTimeout(250);
  await shot(ana, 'half');
  await fill('back', want.middle);
  await ana.click('[data-do="set"]');
  const why = await ana.textContent('.tr-phone .info:not(:empty)');
  console.log('wrong order:', why);
  assert(/at least as strong/.test(why), 'says what is wrong');
  assert(!(await ana.evaluate(() => window.__gn.view.mine.set)), 'nothing locked');
  await shot(ana, 'wrong');
  // A refresh keeps the layout.
  await ana.reload();
  await ana.waitForSelector('.tr-row[data-row="back"] .card');
  assert(await ana.$$eval('.tr-rows .card', (l) => l.length) === 13, 'rows survive a refresh');
  // Swap one card, then start over and lay it out right.
  await ana.click(card(want.back[0]));
  await ana.click(card(want.middle[0]));
  assert(await ana.$(`.tr-row[data-row="back"] [data-card="${want.back[0]}"]`), 'two taps swap');
  await ana.click('[data-r="clear"]');
  await ana.click(card(want.front[0]));
  await ana.click('.tr-lbl[data-row="back"]');
  await ana.click(card(want.front[0]));
  await ana.click('[data-do="take"]');
  assert(await ana.$(`.hand [data-card="${want.front[0]}"]`), 'take back');
  for (const r of ['back', 'middle', 'front']) await fill(r, want[r]);
  await shot(ana, 'full');
  await ana.click('[data-do="set"]');
  await ana.waitForSelector('[data-do="unset"]:not(:disabled)');
  await shot(ana, 'locked');
  await ana.click('[data-do="unset"]');
  await ana.waitForSelector('[data-do="set"]:not(:disabled)');
  await ana.click('[data-do="set"]');
  await ana.waitForSelector('[data-do="unset"]');
  await tv.waitForFunction(() => window.__gn.view.room.game.waiting.length === 1);
  await shot(tv, 'tv-arrange');

  const suggest = async (p) => {
    await p.bringToFront();
    await p.waitForSelector('.tr-play:not([hidden]) [data-r="suggest"]');
    await p.click('[data-r="suggest"]');
    await p.click('[data-do="set"]');
  };
  await suggest(host);
  await tv.bringToFront();
  await tv.waitForTimeout(3000);
  await shot(tv, 'tv-rows');
  await tv.waitForTimeout(4000);
  await shot(tv, 'tv-points');
  await ana.bringToFront();
  await ana.waitForFunction(() => document.querySelector('.tr-reveal .tr-totals .tr-pts'));
  await shot(ana, 'points');
  if (OUT) { await ana.setViewportSize({ width: 360, height: 1100 }); await shot(ana, 'points-all'); await ana.setViewportSize({ width: 360, height: 640 }); }

  for (let h = 2; h <= 3; h++) {
    await host.bringToFront();
    await host.click('#overBar [data-do="next"]');
    await suggest(ana);
    await suggest(host);
    await host.waitForSelector('#overBar [data-do="next"]');
  }
  await host.click('#overBar [data-do="next"]');
  await host.waitForSelector('.tr-over:not([hidden])');
  await host.waitForTimeout(400);
  await shot(host, 'over');
  await tv.bringToFront();
  await tv.waitForSelector('.tr-tv-over:not([hidden])');
  await shot(tv, 'tv-over');
  console.log('over:', await tv.textContent('.tr-tv-over h2'));
  const g = await host.evaluate(() => window.__gn.view.room.game.players.map((p) => p.score));
  assert(g.reduce((a, b) => a + b, 0) === 0, 'scores sum to zero');
  await host.bringToFront();
  await host.click('#overBar [data-do="again"]');
  await host.waitForFunction(() => window.__gn.view.room.game.gameNo === 2);
  await host.click('#menuBtn');
  await host.click('[data-m="how"]');
  await host.waitForTimeout(300);
  await shot(host, 'howto');
  console.log('page errors:', errors.length ? errors : 'none');
  await browser.close();
  process.exit(errors.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
