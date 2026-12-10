// The host's clock with a tiny made-up game: one wait that several players
// answer in turn (like Mahjong's claim window). With clockKey the deadline
// holds while answers come in; without it, each answer restarts the clock.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHost } from '../src/core/host.js';
import { makeRegistry } from '../src/core/registry.js';
import { device, net, sleep, freshCode } from './helpers.js';

const open = new Set();
after(() => { for (const c of open) c.close(); });

function fakeGame(withKey) {
  return {
    id: 'calls', name: 'Calls', blurb: '', players: { min: 3, max: 3, fillWithBots: true }, theme: {}, botNames: ['B1', 'B2'], options: [],
    start: ({ players }) => ({ ok: true, state: { ids: players.map((p) => p.id), window: 1, answered: [] } }),
    pending: (s) => ({ kind: 'claim', actors: s.ids.filter((id) => !s.answered.includes(id)) }),
    act: (s, pid) => {
      const answered = [...s.answered, pid];
      return { ok: true, state: answered.length === s.ids.length ? { ...s, window: s.window + 1, answered: [] } : { ...s, answered } };
    },
    timeout: (s) => ({ ...s, window: s.window + 1, answered: [] }),
    isOver: () => false,
    stepSeconds: () => 10,
    ...(withKey ? { clockKey: (s) => `w${s.window}` } : {}),
    sanitize: (a) => a,
    bot: () => null, // bots never answer: only the host and our test move
    publicView: (s) => ({ window: s.window, answered: s.answered.length }),
    privateView: () => ({}),
    cues: { table: () => [], phone: () => [] },
    mustAct: () => false,
  };
}

async function deadlinesAcrossAnswers(withKey) {
  const code = freshCode();
  const N = net();
  const H = await device('Host');
  const registry = makeRegistry([fakeGame(withKey)]);
  await N.db.createRoom({ code, game: 'calls', token: 'tok-' + code, hostKey: H.keys.publicJwk, hostName: 'Host' });
  const host = await createHost({ code, token: 'tok-' + code, registry, net: N, store: H.store, me: H.me, keys: H.keys, gameId: 'calls' });
  open.add(host);
  assert.equal(host.start(), null);
  assert.equal(host.view().room.players.length, 3, 'fillWithBots took the room to three seats');
  const deadline = () => { const c = host.view().clock; return c.at + c.left; };
  const d1 = deadline();
  await sleep(120);
  assert.equal(host.act({ type: 'pass' }), null); // the host answers; two bots still to go
  assert.equal(host.view().room.game.answered, 1);
  const d2 = deadline();
  host.close();
  return d2 - d1;
}

test('host clock: clockKey keeps one deadline across answers in the same wait', async () => {
  assert.ok(Math.abs(await deadlinesAcrossAnswers(true)) < 40);
});

test('host clock: without clockKey every move restarts the clock', async () => {
  assert.ok(await deadlinesAcrossAnswers(false) >= 100);
});
