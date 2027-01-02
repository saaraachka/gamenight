// Kozel through a whole room over the offline transport: host phone, one more
// phone and a bot. Hands stay private, drawing keeps one turn clock, the host
// moves the table on between rounds ("Next round"), somebody ends up the
// goat, and the goat tally carries over to the next match.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHost } from '../../src/core/host.js';
import { createClient } from '../../src/core/client.js';
import { openBus } from '../../src/core/net/local.js';
import { rankPlays } from '../../src/games/kozel/bot.js';
import kozel from '../../src/games/kozel/rules.js';
import { registry, device, net, until, sleep, freshCode } from '../helpers.js';

const open = new Set();
after(() => { for (const c of open) c.close(); });
const track = (x) => { open.add(x); return x; };

/** A phone's move from only what it can see. */
function policy(view) {
  const g = view?.room?.game;
  const M = view?.mine;
  const L = M?.legal;
  if (!L?.myTurn || g?.phase !== 'playing') return null;
  if (L.plays.length) {
    const best = rankPlays(M.hand, M.ends?.L ?? null, M.ends?.R ?? null, L.plays)[0];
    return { type: 'play', tile: best.tile, end: best.end };
  }
  return { type: L.canDraw ? 'draw' : 'pass' };
}

test('Kozel: host + phone + bot play a match to the goat, Next round between rounds', async () => {
  const code = freshCode();
  const N = net();
  const H = await device('Host');
  await N.db.createRoom({ code, game: 'kozel', token: 'tok-' + code, hostKey: H.keys.publicJwk, hostName: 'Host' });
  const host = track(await createHost({ code, token: 'tok-' + code, registry, net: N, store: H.store, me: H.me, keys: H.keys, gameId: 'kozel' }));
  host.setBotSpeed(0.003);
  const P = await device('Ana');
  const phone = track(await createClient({ code, role: 'player', net: N, me: P.me, keys: P.keys }));
  await until(() => phone.view().status === 'joined', { what: 'phone seated' });
  host.addBot();
  // 101, because one bad round can reach 51 and this needs a pause between rounds.
  assert.equal(host.setOption('target', 101), undefined);
  assert.equal(host.nextRound(), 'Not between rounds.');
  assert.equal(host.start(), null);
  await until(() => phone.view().mine?.hand?.length === 7, { what: 'phone got 7 tiles' });
  assert.equal(host.view().room.game.settings.target, 101);
  assert.equal(host.view().room.game.bazaar, 28 - 21);

  // A snoop on the channel sees counts and the line, never a hand.
  const snoop = track(openBus({ code, meta: { pk: 'tv:snoop', role: 'tv', dev: 'snoop' } }));
  const seen = [];
  snoop.on('message', (m) => m.t === 'state' && seen.push(m));
  await sleep(50);
  snoop.send({ t: 'sync' });
  await until(() => seen.length > 0, { what: 'snoop sees a state' });
  const pub = seen.at(-1).room.game;
  assert.equal(typeof pub.bazaar, 'number');
  assert.equal('hands' in pub, false);
  const anaHand = phone.view().mine.hand;
  const leadTile = pub.lead.tile;
  const text = JSON.stringify(seen.at(-1).room);
  for (const t of anaHand) if (t !== leadTile) assert.equal(text.includes(`"${t}"`), false, `${t} leaked`);
  snoop.close();

  const t0 = Date.now();
  let lastSeq = -1;
  let rounds = 0;
  while (host.view().room.phase !== 'over') {
    assert.ok(Date.now() - t0 < 60000, 'match did not finish');
    const hv = host.view();
    if (hv.room.game?.phase === 'scored') {
      await until(() => phone.view().room.game?.phase === 'scored', { what: 'phone sees the scores' });
      assert.ok(kozel.interlude.is(phone.view().room.game));
      // Between rounds every hand is shown, and the scores add up.
      const R = phone.view().room.game.roundResult;
      for (const sd of R.sides) assert.equal(sd.after, sd.before + sd.added);
      rounds++;
      assert.equal(host.nextRound(), null);
      continue;
    }
    const ha = policy(hv);
    if (ha) host.act(ha);
    const pv = phone.view();
    if (pv.mine && pv.room.seq !== lastSeq) {
      const a = policy(pv);
      if (a) {
        lastSeq = pv.room.seq;
        await phone.act(a);
      }
    }
    await sleep(5);
  }
  await until(() => phone.view().room.phase === 'over', { what: 'phone sees the goat' });
  const g = host.view().room.game;
  assert.ok(g.goat?.length);
  for (const pid of g.goat) assert.ok(g.players.find((p) => p.id === pid).score >= 101);
  assert.ok(rounds >= 1, 'at least one round was scored before the end');

  // Deal again: a fresh match, scores back to zero, the goat tally carried.
  assert.equal(host.dealAgain(), null);
  const g2 = host.view().room.game;
  assert.equal(g2.phase, 'playing');
  assert.equal(g2.matchNumber, 2);
  for (const p of g2.players) assert.equal(p.score, 0);
  const goat = g.goat[0];
  assert.equal(g2.players.find((p) => p.id === goat).goats, 1);
  assert.equal(kozel.tally(g2, goat), 'козёл ×1');
  phone.close();
  host.close();
});

test('Kozel: sanitize keeps only well-formed moves', () => {
  assert.deepEqual(kozel.sanitize({ type: 'play', tile: '3-5', end: 'L', extra: 1 }), { type: 'play', tile: '3-5', end: 'L' });
  assert.deepEqual(kozel.sanitize({ type: 'play', tile: '3-5', end: 'X' }), { type: 'play', tile: '3-5' });
  assert.equal(kozel.sanitize({ type: 'play', tile: '5-3' }), null);
  assert.equal(kozel.sanitize({ type: 'play', tile: '<b>' }), null);
  assert.deepEqual(kozel.sanitize({ type: 'draw', tile: '1-1' }), { type: 'draw' });
  assert.deepEqual(kozel.sanitize({ type: 'pass' }), { type: 'pass' });
  assert.equal(kozel.sanitize({ type: 'take' }), null);
  assert.equal(kozel.sanitize(null), null);
});

test('Kozel: drawing keeps one clock for the whole turn', () => {
  let s = kozel.start({ players: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], settings: { target: 101, zeroZero25: true, timer: 30 }, rng: () => 0.3 }).state;
  const k1 = kozel.clockKey(s);
  s.line = [{ t: '5-6', a: 5, b: 6, n: 0, pid: 'b' }];
  s.hands[s.turn] = ['0-1'];
  s.bazaar = ['0-0', '1-2'];
  s = kozel.act(s, s.turn, { type: 'draw' }).state;
  assert.equal(kozel.clockKey(s), k1);
});
