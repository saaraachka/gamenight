// The word games through a whole room over the offline transport, and the two
// things they ask of the host: load the dictionary first, and let bots keep
// thinking while everyone else is busy.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHost } from '../../src/core/host.js';
import { createClient } from '../../src/core/client.js';
import { loadWords, wordsFrom } from '../../src/core/words/index.js';
import { chooseBotAction as crossBot } from '../../src/games/crosspatch/bot.js';
import { registry, device, net, until, sleep, freshCode } from '../helpers.js';

const open = new Set();
after(() => { for (const c of open) c.close(); });
const track = (x) => { open.add(x); return x; };

async function room(game) {
  const code = freshCode();
  const N = net();
  const H = await device('Host');
  await N.db.createRoom({ code, game, token: 'tok-' + code, hostKey: H.keys.publicJwk, hostName: 'Host' });
  const host = track(await createHost({ code, token: 'tok-' + code, registry, net: N, store: H.store, me: H.me, keys: H.keys, gameId: game }));
  const P = await device('Ana');
  const phone = track(await createClient({ code, role: 'player', net: N, me: P.me, keys: P.keys }));
  await until(() => phone.view().status === 'joined', { what: 'phone seated' });
  return { host, phone, N, H, code };
}

test('a word game waits for its dictionary, then starts', async () => {
  const { host, phone } = await room('crosspatch');
  const early = host.start();
  if (early) assert.match(early, /still loading/);
  await loadWords();
  if (early) assert.equal(host.start(), null);
  host.close(); phone.close();
});

test('Crosspatch: host, phone and bot play to the end', async () => {
  await loadWords();
  const { host, phone } = await room('crosspatch');
  host.setBotSpeed(0.002);
  host.addBot();
  assert.equal(host.start(), null);
  await until(() => phone.view().mine?.rack?.length === 7, { what: 'a rack' });
  const t0 = Date.now();
  let sent = 0;
  while (host.view().room.phase !== 'over') {
    assert.ok(Date.now() - t0 < 60000, 'did not finish');
    const gs = host.room.gs;
    const me = host.view().you;
    if (gs.turn === me) assert.equal(host.act(crossBot(gs, me)), null);
    const v = phone.view().mine;
    if (v?.turn === v?.you && v.turnNo === gs.turnNo && sent !== v.turnNo) { sent = v.turnNo; await phone.act(crossBot(gs, v.you)); }
    await sleep(5);
  }
  await until(() => phone.view().room.phase === 'over', { what: 'phone sees the end' });
  assert.ok(phone.view().room.night.rows.length === 2);
  host.close(); phone.close();
});

test('Letter Litter: bots keep building while a phone never stops moving tiles', async () => {
  await loadWords();
  const { host, phone } = await room('litter');
  host.setBotSpeed(0.02); // a step every 0.3 s or so
  host.addBot();
  assert.equal(host.start(), null);
  await until(() => phone.view().mine?.hand?.length === 15, { what: 'tiles' });
  const id = phone.view().mine.hand[0].id;
  let x = 0;
  const bot = () => host.view().room.game.players.find((p) => p.bot);
  const t0 = Date.now();
  while (bot().grid.length < 4) {
    assert.ok(Date.now() - t0 < 8000, 'the bot was starved');
    await phone.act({ type: 'layout', at: { [id]: [x = (x + 1) % 9, 0] } });
    await sleep(40);
  }
  host.close(); phone.close();
});

test('Anagrams: words from a phone count, and a reloaded host carries on', async () => {
  await loadWords();
  const { host, phone, N, H, code } = await room('anagrams');
  assert.equal(host.start(), null);
  await until(() => phone.view().mine?.letters, { what: 'letters' });
  const w = wordsFrom(phone.view().mine.letters).slice(0, 2);
  await phone.act({ type: 'words', round: 1, words: w });
  await until(() => phone.view().mine.mine.length === 2, { what: 'words counted' });
  host.close();
  const again = track(await createHost({ code, token: 'tok-' + code, registry, net: N, store: H.store, me: H.me, keys: H.keys }));
  assert.equal(again.view().room.phase, 'playing');
  const before = again.view().room.game.players[1].count;
  assert.equal(before, 2);
  again.close(); phone.close();
});
