// Mahjong through a room over the offline transport: host phone, one more
// phone, and Start fills the other two seats with bots. Tiles stay private,
// the claim window keeps one clock while people pass, a hand finishes, and
// "Next hand" carries points, wins and the deal on.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHost } from '../../src/core/host.js';
import { createClient } from '../../src/core/client.js';
import { openBus } from '../../src/core/net/local.js';
import { rankDiscards } from '../../src/games/mahjong/hand.js';
import mahjong from '../../src/games/mahjong/rules.js';
import { registry, device, net, until, sleep, freshCode } from '../helpers.js';

const open = new Set();
after(() => { for (const c of open) c.close(); });
const track = (x) => { open.add(x); return x; };

/** A phone's move from what it can see: win when it can, else drop its least useful tile; pass on calls. */
function policy(view) {
  const g = view?.room?.game;
  const m = view?.mine;
  const L = m?.legal;
  if (g?.phase !== 'playing' || !L) return null;
  if (L.claim && !L.responded) return L.claim.some((o) => o.claim === 'win') ? { type: 'claim', claim: 'win' } : { type: 'pass' };
  if (!L.myTurn) return null;
  if (L.canWin) return { type: 'win' };
  return { type: 'discard', tile: rankDiscards(m.hand, g.melds[m.you].length, g.visible)[0].tile };
}

test('Mahjong: bots fill the seats; two hands play through with Next hand', async () => {
  const code = freshCode();
  const N = net();
  const H = await device('Host');
  await N.db.createRoom({ code, game: 'mahjong', token: 'tok-' + code, hostKey: H.keys.publicJwk, hostName: 'Host' });
  const host = track(await createHost({ code, token: 'tok-' + code, registry, net: N, store: H.store, me: H.me, keys: H.keys, gameId: 'mahjong' }));
  host.setBotSpeed(0.003);
  const P = await device('Ana');
  const phone = track(await createClient({ code, role: 'player', net: N, me: P.me, keys: P.keys }));
  await until(() => phone.view().status === 'joined', { what: 'phone seated' });
  assert.equal(host.view().room.players.length, 2);
  assert.equal(host.start(), null);
  assert.equal(host.view().room.players.length, 4, 'two bots joined at Start');
  assert.equal(host.view().room.players.filter((p) => p.bot).length, 2);
  await until(() => phone.view().mine?.hand?.length >= 13, { what: 'phone got its tiles' });

  // A snoop sees counts, melds and discards, never concealed tiles or the wall.
  const snoop = track(openBus({ code, meta: { pk: 'tv:snoop', role: 'tv', dev: 'snoop' } }));
  const seen = [];
  snoop.on('message', (m) => m.t === 'state' && seen.push(m));
  await sleep(50);
  snoop.send({ t: 'sync' });
  await until(() => seen.length > 0, { what: 'snoop sees a state' });
  const txt = JSON.stringify(seen.at(-1).room);
  assert.equal(/"(hand|hands|wall|drawn)":/.test(txt), false);
  assert.equal(typeof seen.at(-1).room.game.wallCount, 'number');
  snoop.close();

  const playHand = async () => {
    const t0 = Date.now();
    let lastSeq = -1;
    while (host.view().room.phase !== 'over') {
      assert.ok(Date.now() - t0 < 30000, 'hand did not finish');
      const ha = policy(host.view());
      if (ha) host.act(ha);
      const pv = phone.view();
      if (pv.mine && pv.room.seq !== lastSeq) {
        const a = policy(pv);
        if (a) { lastSeq = pv.room.seq; await phone.act(a); }
      }
      await sleep(5);
    }
    await until(() => phone.view().room.phase === 'over', { what: 'phone sees the hand end' });
    return host.view().room.game;
  };

  const g1 = await playHand();
  assert.ok(g1.result);
  const sum = g1.players.reduce((t, p) => t + p.points, 0);
  assert.equal(sum, 0, 'points are zero-sum');
  const pts = Object.fromEntries(g1.players.map((p) => [p.id, p.points]));

  // Next hand: same four seats, points and the deal carry on.
  assert.equal(host.dealAgain(), null);
  const g2 = host.view().room.game;
  assert.equal(g2.phase, 'playing');
  assert.equal(g2.gameNumber, 2);
  for (const p of g2.players) assert.equal(p.points, pts[p.id]);
  assert.equal(g2.dealer, g1.nextDealer, 'the deal moves (or stays) as the first hand decided');
  await playHand();
  phone.close();
  host.close();
});

test('Mahjong: claims get 12 seconds, and the deadline holds while people answer', async () => {
  const code = freshCode();
  const N = net();
  const H = await device('Host2');
  await N.db.createRoom({ code, game: 'mahjong', token: 'tok-' + code, hostKey: H.keys.publicJwk, hostName: 'Host' });
  const host = track(await createHost({ code, token: 'tok-' + code, registry, net: N, store: H.store, me: H.me, keys: H.keys, gameId: 'mahjong' }));
  host.setBotSpeed(0.15);
  assert.equal(host.start(), null); // three bots join
  // For each claim window, every deadline seen across its state changes.
  const windows = new Map();
  const t0 = Date.now();
  while (windows.size < 6 && Date.now() - t0 < 20000) {
    const v = host.view();
    if (v.room.phase === 'over') { host.dealAgain(); continue; }
    const g = v.room.game;
    if (g.stage === 'claim' && v.clock) {
      const key = `${g.gameNumber}:${g.claimTile.from}:${Object.values(g.discards).reduce((n, d) => n + d.length, 0)}`;
      const w = windows.get(key) || { seqs: new Set(), deadlines: [], total: v.clock.total };
      w.seqs.add(v.room.seq);
      w.deadlines.push(v.clock.at + v.clock.left);
      windows.set(key, w);
    }
    const a = policy(v);
    if (a) host.act(a);
    await sleep(15);
  }
  assert.ok(windows.size >= 1, 'saw a claim window');
  for (const w of windows.values()) {
    assert.equal(w.total, 12000, 'claims get 12 seconds');
    if (w.seqs.size > 1) assert.ok(Math.max(...w.deadlines) - Math.min(...w.deadlines) < 60, `one deadline per window, it moved by ${Math.max(...w.deadlines) - Math.min(...w.deadlines)}ms`);
  }
  host.close();
});

test('Mahjong: sanitize keeps only well-formed moves', () => {
  assert.deepEqual(mahjong.sanitize({ type: 'discard', tile: 'b5', x: 1 }), { type: 'discard', tile: 'b5' });
  assert.equal(mahjong.sanitize({ type: 'discard', tile: 'z9' }), null);
  assert.deepEqual(mahjong.sanitize({ type: 'claim', claim: 'chow', tiles: ['c3', 'c4', 'c5'] }), { type: 'claim', claim: 'chow', tiles: ['c3', 'c4'] });
  assert.equal(mahjong.sanitize({ type: 'claim', claim: 'chow', tiles: ['c3'] }), null);
  assert.deepEqual(mahjong.sanitize({ type: 'claim', claim: 'pung', tiles: ['c3'] }), { type: 'claim', claim: 'pung' });
  assert.equal(mahjong.sanitize({ type: 'claim', claim: 'steal' }), null);
  assert.deepEqual(mahjong.sanitize({ type: 'pass' }), { type: 'pass' });
  assert.equal(mahjong.sanitize(null), null);
});
