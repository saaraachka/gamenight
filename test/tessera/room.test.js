// Tessera through a room over the offline transport: host phone, one more
// phone and two bots. Racks stay private, a bad board is turned away with the
// rules' own message, a round plays to the end, and "Next round" carries the
// scores on.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHost } from '../../src/core/host.js';
import { createClient } from '../../src/core/client.js';
import { openBus } from '../../src/core/net/local.js';
import { findMove } from '../../src/games/tessera/bot.js';
import tessera from '../../src/games/tessera/rules.js';
import { registry, device, net, until, sleep, freshCode } from '../helpers.js';

const open = new Set();
after(() => { for (const c of open) c.close(); });
const track = (x) => { open.add(x); return x; };

/** A phone's move from what it can see: the bot search over the public board and its own rack. */
function policy(view) {
  const g = view?.room?.game;
  const m = view?.mine;
  if (g?.phase !== 'playing' || !m?.rack || g.currentPlayerId !== m.you) return null;
  const move = findMove({ board: g.board.map((b) => b.tiles), rack: m.rack, hasMelded: m.hasMelded, strictJokers: g.settings.strictJokers, budgetMs: 80 });
  return move ? { type: 'commit', sets: move.sets } : { type: 'draw' };
}

test('Tessera: private racks, a rejected board, a round to the end and Next round', { timeout: 120000 }, async () => {
  const code = freshCode();
  const N = net();
  const H = await device('Host');
  await N.db.createRoom({ code, game: 'tessera', token: 'tok-' + code, hostKey: H.keys.publicJwk, hostName: 'Host' });
  const host = track(await createHost({ code, token: 'tok-' + code, registry, net: N, store: H.store, me: H.me, keys: H.keys, gameId: 'tessera' }));
  host.setBotSpeed(0.003);
  const P = await device('Ana');
  const phone = track(await createClient({ code, role: 'player', net: N, me: P.me, keys: P.keys }));
  await until(() => phone.view().status === 'joined', { what: 'phone seated' });
  host.addBot();
  host.addBot();
  assert.equal(host.view().room.players.length, 4);
  assert.equal(host.start(), null);
  await until(() => phone.view().mine?.rack?.length === 14, { what: 'phone got its rack' });

  // A snoop on the channel sees counts and the board, never a rack or the pool.
  const snoop = track(openBus({ code, meta: { pk: 'tv:snoop', role: 'tv', dev: 'snoop' } }));
  const seen = [];
  snoop.on('message', (m) => m.t === 'state' && seen.push(m));
  await sleep(50);
  snoop.send({ t: 'sync' });
  await until(() => seen.length > 0, { what: 'snoop sees a state' });
  const pub = seen.at(-1).room.game;
  assert.equal(/"(rack|racks|pool)":/.test(JSON.stringify(pub)), false);
  assert.equal(pub.players.every((p) => p.tileCount === 14), true);
  assert.equal(typeof pub.poolCount, 'number');
  snoop.close();

  // On the host's turn, a board with a broken set comes back with the rules' message.
  await until(() => host.view().room.game.currentPlayerId === host.view().you, { what: "host's turn", timeout: 30000 });
  const g0 = host.view().room.game;
  const rack = host.view().mine.rack;
  const err = host.act({ type: 'commit', sets: [...g0.board.map((b) => b.tiles), rack.slice(0, 2)] });
  assert.ok(typeof err === 'string' && err.length > 5, `rejected with a message: ${err}`);
  assert.equal(host.view().mine.rack.length, rack.length, 'nothing changed');

  const playRound = async () => {
    const t0 = Date.now();
    let lastTurn = -1;
    while (host.view().room.phase !== 'over') {
      assert.ok(Date.now() - t0 < 90000, 'round did not finish');
      const ha = policy(host.view());
      if (ha) { const e = host.act(ha); assert.equal(e, null, `host move accepted (${e})`); }
      const pv = phone.view();
      if (pv.mine && pv.room.game.turnNumber !== lastTurn) {
        const a = policy(pv);
        if (a) { lastTurn = pv.room.game.turnNumber; await phone.act(a); }
      }
      await sleep(5);
    }
    await until(() => phone.view().room.phase === 'over', { what: 'phone sees the round end' });
    return host.view().room.game;
  };

  const g1 = await playRound();
  assert.equal(g1.phase, 'roundOver');
  assert.equal(g1.result.placements.length, 4);
  assert.equal(g1.players.reduce((t, p) => t + p.score, 0), 0, 'scores are zero-sum');
  const scores = Object.fromEntries(g1.players.map((p) => [p.id, p.score]));
  assert.ok(g1.players.some((p) => p.score > 0), 'someone won points');
  assert.ok(tessera.tally(g1, g1.result.winnerId).includes('1st'));

  // Next round: scores carry, the first turn moves one seat on.
  assert.equal(host.dealAgain(), null);
  await until(() => host.view().room.phase === 'playing', { what: 'next round' });
  const g2 = host.view().room.game;
  assert.equal(g2.round, 2);
  for (const p of g2.players) assert.equal(p.score, scores[p.id]);
  assert.equal(g2.players.every((p) => p.tileCount === 14), true);
  host.close();
});

test('Tessera: sanitize keeps only well-formed moves', () => {
  const s = tessera.sanitize;
  assert.deepEqual(s({ type: 'draw', extra: 1 }), { type: 'draw' });
  assert.deepEqual(s({ type: 'commit', sets: [['r1a', 'r2a', 'r3a'], []] }), { type: 'commit', sets: [['r1a', 'r2a', 'r3a']] });
  assert.equal(s({ type: 'commit', sets: [['r1a', 'x9']] }), null);
  assert.equal(s({ type: 'commit', sets: 'r1a' }), null);
  assert.equal(s({ type: 'commit', sets: [new Array(14).fill('Ja')] }), null);
  assert.equal(s({ type: 'sort' }), null);
});
