// Big Two through a whole room over the offline transport: host phone, one
// more phone and two bots. Hands stay private, the game ends, points carry on.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHost } from '../../src/core/host.js';
import { createClient } from '../../src/core/client.js';
import { openBus } from '../../src/core/net/local.js';
import { playableCombos } from '../../src/games/bigtwo/combos.js';
import bigtwo from '../../src/games/bigtwo/rules.js';
import { registry, device, net, until, sleep, freshCode } from '../helpers.js';

const open = new Set();
after(() => { for (const c of open) c.close(); });
const track = (x) => { open.add(x); return x; };

/** A phone's move from what it can see: the cheapest legal play, else pass. */
function policy(v) {
  const L = v?.legal;
  if (!L?.myTurn || v.phase !== 'playing') return null;
  const opts = playableCombos(v.hand, L.toBeat, L.mustInclude).sort((a, b) => a.tier - b.tier || a.key - b.key);
  if (opts.length && (!L.canPass || Math.random() < 0.8)) return { type: 'play', cards: opts[0].cards };
  return L.canPass ? { type: 'pass' } : null;
}

test('Big Two: host + phone + 2 bots play a full game; hands stay private', async () => {
  const code = freshCode();
  const N = net();
  const H = await device('Host');
  await N.db.createRoom({ code, game: 'bigtwo', token: 'tok-' + code, hostKey: H.keys.publicJwk, hostName: 'Host' });
  const host = track(await createHost({ code, token: 'tok-' + code, registry, net: N, store: H.store, me: H.me, keys: H.keys, gameId: 'bigtwo' }));
  host.setBotSpeed(0.005);
  const P = await device('Ana');
  const phone = track(await createClient({ code, role: 'player', net: N, me: P.me, keys: P.keys }));
  await until(() => phone.view().status === 'joined', { what: 'phone seated' });
  host.addBot();
  host.addBot();
  assert.equal(host.view().room.players.length, 4);
  assert.equal(host.start(), null);
  await until(() => phone.view().mine?.hand?.length === 13, { what: 'phone got 13 cards' });

  // A snoop on the channel sees counts, never cards in hand.
  const snoop = track(openBus({ code, meta: { pk: 'tv:snoop', role: 'tv', dev: 'snoop' } }));
  const seen = [];
  snoop.on('message', (m) => m.t === 'state' && seen.push(m));
  await sleep(50);
  snoop.send({ t: 'sync' });
  await until(() => seen.length > 0, { what: 'snoop sees a state' });
  const pub = seen.at(-1).room;
  const onTable = pub.game.trick.reduce((t, x) => t + x.cards.length, 0);
  assert.ok(pub.game.players.every((p) => typeof p.count === 'number' && p.count <= 13));
  assert.ok(pub.game.players.reduce((t, p) => t + p.count, 0) <= 52 - onTable);
  assert.equal(JSON.stringify(pub).includes('"hand"'), false);
  snoop.close();

  // Play it out: both humans by policy, bots by themselves.
  const t0 = Date.now();
  let lastSeq = -1;
  while (host.view().room.phase !== 'over') {
    assert.ok(Date.now() - t0 < 30000, 'game did not finish');
    const ha = policy(host.view().mine);
    if (ha) host.act(ha);
    const pv = phone.view();
    if (pv.mine && pv.room.seq !== lastSeq) {
      const a = policy(pv.mine);
      if (a) { lastSeq = pv.room.seq; await phone.act(a); }
    }
    await sleep(10);
  }
  await until(() => phone.view().room.phase === 'over', { what: 'phone sees game over' });
  const g = host.view().room.game;
  assert.ok(g.winner);
  assert.equal(g.players.find((p) => p.id === g.winner).count, 0);
  const pts = Object.fromEntries(g.players.map((p) => [p.id, p.points]));

  // Deal again: points and wins carry over.
  assert.equal(host.dealAgain(), null);
  const g2 = host.view().room.game;
  assert.equal(g2.phase, 'playing');
  assert.equal(g2.gameNumber, 2);
  for (const p of g2.players) assert.equal(p.points, pts[p.id]);
  assert.equal(bigtwo.tally(g2, g.winner).endsWith('1 win'), true);
  phone.close();
  host.close();
});

test('Big Two: sanitize keeps only well-formed moves', () => {
  assert.deepEqual(bigtwo.sanitize({ type: 'pass', cards: ['x'] }), { type: 'pass' });
  assert.deepEqual(bigtwo.sanitize({ type: 'play', cards: ['3D', 'evil', 5, '15S'] }), { type: 'play', cards: ['3D', '15S'] });
  assert.equal(bigtwo.sanitize({ type: 'play', cards: [] }), null);
  assert.equal(bigtwo.sanitize({ type: 'attack', card: '3D' }), null);
  assert.equal(bigtwo.sanitize(null), null);
});
