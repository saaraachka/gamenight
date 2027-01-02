// Hairball end to end over the offline transport, through the real UI:
//   npm run build && npx vite preview --port 4173 &   then   node test/e2e/hairball.e2e.cjs [players]
// Every phone writes and votes until the final scores; a TV watches, and
// nothing on it may fall off the screen. Then the host deals a second game.
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:4173/';
const OUT = process.env.SHOTS || '';
const N = Number(process.argv[2] || 4);
const NAMES = ['Sam', 'Ana', 'Ben', 'Cleo', 'Dov', 'Esther', 'Federico', 'Gali', 'Hana', 'Ivan', 'Jo', 'Katya', 'Leo', 'Maximiliana', 'Noa', 'Oz'];
const LONG = 'A suspiciously confident goose with a law degree, and a plan';
const assert = (ok, msg) => { if (!ok) throw new Error(msg); };

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 760 } });
  const errors = [];
  const open = async (path) => { const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(String(e))); await p.goto(BASE + path); return p; };
  const code = 'HBQZ';
  const phones = [await open(`?net=local&slot=h&host=hairball&name=Sam&code=${code}`)];
  const host = phones[0];
  await host.waitForFunction(() => window.__gn?.view?.room);
  for (let i = 1; i < N; i++) {
    const p = await open(`?net=local&slot=p${i}&join=${code}&name=${NAMES[i]}&autojoin=1`);
    await p.waitForFunction(() => window.__gn?.view?.status === 'joined');
    phones.push(p);
  }
  const tv = await open(`tv/?net=local&room=${code}`);
  await tv.setViewportSize({ width: 960, height: 540 });
  await tv.waitForSelector('#lobby:not([hidden])');
  if (OUT) await tv.screenshot({ path: `${OUT}hb${N}-lobby.png` });
  const game = (p) => p.evaluate(() => { const v = window.__gn.view; return v.mine && { phase: v.mine.phase, step: v.mine.step, no: v.mine.gameNo, final: v.mine.final }; });
  const shot = {};
  async function look(g) {
    await tv.waitForFunction((s) => window.__gn.view.room.game.step === s, g.step);
    await tv.waitForTimeout(80);
    const off = await tv.evaluate(() => [...document.querySelectorAll('.hb-table :is(.hb-q, .hb-answer, .hb-seat)')].filter((e) => e.getClientRects().length).filter((e) => { const r = e.getBoundingClientRect(); return r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight; }).length);
    const overlap = await tv.evaluate(() => { const s = document.querySelector('.hb-seats').getBoundingClientRect().top; const q = document.querySelector('.hb-q').getBoundingClientRect().bottom; return [...document.querySelectorAll('.hb-answer')].filter((e) => { const r = e.getBoundingClientRect(); return r.height && (r.bottom > s || r.top < q); }).length; });
    const k = `${g.phase}${g.final ? '-final' : ''}`;
    if (OUT && !shot[k]) { shot[k] = 1; await tv.waitForTimeout(600); await tv.screenshot({ path: `${OUT}hb${N}-tv-${k}.png` }); await phones[1].screenshot({ path: `${OUT}hb${N}-phone-${k}.png` }); }
    assert(!off && !overlap, `${k}: ${off} off the TV, ${overlap} overlapping`);
  }
  await host.click('[data-do="start"]:not(:disabled)');
  await host.waitForFunction(() => window.__gn.view.mine?.phase === 'write');
  const seen = [];
  for (let guard = 0; guard < 80; guard++) {
    const g = await game(host);
    await look(g);
    seen.push(g.phase);
    if (g.phase === 'over') break;
    if (g.phase === 'result') await host.click('#overBar button, [data-do="next"]');
    else for (const [i, p] of phones.entries()) {
      await p.waitForFunction((s) => window.__gn.view.mine?.step >= s, g.step);
      for (let k = 0; k < 2; k++) {
        const now = await p.evaluate(() => { const v = window.__gn.view.mine; return { step: v.step, todo: v.todo.map((t) => t.duel), vote: v.mayVote && v.vote == null }; });
        if (now.step !== g.step) break;
        if (g.phase === 'write' && now.todo.length) {
          await p.fill('.hb-phone textarea', i % 2 || N > 8 ? `${String.fromCharCode(65 + i)}${k}${LONG.slice(0, 58)}` : `Soup ${i}${k}`);
          if (k) await p.press('.hb-phone textarea', 'Enter'); else await p.click('.hb-phone form button');
          await p.waitForFunction(([s, d]) => { const v = window.__gn.view.mine; return v.step !== s || !v.todo.some((t) => t.duel === d); }, [now.step, now.todo[0]]);
        } else if (g.phase === 'vote' && now.vote) {
          await p.click('.hb-answer:not(:disabled) >> nth=0');
          await p.click('[data-do="confirm"]');
          await p.waitForFunction((s) => { const v = window.__gn.view.mine; return v.step !== s || v.vote != null; }, now.step);
        }
      }
    }
    await host.waitForFunction((s) => window.__gn.view.mine.step !== s, g.step, { timeout: 5000 });
  }
  assert(seen.at(-1) === 'over', 'the game ends');
  // Tonight's standings: a line on the phones, a card on the TV, and the lobby after.
  await phones[1].click('#overBar [data-do="standings"]');
  assert(await phones[1].locator('#menuNight .standings li').count() === N, 'everyone is in the standings');
  if (OUT) { await phones[1].waitForTimeout(400); await phones[1].screenshot({ path: `${OUT}hb${N}-phone-standings.png` }); }
  await phones[1].click('#sheetClose');
  if (OUT) await host.screenshot({ path: `${OUT}hb${N}-host-over.png` });
  await tv.waitForSelector('#night:not([hidden]) .standings li', { timeout: 15000 });
  const off = await tv.evaluate(() => [...document.querySelectorAll('#night li, #night h2, #night p')].filter((e) => { const r = e.getBoundingClientRect(); return r.top < 0 || r.left < 0 || r.right > innerWidth || r.bottom > innerHeight; }).length);
  if (OUT) { await tv.waitForTimeout(500); await tv.screenshot({ path: `${OUT}hb${N}-tv-night.png` }); }
  assert(!off, `${off} standings rows off the TV`);
  await host.click('#overBar [data-do="lobby"]');
  await tv.waitForSelector('#lobby:not([hidden]) .players .pts');
  await host.waitForSelector('#lobby .players');
  await tv.waitForTimeout(400);
  const cut = await tv.evaluate(() => { const top = document.querySelector('.tv-controls').getBoundingClientRect().top; return [...document.querySelectorAll('#lobby li, #bigCode span, #lobbyNote, .tv-join .brand, #hostLine')].filter((e) => { const r = e.getBoundingClientRect(); return r.top < 0 || r.bottom > top; }).length; });
  assert(!cut, `${cut} things cut off in the TV lobby`);
  if (OUT) { await tv.waitForTimeout(600); await tv.screenshot({ path: `${OUT}hb${N}-tv-lobby-night.png` }); }
  await host.click('[data-do="unchoose"]');
  await phones[1].waitForSelector('#lobby .standings');
  if (OUT) await phones[1].screenshot({ path: `${OUT}hb${N}-phone-room.png`, fullPage: true });
  await host.evaluate(() => window.__gn.session?.setGame?.('hairball'));
  if (!(await host.locator('[data-do="start"]').count())) { await host.click('[data-do="choose"]').catch(() => {}); await host.click('[data-kind="party"]'); await host.click('.game-card[data-game="hairball"]'); }
  await host.click('[data-do="start"]:not(:disabled)');
  await phones[1].waitForFunction(() => window.__gn.view.mine.phase === 'write');
  assert(!errors.length, errors.join(' | '));
  console.log(`ok   ${N} players, ${seen.filter((x) => x === 'vote').length} votes, champion on TV, standings kept, second game dealt`);
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
