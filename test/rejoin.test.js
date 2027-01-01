// Getting back into a room from a phone the room has never seen.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHost } from '../src/core/host.js';
import { createClient } from '../src/core/client.js';
import { registry, device, net, until, sleep, freshCode } from './helpers.js';

const open = new Set();
after(() => { for (const c of open) c.close(); });
const track = (x) => { open.add(x); return x; };
const join = async (r, name) => { const d = await device(name); const c = track(await createClient({ code: r.code, role: 'player', net: r.N, me: d.me, keys: d.keys })); return { ...d, c }; };
const gone = (x) => { x.c.close(); open.delete(x.c); };

async function room(gameId, names) {
  const code = freshCode(); const N = net(); const H = await device('Host');
  await N.db.createRoom({ code, game: gameId, token: 't' + code, hostKey: H.keys.publicJwk, hostName: 'Host' });
  const host = track(await createHost({ code, token: 't' + code, registry, net: N, store: H.store, me: H.me, keys: H.keys, gameId }));
  const r = { code, N, host, phones: [] };
  for (const n of names) { const p = await join(r, n); await until(() => p.c.view().status === 'joined', { what: `${n} in` }); r.phones.push(p); }
  return r;
}
const seat = (r, name) => r.host.view().room.players.find((p) => p.name === name);

test('same name on a new phone: the seat, the cards and tonight’s points come back', async () => {
  const r = await room('durak', ['Ana']);
  const [ana] = r.phones;
  r.host.room.night = { games: 1, people: { [ana.me.dev]: { name: 'Ana', cat: 0, points: 7, wins: 1, played: 1 } }, last: { gameId: 'durak', gains: { [ana.me.dev]: 5 } } };
  r.host.start();
  await until(() => ana.c.view().mine?.hand?.length === 6, { what: 'a hand' });
  const hand = ana.c.view().mine.hand.slice().sort(); const pid = seat(r, 'Ana').id;
  gone(ana);
  await until(() => !r.host.view().online.has(ana.me.dev), { what: 'old phone gone' });
  const again = await join(r, 'ana');
  await until(() => again.c.view().mine?.hand, { what: 'cards back' });
  assert.deepEqual(again.c.view().mine.hand.slice().sort(), hand);
  assert.equal(again.c.view().you, pid);
  assert.equal(r.host.view().room.players.length, 2);
  const row = r.host.view().room.night.rows[0];
  assert.deepEqual([row.dev, row.points, row.gain], [again.me.dev, 7, 5]);
});

test('a seat whose phone is still here can’t be taken; another name picks from the list', async () => {
  const r = await room('durak', ['Ana', 'Ben']);
  const [ana, ben] = r.phones;
  r.host.start();
  const copy = await join(r, 'Ana');
  await until(() => copy.c.view().hold, { what: 'held' });
  assert.match(copy.c.view().hold.reason, /still looks connected/);
  copy.c.claimSeat(seat(r, 'Ana').id);
  await sleep(200);
  assert.equal(seat(r, 'Ana').dev, ana.me.dev);
  gone(copy);
  gone(ben);
  const benny = await join(r, 'Benny');
  await until(() => benny.c.view().hold?.seats.length, { what: 'asked who they are' });
  assert.deepEqual(benny.c.view().hold.seats.map((s) => s.name), ['Ben']);
  benny.c.claimSeat(benny.c.view().hold.seats[0].id);
  await until(() => benny.c.view().status === 'joined' && benny.c.view().mine?.hand, { what: 'Ben is back' });
  assert.equal(benny.c.view().hold, null);
});

test('someone who arrives mid-game is let in at the lobby by themselves', async () => {
  const r = await room('durak', ['Ana']);
  r.host.start();
  const late = await join(r, 'Late');
  await until(() => late.c.view().hold, { what: 'waiting' });
  r.host.toLobby();
  await until(() => late.c.view().status === 'joined', { what: 'let in' });
});

test('removed by the host: joining again works and keeps the points', async () => {
  const r = await room('durak', ['Ana']);
  const [ana] = r.phones;
  r.host.room.night = { games: 1, people: { [ana.me.dev]: { name: 'Ana', cat: 0, points: 7, wins: 1, played: 1 } }, last: { gameId: 'durak', gains: {} } };
  r.host.removePlayer(seat(r, 'Ana').id);
  await until(() => ana.c.view().status === 'rejected', { what: 'removed' });
  gone(ana);
  const again = await join(r, 'Ana');
  await until(() => again.c.view().status === 'joined', { what: 'back in' });
  assert.equal(r.host.view().room.night.rows[0].dev, again.me.dev);
});

test('Pass the Aux takes new people mid-game, after asking if they were already in', async () => {
  const r = await room('aux', ['Ana', 'Ben']);
  assert.equal(r.host.start(), null);
  const cleo = await join(r, 'Cleo');
  await until(() => cleo.c.view().mine, { what: 'joined mid-game' });
  assert.equal(cleo.c.view().mine.phase, 'pick');
  gone(r.phones[1]);
  await until(() => !r.host.view().online.has(r.phones[1].me.dev));
  const dov = await join(r, 'Dov');
  await until(() => dov.c.view().hold?.fresh, { what: 'asked' });
  dov.c.claimSeat(null);
  await until(() => dov.c.view().mine, { what: 'in as new' });
  assert.equal(r.host.view().room.players.length, 5);
});
