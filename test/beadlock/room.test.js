// Beadlock through a whole room over the offline transport: no bots can get
// in, boards stay private, and someone leaving doesn't stall the race.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHost } from '../../src/core/host.js';
import { createClient } from '../../src/core/client.js';
import { openBus } from '../../src/core/net/local.js';
import { LETTERS, locate } from '../../src/games/beadlock/pieces.js';
import { levelById } from '../../src/games/beadlock/levels.js';
import { registry, device, net, until, sleep, freshCode } from '../helpers.js';

const open = new Set();
after(() => { for (const c of open) c.close(); });
const track = (x) => { open.add(x); return x; };
const solve = (g) => { const l = levelById(g.level.id); return { type: 'board', level: l.id, puzzleNo: g.puzzleNo, board: [...LETTERS].map((L, i) => (l.loose.includes(L) ? locate(i, [...l.solution].flatMap((c, j) => (c === L ? [j] : []))) : null)) }; };

async function room(gameId) {
  const code = freshCode();
  const N = net();
  const H = await device('Host');
  await N.db.createRoom({ code, game: gameId, token: 'tok-' + code, hostKey: H.keys.publicJwk, hostName: 'Host' });
  const host = track(await createHost({ code, token: 'tok-' + code, registry, net: N, store: H.store, me: H.me, keys: H.keys, gameId }));
  const join = async (name) => {
    const P = await device(name);
    const c = track(await createClient({ code, role: 'player', net: N, me: P.me, keys: P.keys }));
    await until(() => c.view().status === 'joined', { what: `${name} seated` });
    return c;
  };
  return { host, join, code };
}

test('Beadlock never has bots: alone, with friends, or left over from another game', async () => {
  const { host } = await room('beadlock');
  host.addBot();
  assert.equal(host.view().room.players.length, 1, 'nobody can add one');
  assert.equal(host.start(), null, 'one player is enough');
  assert.equal(host.view().room.phase, 'playing');
  assert.equal(host.act(solve(host.view().room.game)), null);
  assert.equal(host.view().room.phase, 'over');

  const { host: h2 } = await room('durak');
  h2.addBot();
  assert.equal(h2.view().room.players.length, 2);
  h2.setGame('beadlock');
  assert.deepEqual(h2.view().room.players.map((p) => p.bot), [null], 'bots leave when Beadlock is picked');
  h2.setGame('durak');
  h2.addBot();
  assert.equal(h2.view().room.players.length, 2, 'other games still have them');
});

test('Beadlock: a race with two phones, boards private, a leaver doesn’t stall it', async () => {
  const { host, join, code } = await room('beadlock');
  const ana = await join('Ana');
  const ben = await join('Ben');
  assert.equal(host.start(), null);
  await until(() => ana.view().mine?.board && ben.view().mine?.board, { what: 'phones have the puzzle' });
  assert.equal(ana.view().room.game.level.id, ben.view().room.game.level.id);

  const snoop = track(openBus({ code, meta: { pk: 'tv:snoop', role: 'tv', dev: 'snoop' } }));
  const seen = [];
  snoop.on('message', (m) => m.t === 'state' && seen.push(m));
  await sleep(50);
  const move = solve(ana.view().room.game);
  const first = move.board.findIndex(Boolean);
  await ana.act({ ...move, board: move.board.map((x, i) => (i === first ? x : null)) });
  await until(() => seen.some((m) => m.room.game.players.some((p) => p.filled > 0)), { what: 'progress on the channel' });
  assert.ok(seen.every((m) => m.room.game.players.every((p) => p.board === null)), 'never where the beads are');

  await ana.act(move);
  await until(() => host.view().room.game.players[1].result?.place === 1, { what: 'Ana first' });
  await ben.leave();
  await until(() => host.view().room.game.players[2].result?.out === 'left', { what: 'Ben left' });
  assert.equal(host.act(move), null);
  assert.equal(host.view().room.phase, 'over');
  assert.equal(host.dealAgain(), null);
  assert.deepEqual(host.view().room.game.players.map((p) => p.name), ['Host', 'Ana'], 'the next puzzle is for whoever is still here');
  assert.equal(host.view().room.game.players[1].wins, 1);
});
