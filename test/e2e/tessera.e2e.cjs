// Tessera end to end over the offline transport, through the real UI.
//   npm run build && npx vite preview --port 4173 &   then   node test/e2e/tessera.e2e.cjs
// Host phone + one more phone + one bot + TV on the dev bench. On a human's
// turn the move is planned in Node with the bot search, then carried out on
// the phone only by tapping: tap a tile, then tap the "new set" strip or a set
// to add it there; then Commit. No move means Draw. Plays one round to the
// end, then the host taps "Next round".
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:4173/';
const OUT = process.env.SHOTS || '';

// In the phone frame: rebuild the board as `target` by tapping, then Commit.
const BUILD = (target) => {
  const root = document.querySelector('.ts-phone');
  const play = root.querySelector('.ts-play');
  const tap = (el) => {
    const r = el.getBoundingClientRect();
    const o = { bubbles: true, pointerId: 1, pointerType: 'mouse', button: 0, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
    el.dispatchEvent(new PointerEvent('pointerdown', o));
    el.dispatchEvent(new PointerEvent('pointerup', o));
    play.dispatchEvent(new MouseEvent('click', { bubbles: true })); // the click a real tap ends with
  };
  const tileEl = (id) => root.querySelector(`.sets .tile[data-id="${id}"], .rack .tile[data-id="${id}"]`);
  const setsNow = () => [...root.querySelectorAll('.sets .set[data-set]')].map((s) => [...s.querySelectorAll(':scope > .tile[data-id]')].map((t) => t.dataset.id));
  const key = (ids) => [...ids].sort().join(',');
  // Sets the plan keeps exactly as they are stay put (before a first meld that's all of the table).
  const have = setsNow().map(key);
  const todo = [];
  for (const t of target) {
    const i = have.indexOf(key(t));
    if (i >= 0) have[i] = null;
    else todo.push(t);
  }
  let taps = 0;
  for (const t of todo) {
    tap(tileEl(t[0]));
    root.querySelector('[data-r="newSet"]').click();
    taps++;
    const idx = root.querySelectorAll('.sets .set[data-set]').length - 1;
    for (const id of t.slice(1)) {
      tap(tileEl(id));
      root.querySelector(`.sets .set[data-set="${idx}"]`).click();
      taps++;
    }
  }
  const commit = root.querySelector('[data-r="commit"]');
  if (commit.disabled) return { taps, committed: false };
  commit.click();
  return { taps, committed: true };
};

(async () => {
  const { findMove } = await import('../../src/games/tessera/bot.js');
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(BASE + 'dev.html?game=tessera&phones=1&botspeed=0.15');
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
  const how = await ana.evaluate(() => ({ title: document.getElementById('howTitle').textContent, minis: document.querySelectorAll('#howBody .tile.mini').length }));
  console.log('how to play:', JSON.stringify(how));
  if (how.minis < 10) throw new Error('how-to tiles missing');
  if (OUT) { await page.waitForTimeout(400); await page.screenshot({ path: OUT + 'ts-howto.png' }); }
  await ana.click('#howClose');

  await host.click('[data-do="start"]');
  await ana.waitForFunction(() => window.__gn?.view?.mine?.rack?.length === 14, null, { timeout: 10000 });
  await tv.waitForSelector('.ts-table .player .name');
  console.log('started: Ana has 14 tiles, TV shows the seats');

  const counts = { commit: 0, draw: 0, taps: 0, rejected: 0 };
  let shot = 0;
  const t0 = Date.now();
  for (;;) {
    if (Date.now() - t0 > 400000) throw new Error('round did not finish');
    const phase = await host.evaluate(() => window.__gn?.view?.room?.phase).catch(() => null);
    if (phase === 'over') break;
    for (const f of [host, ana]) {
      const s = await f.evaluate(() => {
        const v = window.__gn?.view;
        const g = v?.room?.game;
        if (!g || g.phase !== 'playing' || g.currentPlayerId !== v.mine?.you || v.sending) return null;
        if (document.querySelector('.ts-phone [data-r="commit"]')?.textContent === 'Checking…') return null;
        return { board: g.board.map((b) => b.tiles), rack: v.mine.rack, hasMelded: v.mine.hasMelded, strict: g.settings.strictJokers, turn: g.turnNumber };
      }).catch(() => null);
      if (!s) continue;
      const move = findMove({ board: s.board, rack: s.rack, hasMelded: s.hasMelded, strictJokers: s.strict, budgetMs: 300 });
      if (move) {
        const r = await f.evaluate(BUILD, move.sets);
        counts.taps += r.taps;
        if (r.committed) counts.commit++;
        if (OUT && shot < 2 && (counts.commit === 1 || counts.commit === 8)) {
          shot++;
          await page.waitForTimeout(300);
          await page.screenshot({ path: OUT + `ts-game${shot}.png` });
        }
      }
      if (!move) {
        await f.click('.ts-phone [data-r="draw"]');
        counts.draw++;
      }
      // Wait for the turn to move on, or for a rejection.
      const res = await f.waitForFunction((turn) => {
        const g = window.__gn?.view?.room?.game;
        if (!g || g.phase !== 'playing' || g.turnNumber !== turn) return 'moved';
        if (document.querySelector('.ts-phone .info .errors')) return 'rejected';
        return false;
      }, s.turn, { timeout: 10000 }).then((h) => h.jsonValue()).catch(() => 'stuck');
      if (res !== 'moved') {
        counts.rejected++;
        const msg = await f.textContent('.ts-phone .info').catch(() => '');
        console.log('move not taken:', res, msg);
        await f.click('.ts-phone [data-r="reset"]').catch(() => {});
        await f.click('.ts-phone [data-r="draw"]').catch(() => {});
      }
    }
    await page.waitForTimeout(120);
  }
  await ana.waitForSelector('.ts-over:not([hidden])', { timeout: 10000 });
  await tv.waitForSelector('.ts-tv-over:not([hidden])', { timeout: 10000 });
  const tvTitle = await tv.textContent('.ts-tv-over h2');
  const anaTitle = await ana.textContent('.ts-over h2');
  console.log(`round over. TV: "${tvTitle}", Ana: "${anaTitle}"`);
  console.log('moves:', JSON.stringify(counts));
  if (OUT) { await page.waitForTimeout(2200); await page.screenshot({ path: OUT + 'ts-over.png' }); }
  if (counts.commit < 3) throw new Error('too few commits by tapping');
  if (counts.rejected > 2) throw new Error('moves were rejected');

  const btn = (await host.textContent('[data-do="again"]')).trim();
  await host.click('[data-do="again"]');
  await ana.waitForFunction(() => window.__gn?.view?.room?.game?.round === 2 && window.__gn.view.mine?.rack?.length === 14, null, { timeout: 10000 });
  const tally = await host.evaluate(() => window.__gn.view.room.game.players.map((p) => `${p.name}:${p.score}`).join(' '));
  console.log(`"${btn}" deals round 2; scores carried:`, tally);
  console.log('page errors:', errors.length ? errors : 'none');
  await browser.close();
  process.exit(errors.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
