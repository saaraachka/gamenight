// Scopa through a whole room over the offline transport: host phone, one more
// phone and a bot. Hands stay private, the host moves the table on between
// hands ("Next hand"), the match ends, and wins carry over.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHost } from '../../src/core/host.js';
import { createClient } from '../../src/core/client.js';
import { openBus } from '../../src/core/net/local.js';
import { rankMoves } from '../../src/games/scopa/bot.js';
import scopa from '../../src/games/scopa/rules.js';
import { registry, device, net, until, sleep, freshCode } from '../helpers.js';

const open = new Set();
after(() => { for (const c of open) c.close(); });
const track = (x) => { open.add(x); return x; };

/** A phone's move from what it can see: the best-ranked play. */
function policy(view) {
  const L = view?.mine?.legal;
  const g = view?.room?.game;
  if (!L?.myTurn || g?.phase !== 'playing') return null;
  const m = rankMoves(view.mine.hand, g.table, { finalPlay: L.finalPlay })[0];
  return m ? { type: 'play', card: m.card, take: m.take } : null;
}

test('Scopa: host + phone + bot play a match with Next hand between hands', async () => {
  const code = freshCode();
  const N = net();
  const H = await device('Host');
  await N.db.createRoom({ code, game: 'scopa', token: 'tok-' + code, hostKey: H.keys.publicJwk, hostName: 'Host' });
  const host = track(await createHost({ code, token: 'tok-' + code, registry, net: N, store: H.store, me: H.me, keys: H.keys, gameId: 'scopa' }));
  host.setBotSpeed(0.005);
  const P = await device('Ana');
  const phone = track(await createClient({ code, role: 'player', net: N, me: P.me, keys: P.keys }));
  await until(() => phone.view().status === 'joined', { what: 'phone seated' });
  host.addBot();
  assert.equal(host.view().room.players.length, 3);
  assert.equal(host.nextRound(), 'Not between rounds.');
  assert.equal(host.start(), null);
  await until(() => phone.view().mine?.hand?.length === 3, { what: 'phone got 3 cards' });

  // A snoop on the channel sees counts and the table, never a hand.
  const snoop = track(openBus({ code, meta: { pk: 'tv:snoop', role: 'tv', dev: 'snoop' } }));
  const seen = [];
  snoop.on('message', (m) => m.t === 'state' && seen.push(m));
  await sleep(50);
  snoop.send({ t: 'sync' });
  await until(() => seen.length > 0, { what: 'snoop sees a state' });
  const pub = seen.at(-1).room;
  assert.ok(Array.isArray(pub.game.table));
  // (lastEvent.hand is the hand number; what must never appear is a card list.)
  assert.equal(/"hands?":\[/.test(JSON.stringify(pub)), false);
  assert.equal('deck' in pub.game, false);
  snoop.close();

  const t0 = Date.now();
  let lastSeq = -1;
  let hands = 0;
  while (host.view().room.phase !== 'over') {
    assert.ok(Date.now() - t0 < 45000, 'match did not finish');
    const hv = host.view();
    if (hv.room.game?.phase === 'scored') {
      // Only the host may move on; the phone sees the interlude too.
      await until(() => phone.view().room.game?.phase === 'scored', { what: 'phone sees the scoring' });
      assert.ok(scopa.interlude.is(phone.view().room.game));
      hands++;
      assert.equal(host.nextRound(), null);
      continue;
    }
    const ha = policy(hv);
    if (ha) host.act(ha);
    const pv = phone.view();
    if (pv.mine && pv.room.seq !== lastSeq) {
      const a = policy(pv);
      if (a) { lastSeq = pv.room.seq; await phone.act(a); }
    }
    await sleep(10);
  }
  await until(() => phone.view().room.phase === 'over', { what: 'phone sees match over' });
  const g = host.view().room.game;
  assert.ok(g.winner);
  assert.ok(hands >= 1, 'at least one hand was scored before the end');
  assert.ok(g.players.find((p) => p.id === g.winner).points >= 11);

  // Deal again: a fresh match, points back to zero, wins carried.
  assert.equal(host.dealAgain(), null);
  const g2 = host.view().room.game;
  assert.equal(g2.phase, 'playing');
  assert.equal(g2.matchNumber, 2);
  for (const p of g2.players) assert.equal(p.points, 0);
  assert.equal(g2.players.find((p) => p.id === g.winner).wins, 1);
  assert.equal(scopa.tally(g2, g.winner), '1 match won');
  phone.close();
  host.close();
});

test('Scopa: sanitize keeps only well-formed moves', () => {
  assert.deepEqual(scopa.sanitize({ type: 'play', card: '7D', take: ['3C', 'evil', 4, '4S'] }), { type: 'play', card: '7D', take: ['3C', '4S'] });
  assert.deepEqual(scopa.sanitize({ type: 'play', card: '7D' }), { type: 'play', card: '7D', take: [] });
  assert.equal(scopa.sanitize({ type: 'play', card: 'nope', take: [] }), null);
  assert.equal(scopa.sanitize({ type: 'pass' }), null);
  assert.equal(scopa.sanitize(null), null);
});
