// Three Rows through a whole room over the offline transport: host phone, one
// more phone and two bots, to the end and into a second game.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHost } from '../../src/core/host.js';
import { createClient } from '../../src/core/client.js';
import { bestRows } from '../../src/games/threerows/bot.js';
import { registry, device, net, until, sleep, freshCode } from '../helpers.js';

const open = new Set();
after(() => { for (const c of open) c.close(); });
const track = (x) => { open.add(x); return x; };

test('Three Rows: host + phone + 2 bots play a whole game', async () => {
  const code = freshCode();
  const N = net();
  const H = await device('Host');
  await N.db.createRoom({ code, game: 'threerows', token: 'tok-' + code, hostKey: H.keys.publicJwk, hostName: 'Host' });
  const host = track(await createHost({ code, token: 'tok-' + code, registry, net: N, store: H.store, me: H.me, keys: H.keys, gameId: 'threerows' }));
  host.setBotSpeed(0.005);
  const P = await device('Ana');
  const phone = track(await createClient({ code, role: 'player', net: N, me: P.me, keys: P.keys }));
  await until(() => phone.view().status === 'joined', { what: 'phone seated' });
  host.addBot();
  host.addBot();
  assert.equal(host.start(), null);
  await until(() => phone.view().mine?.hand?.length === 13, { what: 'phone got 13 cards' });

  const t0 = Date.now();
  let hands = 0;
  let sent = '';
  while (host.view().room.phase !== 'over') {
    assert.ok(Date.now() - t0 < 30000, 'game did not finish');
    const g = host.view().room.game;
    if (g.phase === 'reveal') {
      await until(() => phone.view().mine?.sets && phone.view().mine.handNo === g.handNo, { what: 'phone sees the cards' });
      hands++;
      assert.equal(host.nextRound(), null);
      continue;
    }
    assert.equal(g.sets, null, 'cards stay private while people arrange');
    const h = host.view().mine;
    if (!h.set) host.act({ type: 'set', ...bestRows(h.hand) });
    const v = phone.view().mine;
    if (v?.phase === 'arrange' && !v.set && sent !== v.hand.join()) { sent = v.hand.join(); await phone.act({ type: 'set', ...bestRows(v.hand) }); }
    await sleep(10);
  }
  assert.equal(hands, 5);
  const g = host.view().room.game;
  assert.equal(g.players.reduce((t, p) => t + p.score, 0), 0);
  await until(() => phone.view().room.phase === 'over', { what: 'phone sees the end' });
  assert.equal(host.dealAgain(), null);
  const g2 = host.view().room.game;
  assert.equal(g2.gameNo, 2);
  assert.equal(g2.players.find((p) => p.id === g.champions[0]).wins, 1);
  phone.close();
  host.close();
});
