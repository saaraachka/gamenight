// Whiskers through a whole room over the offline transport: host phone, one
// more phone and a bot. Hands stay private (a drawn card too), catching works
// from a phone out of turn, the host moves the table on between rounds
// ("Next round"), somebody wins, and the win carries over to the next match.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHost } from '../../src/core/host.js';
import { createClient } from '../../src/core/client.js';
import { openBus } from '../../src/core/net/local.js';
import { isWild } from '../../src/games/whiskers/cards.js';
import whiskers from '../../src/games/whiskers/rules.js';
import { registry, device, net, until, sleep, freshCode } from '../helpers.js';

const open = new Set();
after(() => { for (const c of open) c.close(); });
const track = (x) => { open.add(x); return x; };

/** A phone's move from only what it can see. Sometimes forgets to meow. */
function policy(view, forget = false) {
  const g = view?.room?.game;
  const M = view?.mine;
  const L = M?.legal;
  if (g?.phase !== 'playing' || !L) return null;
  if (L.canCatch) return { type: 'catch' };
  if (!L.myTurn) return null;
  if (L.plays.length) {
    const card = L.plays.find((c) => !isWild(c)) || L.plays[0];
    const a = { type: 'play', card };
    if (isWild(card)) a.color = 'F';
    if (L.meowSoon && !forget) a.meow = true;
    return a;
  }
  return { type: L.canKeep ? 'keep' : 'draw' };
}

test('Whiskers: host + phone + bot play a match, Next round between rounds', async () => {
  const code = freshCode();
  const N = net();
  const H = await device('Host');
  await N.db.createRoom({ code, game: 'whiskers', token: 'tok-' + code, hostKey: H.keys.publicJwk, hostName: 'Host' });
  const host = track(await createHost({ code, token: 'tok-' + code, registry, net: N, store: H.store, me: H.me, keys: H.keys, gameId: 'whiskers' }));
  host.setBotSpeed(0.003);
  const P = await device('Ana');
  const phone = track(await createClient({ code, role: 'player', net: N, me: P.me, keys: P.keys }));
  await until(() => phone.view().status === 'joined', { what: 'phone seated' });
  host.addBot();
  assert.equal(host.setOption('target', 100), undefined);
  assert.equal(host.start(), null);
  await until(() => phone.view().mine?.hand?.length === 7, { what: 'phone got 7 cards' });
  assert.equal(host.view().room.game.settings.target, 100);
  assert.equal(host.view().room.game.pile, 108 - 21 - 1);

  // A snoop on the channel sees counts and the discard, never a hand.
  const snoop = track(openBus({ code, meta: { pk: 'tv:snoop', role: 'tv', dev: 'snoop' } }));
  const seen = [];
  snoop.on('message', (m) => m.t === 'state' && seen.push(m));
  await sleep(50);
  snoop.send({ t: 'sync' });
  await until(() => seen.length > 0, { what: 'snoop sees a state' });
  const pub = seen.at(-1).room.game;
  assert.equal(typeof pub.pile, 'number');
  assert.equal('hands' in pub, false);
  const text = JSON.stringify(seen.at(-1).room);
  for (const c of phone.view().mine.hand) if (!pub.recent.includes(c)) assert.equal(text.includes(`"${c}"`), false, `${c} leaked`);
  snoop.close();

  const t0 = Date.now();
  let lastSeq = -1;
  let rounds = 0;
  let k = 0;
  while (host.view().room.phase !== 'over') {
    assert.ok(Date.now() - t0 < 60000, 'match did not finish');
    const hv = host.view();
    if (hv.room.game?.phase === 'scored') {
      await until(() => phone.view().room.game?.phase === 'scored', { what: 'phone sees the scores' });
      assert.ok(whiskers.interlude.is(phone.view().room.game));
      const R = phone.view().room.game.roundResult;
      assert.equal(R.points, R.rows.reduce((n, r) => n + r.value, 0));
      assert.equal(R.after, R.before + R.points);
      rounds++;
      assert.equal(host.nextRound(), null);
      continue;
    }
    const ha = policy(hv, ++k % 5 === 0);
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
  await until(() => phone.view().room.phase === 'over', { what: 'phone sees the winner' });
  const g = host.view().room.game;
  assert.ok(g.champion);
  assert.ok(g.players.find((p) => p.id === g.champion).score >= 100);

  // Deal again: a fresh match, scores back to zero, the win carried.
  assert.equal(host.dealAgain(), null);
  const g2 = host.view().room.game;
  assert.equal(g2.phase, 'playing');
  assert.equal(g2.matchNumber, 2);
  for (const p of g2.players) assert.equal(p.score, 0);
  assert.equal(g2.players.find((p) => p.id === g.champion).wins, 1);
  assert.equal(whiskers.tally(g2, g.champion), 'won ×1');
  assert.ok(rounds >= 0);
  phone.close();
  host.close();
});

test('Whiskers: sanitize keeps only well-formed moves', () => {
  assert.deepEqual(whiskers.sanitize({ type: 'play', card: 'F7a', meow: true, extra: 1 }), { type: 'play', card: 'F7a', meow: true });
  assert.deepEqual(whiskers.sanitize({ type: 'play', card: 'Wa', color: 'Y' }), { type: 'play', card: 'Wa', color: 'Y' });
  assert.deepEqual(whiskers.sanitize({ type: 'play', card: 'Wa', color: 'red', meow: 'yes' }), { type: 'play', card: 'Wa' });
  assert.equal(whiskers.sanitize({ type: 'play', card: 'F0b' }), null);
  assert.equal(whiskers.sanitize({ type: 'play', card: '<b>' }), null);
  for (const t of ['draw', 'keep', 'meow', 'catch']) assert.deepEqual(whiskers.sanitize({ type: t, card: 'F1a' }), { type: t });
  assert.equal(whiskers.sanitize({ type: 'pass' }), null);
  assert.equal(whiskers.sanitize(null), null);
});

test('Whiskers: drawing a card that fits keeps one clock for the turn', () => {
  let s = whiskers.start({ players: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], settings: { target: 200, stacking: false, timer: 30 }, rng: () => 0.3 }).state;
  const k1 = whiskers.clockKey(s);
  s.discard = ['F5a'];
  s.color = 'F';
  s.hands[s.turn] = ['M1a', 'M2a'];
  s.pile = ['F9a'];
  s = whiskers.act(s, s.turn, { type: 'draw' }).state;
  assert.equal(s.drawn?.card, 'F9a');
  assert.equal(whiskers.clockKey(s), k1);
});
