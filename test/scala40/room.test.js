// Scala 40 through a whole room over the offline transport: host phone, one
// more phone and a bot. The phones play the bot's own strategy, but worked out
// only from what a phone can see (its hand, the table, the discard top), which
// also proves the phone view carries everything a turn preview needs.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHost } from '../../src/core/host.js';
import { createClient } from '../../src/core/client.js';
import { openBus } from '../../src/core/net/local.js';
import { chooseBotAction } from '../../src/games/scala40/bot.js';
import scala40 from '../../src/games/scala40/rules.js';
import { registry, device, net, until, sleep, freshCode } from '../helpers.js';

const open = new Set();
after(() => { for (const c of open) c.close(); });
const track = (x) => { open.add(x); return x; };

/** Rebuild just enough engine state from a phone's view for the bot to plan. */
function policy(view) {
  const g = view?.room?.game;
  const m = view?.mine;
  if (g?.phase !== 'playing' || !m?.hand || g.turn?.pid !== m.you) return null;
  const me = g.players.find((p) => p.id === m.you);
  const s = {
    phase: g.phase,
    settings: g.settings,
    turn: { ...g.turn, card: m.drew ?? g.turn.card },
    hands: { [m.you]: m.hand },
    melds: g.melds,
    nextMeldId: g.nextMeldId,
    opened: { [m.you]: me.opened },
    discard: g.discardTop ? [g.discardTop] : [],
  };
  return chooseBotAction(s, m.you);
}

test('Scala 40: host + phone + bot play a match to 101 with Next hand between hands', async () => {
  const code = freshCode();
  const N = net();
  const H = await device('Host');
  await N.db.createRoom({ code, game: 'scala40', token: 'tok-' + code, hostKey: H.keys.publicJwk, hostName: 'Host' });
  const host = track(await createHost({ code, token: 'tok-' + code, registry, net: N, store: H.store, me: H.me, keys: H.keys, gameId: 'scala40' }));
  host.setBotSpeed(0.003);
  const P = await device('Ana');
  const phone = track(await createClient({ code, role: 'player', net: N, me: P.me, keys: P.keys }));
  await until(() => phone.view().status === 'joined', { what: 'phone seated' });
  host.addBot();
  assert.equal(host.view().room.players.length, 3);
  assert.equal(host.start(), null);
  await until(() => phone.view().mine?.hand?.length >= 13, { what: 'phone got 13 cards' });

  // A snoop on the channel sees counts and melds, never a hand or the deck.
  const snoop = track(openBus({ code, meta: { pk: 'tv:snoop', role: 'tv', dev: 'snoop' } }));
  const seen = [];
  snoop.on('message', (m) => m.t === 'state' && seen.push(m));
  await sleep(50);
  snoop.send({ t: 'sync' });
  await until(() => seen.length > 0, { what: 'snoop sees a state' });
  const pub = seen.at(-1).room.game;
  assert.equal(typeof pub.stockCount, 'number');
  assert.ok(pub.players.every((p) => typeof p.count === 'number'));
  assert.equal(/"(hand|hands|stock|drew)":/.test(JSON.stringify(seen.at(-1).room)), false);
  snoop.close();

  const play = async (limitMs) => {
    const t0 = Date.now();
    let lastSeq = -1, hands = 0;
    while (host.view().room.phase !== 'over') {
      assert.ok(Date.now() - t0 < limitMs, 'match did not finish');
      const hv = host.view();
      if (hv.room.game?.phase === 'roundOver') {
        await until(() => phone.view().room.game?.phase === 'roundOver', { what: 'phone sees the scores' });
        assert.ok(scala40.interlude.is(phone.view().room.game));
        hands++;
        assert.equal(host.nextRound(), null);
        continue;
      }
      const ha = policy(hv);
      if (ha) assert.equal(host.act(ha), null, JSON.stringify(ha));
      const pv = phone.view();
      if (pv.mine && pv.room.seq !== lastSeq) {
        const a = policy(pv);
        if (a) { lastSeq = pv.room.seq; await phone.act(a); }
      }
      await sleep(5);
    }
    await until(() => phone.view().room.phase === 'over', { what: 'phone sees match over' });
    return hands;
  };

  const hands = await play(90000);
  const g = host.view().room.game;
  assert.ok(g.champion, 'there is a champion');
  assert.ok(hands >= 1, 'at least one Next hand');
  assert.ok(g.players.filter((p) => p.id !== g.champion).every((p) => p.out || p.score >= 0));
  assert.equal(scala40.tally(g, g.champion), '1 win');

  // Deal again: scores back to zero, wins carried.
  assert.equal(host.dealAgain(), null);
  const g2 = host.view().room.game;
  assert.equal(g2.phase, 'playing');
  assert.equal(g2.matchNumber, 2);
  for (const p of g2.players) assert.equal(p.score, 0);
  assert.equal(g2.players.find((p) => p.id === g.champion).wins, 1);
  phone.close();
  host.close();
});

test('Scala 40: sanitize keeps only well-formed moves', () => {
  assert.deepEqual(scala40.sanitize({ type: 'draw', from: 'discard', x: 1 }), { type: 'draw', from: 'discard' });
  assert.equal(scala40.sanitize({ type: 'draw', from: 'hand' }), null);
  assert.deepEqual(scala40.sanitize({ type: 'putBack', card: '3Sa' }), { type: 'putBack' });
  assert.deepEqual(
    scala40.sanitize({ type: 'turn', ops: [{ op: 'meld', cards: ['3Sa', '4Sa', '5Sa', 'X1'], evil: 1 }], discard: '9Hb', timedOut: true }),
    { type: 'turn', ops: [{ op: 'meld', cards: ['3Sa', '4Sa', '5Sa', 'X1'] }], discard: '9Hb' },
  );
  assert.equal(scala40.sanitize({ type: 'turn', ops: [{ op: 'meld', cards: ['nope'] }], discard: '9Hb' }), null);
  assert.equal(scala40.sanitize({ type: 'turn', ops: [], discard: 'zz' }), null);
  assert.equal(scala40.sanitize(null), null);
});
