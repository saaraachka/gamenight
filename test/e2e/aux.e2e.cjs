// Pass the Aux end to end over the offline transport, through the real UI:
//   npm run build && npx vite preview --port 4173 &   then   node test/e2e/aux.e2e.cjs [players]
// The song search is faked. One phone is lost halfway and its player gets the
// seat back from a browser the room has never seen.
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:4173/';
const OUT = process.env.SHOTS || '';
const N = Number(process.argv[2] || 4);
const NAMES = ['Sam', 'Ana', 'Ben', 'Cleo', 'Dov', 'Esther', 'Federico', 'Gali', 'Hana', 'Ivan', 'Jo', 'Katya', 'Leo', 'Maximiliana', 'Noa', 'Oz'];
const assert = (ok, msg) => { if (!ok) throw new Error(msg); };
function wav(seconds) {
  const n = 8000 * seconds; const b = Buffer.alloc(44 + n, 128);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(n, 40);
  return b;
}
const COLORS = ['#E0464E', '#2F9E66', '#3F7FD6', '#9A6AF2', '#E0A800'];

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 760 } });
  const errors = [];
  let appleDown = false;
  await ctx.route('https://itunes.apple.com/**', (r) => {
    if (appleDown) return r.abort();
    const t = new URL(r.request().url()).searchParams.get('term');
    const base = 1000 + [...t].reduce((a, c) => a * 31 % 9973 + c.charCodeAt(0), 0) * 10;
    return r.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { results: Array.from({ length: 6 }, (_, i) => ({ trackId: base + i, trackName: i === 1 ? `${t} (The Extremely Long Extended Warehouse Remix, Remastered)` : `${t} ${i}`, artistName: i ? 'Somebody & The Others' : 'The Band', artworkUrl100: `https://is1-ssl.mzstatic.com/${i}/100x100bb.jpg`, previewUrl: `https://audio-ssl.itunes.apple.com/${base + i}.wav` })) } });
  });
  await ctx.route('https://api.deezer.com/**', (r) => {
    const cb = new URL(r.request().url()).searchParams.get('callback');
    return r.fulfill({ contentType: 'text/javascript', body: `${cb}({"data":[{"id":77,"title":"From Deezer","artist":{"name":"D"},"album":{"cover_medium":""},"preview":"https://cdnt-preview.dzcdn.net/x.wav"}]})` });
  });
  await ctx.route(/mzstatic\.com/, (r) => r.fulfill({ contentType: 'image/svg+xml', body: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><path fill="${COLORS[Number(r.request().url().match(/com\/(\d)/)[1]) % 5]}" d="M0 0h9v9H0z"/></svg>` }));
  await ctx.route(/audio-ssl|dzcdn/, (r) => r.fulfill({ contentType: 'audio/wav', body: wav(30) }));
  const open = async (path) => { const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(String(e))); await p.goto(BASE + path); return p; };
  const code = 'AXQZ';
  const host = await open(`?net=local&slot=h&host=aux&name=Sam&code=${code}`);
  await host.waitForFunction(() => window.__gn?.view?.room);
  const phones = [host];
  for (let i = 1; i < N; i++) {
    const p = await open(`?net=local&slot=p${i}&join=${code}&name=${NAMES[i]}&autojoin=1`);
    await p.waitForFunction(() => window.__gn?.view?.status === 'joined');
    phones.push(p);
  }
  const tv = await ctx.newPage();
  tv.on('pageerror', (e) => errors.push(String(e)));
  // Real TVs refuse sound until a button is pressed; headless Chromium doesn't.
  await tv.addInitScript(() => {
    let pressed = false;
    window.addEventListener('keydown', () => (pressed = true), { capture: true });
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () { return pressed ? play.call(this) : Promise.reject(new DOMException('no', 'NotAllowedError')); };
  });
  await tv.goto(`${BASE}tv/?net=local&room=${code}`);
  await tv.setViewportSize({ width: 960, height: 540 });
  await tv.waitForSelector('#lobby:not([hidden])');
  const shot = async (p, k) => { if (OUT) { await p.waitForTimeout(350); await p.screenshot({ path: `${OUT}ax${N}-${k}.png` }); } };
  const phase = (p, s) => p.waitForFunction((x) => window.__gn.view.mine?.phase === x, s);
  async function fits(k) {
    await tv.waitForTimeout(200);
    const bad = await tv.evaluate(() => {
      const top = document.querySelector('.ax-seats').getBoundingClientRect().top;
      const q = document.querySelector('.ax-q'); const bottom = q.hidden ? 0 : q.getBoundingClientRect().bottom;
      return [...document.querySelectorAll('.ax-table :is(.ax-q, .ax-song, .ax-seat, .ax-now > *)')].filter((e) => e.getClientRects().length).filter((e) => { const r = e.getBoundingClientRect(); return r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight || (e.matches('.ax-song, .ax-now > *') && (r.bottom > top + 1 || r.top < bottom - 1)); }).length;
    });
    if (bad) await tv.screenshot({ path: `/tmp/ax-bad-${k}.png` });
    assert(!bad, `${k}: ${bad} things don't fit on the TV`);
  }
  async function pick(p, text, nth) {
    await p.fill('.ax-phone input', text);
    await p.press('.ax-phone input', 'Enter');
    await p.click(`.ax-list [data-sel] >> nth=${nth}`);
  }

  await host.click('[data-do="start"]:not(:disabled)');
  for (let round = 1; round <= 3; round++) {
    for (const p of phones) await phase(p, 'pick');
    await fits('pick');
    if (round === 1) { await shot(tv, 'tv-pick'); await shot(phones[1], 'phone-pick'); }
    if (round === 2) appleDown = true; // the other service steps in
    for (const [i, p] of phones.entries()) {
      await pick(p, round === 2 ? `down ${i}` : `tune ${i}`, round === 2 ? 0 : i % 2);
      if (round === 1 && i === 1) {
        await p.click('.ax-song .ax-play >> nth=1');
        await p.waitForSelector('.ax-play[aria-label^="Pause"]');
        await shot(p, 'phone-results');
      }
      await p.click('[data-do="confirm"]');
      if (i < N - 1) await p.waitForFunction(() => window.__gn.view.mine.pick || window.__gn.view.mine.phase !== 'pick');
      if (round === 1 && i === 1) await shot(p, 'phone-in');
      if (round === 1 && i === 0) { // change of mind
        await p.click('[data-do="change"]'); await pick(p, 'better', 0); await p.click('[data-do="confirm"]');
        await p.waitForFunction(() => window.__gn.view.mine.pick?.title === 'better 0');
      }
    }
    appleDown = false;
    await phase(host, 'listen');
    if (round === 1) {
      // No press on the TV yet, so its browser blocks sound: one press fixes it.
      await tv.waitForSelector('[data-do="play"]');
      await shot(tv, 'tv-blocked');
      await tv.keyboard.press('Enter');
      await tv.waitForSelector('.ax-bar');
      await tv.waitForTimeout(700);
      assert(await tv.evaluate(() => Number(document.querySelector('.ax-bar i').style.transform.match(/[\d.]+/)[0]) > 0), 'the clip moves on the TV');
      await shot(tv, 'tv-listen'); await shot(phones[1], 'phone-listen'); await shot(host, 'host-listen');
      assert(await phones[1].getAttribute('.ax-here', 'aria-checked') === 'false', 'quiet phones with a TV on');
      await phones[1].click('[data-do="here"]');
      await phones[1].waitForSelector('.ax-now .ax-play[aria-label^="Pause"]');
      // Ana's phone is lost: private tab, new browser, same name.
      const last = phones[N - 1]; const was = await last.evaluate(() => window.__gn.view.you);
      await last.close();
      await host.waitForFunction((pid) => { const v = window.__gn.view; return !v.online.has(v.room.players.find((p) => p.id === pid).dev); }, was);
      const again = await open(`?net=local&slot=new&join=${code}&name=Somebody&autojoin=1`);
      await again.waitForSelector('#msgPick [data-seat]');
      await shot(again, 'phone-rejoin');
      await again.click('#msgPick [data-seat] >> nth=0');
      await again.waitForFunction((pid) => window.__gn.view?.you === pid && window.__gn.view.mine?.phase === 'listen', was);
      phones[N - 1] = again;
    }
    for (let g = 0; g < 20 && await host.evaluate(() => window.__gn.view.mine.phase) === 'listen'; g++) {
      await fits('listen');
      const a = await host.evaluate(() => window.__gn.view.mine.at + window.__gn.view.mine.phase);
      await host.click('#overBar [data-do="next"]');
      await host.waitForFunction((x) => window.__gn.view.mine.at + window.__gn.view.mine.phase !== x, a);
    }
    const ph = await host.evaluate(() => window.__gn.view.mine.phase);
    if (round === 2) assert(ph === 'reveal', 'everyone picked the same song: nothing to vote on');
    if (ph === 'vote') {
      await phase(phones[1], 'vote');
      await tv.waitForSelector('[data-phase="vote"]');
      await fits('vote');
      if (round === 1) { await shot(tv, 'tv-vote'); await shot(phones[1], 'phone-vote'); }
      for (const p of phones) {
        await phase(p, 'vote');
        await p.click('.ax-list [data-sel]:not(:disabled) >> nth=0');
        await p.click('[data-do="confirm"]');
        await p.waitForFunction(() => window.__gn.view.mine.vote != null || window.__gn.view.mine.phase !== 'vote');
      }
    }
    await phase(phones[1], 'reveal');
    await tv.waitForSelector('[data-phase="reveal"]');
    await fits('reveal');
    if (round === 1) { await shot(tv, 'tv-reveal'); await shot(phones[1], 'phone-reveal'); }
    await host.click('#overBar [data-do="next"]');
  }
  await phase(phones[1], 'over');
  await tv.waitForSelector('[data-phase="over"]');
  await fits('over');
  await shot(tv, 'tv-over'); await shot(phones[1], 'phone-over');
  // Removed by mistake: straight back in.
  await host.click('#overBar [data-do="lobby"]');
  const pid = await phones[1].evaluate(() => window.__gn.view.you);
  await host.click(`[data-kick="${pid}"]`);
  await phones[1].waitForSelector('#msgRetry:not([hidden])');
  await shot(phones[1], 'phone-removed');
  await phones[1].click('#msgRetry');
  await phones[1].waitForSelector('#lobby:not([hidden]) .players');
  assert(!errors.length, errors.join(' | '));
  console.log(`ok   ${N} players, music after one press on the TV, second music service, seat taken back, removed and back in`);
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
