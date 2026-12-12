// Scala 40 end to end over the offline transport, through the real UI.
//   npm run build && npx vite preview --port 4173 &   then   node test/e2e/scala40.e2e.cjs
// Host phone + one more phone + one bot + TV on the dev bench. Each human move
// is worked out from what that phone sees (the bot's own strategy), then made
// by tapping: draw or take, select cards and Lay down, tap a meld to add or
// swap, tap a table card to borrow it, select a card and Discard.
// MATCH=one plays a single hand (quicker); the default plays to 101 and taps
// "Next hand" between hands.
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:4173/';
const OUT = process.env.SHOTS || '';
const ONE = process.env.MATCH === 'one';

/** Rebuild just enough engine state from a phone's view for the bot to plan. */
function policy(view, chooseBotAction) {
  const g = view?.room?.game;
  const m = view?.mine;
  if (view?.sending || g?.phase !== 'playing' || !m?.hand || g.turn?.pid !== m.you) return null;
  const me = g.players.find((p) => p.id === m.you);
  const s = {
    phase: g.phase, settings: g.settings, turn: { ...g.turn, card: m.drew ?? g.turn.card },
    hands: { [m.you]: m.hand }, melds: g.melds, nextMeldId: g.nextMeldId,
    opened: { [m.you]: me.opened }, discard: g.discardTop ? [g.discardTop] : [],
  };
  return chooseBotAction(s, m.you);
}

// Runs inside a phone frame: make the move by tapping. Returns what it did, or
// an error string with what the phone said.
const TAP = (a) => {
  const root = document.querySelector('.s4-phone');
  const q = (s) => root.querySelector(s);
  const tap = (s) => { const el = q(s); if (!el) throw new Error('missing ' + s); el.click(); };
  const info = () => q('[data-r="info"]')?.textContent || '';
  const card = (c) => `.hand .card[data-card="${c}"]`;
  try {
    if (a.type === 'draw') { tap(`.actions [data-do="${a.from === 'discard' ? 'take' : 'draw'}"]`); return 'draw:' + a.from; }
    if (a.type === 'putBack') { tap('.actions [data-do="putBack"]'); return 'putBack'; }
    const used = { meld: 0, add: 0, swap: 0, take: 0 };
    for (const op of a.ops) {
      if (op.op === 'take') {
        tap(`.melds .meld[data-meld="${op.meld}"] .card[data-card="${op.card}"]`);
      } else if (op.op === 'meld') {
        for (const c of op.cards) tap(card(c));
        tap('.actions [data-do="meld"]');
      } else {
        for (const c of op.cards || [op.card]) tap(card(c));
        tap(`.melds .meld[data-meld="${op.meld}"]`);
        if (q('.actions [data-do="choiceAdd"]')) tap(`.actions [data-do="${op.op === 'swap' ? 'choiceSwap' : 'choiceAdd'}"]`);
      }
      if (q('[data-r="info"] .err')) return 'err after ' + op.op + ': ' + info();
      used[op.op]++;
    }
    tap(card(a.discard));
    if (!q('.actions [data-do="discard"]')) return 'err: no Discard button: ' + info() + ' / ' + q('.actions').textContent;
    tap('.actions [data-do="discard"]');
    return 'turn:' + Object.entries(used).filter(([, n]) => n).map(([k, n]) => `${k}${n}`).join(',');
  } catch (e) { return 'err: ' + e.message + ' / ' + info(); }
};

(async () => {
  const { chooseBotAction } = await import('../../src/games/scala40/bot.js');
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(BASE + 'dev.html?game=scala40&phones=1&botspeed=0.1');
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
  if (ONE) await host.click('[data-opt="target"][data-i="2"]');
  await tv.waitForFunction(() => window.__gn?.view?.room?.players?.length === 3, null, { timeout: 10000 });
  console.log('lobby: 3 players, TV sees them; target', await host.evaluate(() => window.__gn.view.room.settings.target));

  await ana.click('#menuBtn'); await ana.click('[data-m="how"]');
  const how = await ana.evaluate(() => ({ title: document.getElementById('howTitle').textContent, minis: document.querySelectorAll('#howBody .card.mini').length }));
  console.log('how to play:', JSON.stringify(how));
  await page.waitForTimeout(400);
  if (OUT) await page.screenshot({ path: OUT + 's4-howto.png' });
  await ana.click('#howClose');

  await host.click('[data-do="start"]');
  await ana.waitForFunction(() => window.__gn?.view?.mine?.hand?.length >= 13, null, { timeout: 10000 });
  await tv.waitForSelector('.s4-table .side-seat .name');
  console.log('started: Ana has her cards, TV shows the seats');

  const tally = {};
  let hands = 0, shots = 0, lastKey = {};
  const t0 = Date.now();
  for (;;) {
    const room = await host.evaluate(() => ({ phase: window.__gn.view.room.phase, gp: window.__gn.view.room.game?.phase })).catch(() => ({}));
    if (room.phase === 'over') break;
    if (Date.now() - t0 > 420000) throw new Error('match did not finish');
    if (room.gp === 'roundOver') {
      await ana.waitForSelector('.s4-over:not([hidden])', { timeout: 10000 });
      await tv.waitForSelector('.s4-tv-over:not([hidden])', { timeout: 10000 });
      if (!hands && OUT) { await page.waitForTimeout(500); await page.screenshot({ path: OUT + 's4-scored.png' }); }
      hands++;
      await host.click('[data-do="next"]');
      await host.waitForFunction(() => window.__gn.view.room.game?.phase !== 'roundOver', null, { timeout: 10000 });
      continue;
    }
    for (const [name, f] of [['host', host], ['ana', ana]]) {
      const view = await f.evaluate(() => JSON.parse(JSON.stringify(window.__gn.view))).catch(() => null);
      const a = policy(view, chooseBotAction);
      if (!a) continue;
      const key = `${view.room.seq}`;
      if (lastKey[name] === key) continue; // wait for the host to answer the last move
      lastKey[name] = key;
      const r = await f.evaluate(TAP, a);
      if (r.startsWith('err')) throw new Error(`${name}: ${r}\naction: ${JSON.stringify(a)}`);
      const kind = r.split(':')[0] === 'turn' && r.length > 5 ? r : r.split(':')[0];
      tally[kind] = (tally[kind] || 0) + 1;
      if (OUT && shots < 2 && r.startsWith('turn:') && r.length > 5) {
        shots++;
        await page.waitForTimeout(700);
        await page.screenshot({ path: OUT + `s4-game${shots}.png` });
      }
    }
    await page.waitForTimeout(120);
  }
  await ana.waitForSelector('.s4-over:not([hidden])', { timeout: 10000 });
  await tv.waitForSelector('.s4-tv-over:not([hidden])', { timeout: 10000 });
  const overTv = await tv.textContent('.s4-tv-over h2');
  const overAna = await ana.textContent('.s4-over h2');
  console.log(`over after ${hands} Next hand taps. TV: "${overTv}", Ana: "${overAna}"`);
  console.log('tapped moves:', JSON.stringify(tally));
  if (OUT) { await page.waitForTimeout(600); await page.screenshot({ path: OUT + 's4-over.png' }); }

  await host.click('[data-do="again"]');
  await ana.waitForFunction(() => window.__gn?.view?.room?.game?.matchNumber === 2, null, { timeout: 10000 });
  const t = await host.evaluate(() => window.__gn.view.room.game.players.map((p) => `${p.name}:${p.wins}w/${p.score}`).join(' '));
  console.log('deal again works; wins carried, scores reset:', t);
  console.log('page errors:', errors.length ? errors : 'none');
  await browser.close();
  process.exit(errors.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
