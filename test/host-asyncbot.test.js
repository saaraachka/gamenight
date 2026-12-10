// A bot may answer with a Promise (Tessera's search runs in a Web Worker in the
// browser). The host applies the move when it arrives.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHost } from '../src/core/host.js';
import { makeRegistry } from '../src/core/registry.js';
import { device, net, sleep, freshCode } from './helpers.js';

const open = new Set();
after(() => { for (const c of open) c.close(); });

function turnsGame(thinkMs) {
  return {
    id: 'turns', name: 'Turns', blurb: '', players: { min: 2, max: 2, fillWithBots: true }, theme: {}, botNames: ['B1'], options: [],
    start: ({ players }) => ({ ok: true, state: { ids: players.map((p) => p.id), turn: 0, moves: 0 } }),
    pending: (s) => ({ kind: 'turn', actors: [s.ids[s.turn]] }),
    act: (s) => ({ ok: true, state: { ...s, turn: 1 - s.turn, moves: s.moves + 1 } }),
    timeout: (s) => s,
    isOver: () => false,
    sanitize: (a) => a,
    botDelay: () => 10,
    bot: () => new Promise((res) => setTimeout(() => res({ type: 'go' }), thinkMs)),
    publicView: (s) => ({ moves: s.moves, turn: s.ids[s.turn] }),
    privateView: () => ({}),
    cues: { table: () => [], phone: () => [] },
    mustAct: () => false,
  };
}

async function hostFor(game) {
  const code = freshCode();
  const N = net();
  const H = await device('Host');
  await N.db.createRoom({ code, game: game.id, token: 'tok-' + code, hostKey: H.keys.publicJwk, hostName: 'Host' });
  const host = await createHost({ code, token: 'tok-' + code, registry: makeRegistry([game]), net: N, store: H.store, me: H.me, keys: H.keys, gameId: game.id });
  open.add(host);
  host.setBotSpeed(0.05);
  return host;
}

test('host: an async bot move is applied when it resolves', async () => {
  const host = await hostFor(turnsGame(30));
  assert.equal(host.start(), null);
  assert.equal(host.act({ type: 'go' }), null); // host moves, bot's turn
  assert.equal(host.view().room.game.moves, 1);
  for (let i = 0; i < 40 && host.view().room.game.moves < 2; i++) await sleep(25);
  assert.equal(host.view().room.game.moves, 2, 'the bot answered');
  host.close();
});

