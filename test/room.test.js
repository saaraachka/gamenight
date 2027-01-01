// Whole rooms over the offline transport: host phone + bots + another phone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHost } from '../src/core/host.js';
import { createClient } from '../src/core/client.js';
import { seal, createKeyring } from '../src/core/seal.js';
import { openBus } from '../src/core/net/local.js';
import { registry, device, net, until, sleep, freshCode, phonePolicy } from './helpers.js';
import { after } from 'node:test';

// Anything left open by a failing test would keep the process alive.
const open = new Set();
after(() => { for (const c of open) c.close(); });
const track = (x) => { open.add(x); return x; };

async function setup({ bots = 1 } = {}) {
  const code = freshCode();
  const N = net();
  const H = await device('Host');
  await N.db.createRoom({ code, game: 'durak', token: 'tok-' + code, hostKey: H.keys.publicJwk, hostName: 'Host' });
  const host = track(await createHost({ code, token: 'tok-' + code, registry, net: N, store: H.store, me: H.me, keys: H.keys, gameId: 'durak' }));
  host.setBotSpeed(0.005);
  const P = await device('Ana');
  const phone = track(await createClient({ code, role: 'player', net: N, me: P.me, keys: P.keys }));
  await until(() => phone.view().status === 'joined', { what: 'phone seated' });
  for (let i = 0; i < bots; i++) host.addBot();
  return { code, N, H, host, P, phone };
}

/** Play the phone and the host by policy until the game ends. */
async function playOut({ host, phone }, { maxMs = 25000 } = {}) {
  const t0 = Date.now();
  let lastSeq = -1;
  while (Date.now() - t0 < maxMs) {
    if (host.view().room.phase === 'over') return true;
    const hv = host.view().mine;
    const ha = hv && phonePolicy(hv);
    if (ha) host.act(ha);
    const pv = phone.view();
    if (pv.mine && pv.room.seq !== lastSeq) {
      const a = phonePolicy(pv.mine);
      if (a) {
        lastSeq = pv.room.seq;
        await phone.act(a);
      }
    }
    await sleep(15);
  }
  return false;
}

test('a full game: host + phone + bot, hands stay private, game ends', async () => {
  const r = await setup({ bots: 1 });
  const { host, phone, code } = r;
  assert.equal(host.view().room.players.length, 3);
  assert.equal(host.start(), null);
  await until(() => phone.view().mine?.hand?.length === 6, { what: 'phone got its hand' });

  // A snoop on the channel sees the public view, never a hand.
  const snoop = openBus({ code, meta: { pk: 'tv:snoop', role: 'tv', dev: 'snoop' } });
  const seen = [];
  snoop.on('message', (m) => m.t === 'state' && seen.push(m));
  await sleep(50);
  snoop.send({ t: 'sync' });
  await until(() => seen.length > 0, { what: 'snoop sees a state' });
  const s = seen.at(-1);
  assert.ok(s.room.game.players.every((p) => typeof p.count === 'number'));
  assert.equal(JSON.stringify(s.room).includes('"hand"'), false);
  for (const box of Object.values(s.priv)) assert.deepEqual(Object.keys(box).sort(), ['ct', 'iv']);
  snoop.close();

  assert.equal(await playOut(r), true, 'game finished');
  await until(() => phone.view().room.phase === 'over', { what: 'phone sees game over' });
  // Deal again keeps the durak tally.
  assert.equal(host.dealAgain(), null);
  assert.equal(host.view().room.phase, 'playing');
  const losses = host.view().room.game.players.reduce((t, p) => t + p.losses, 0);
  assert.ok(losses <= 1);
  phone.close();
  host.close();
});

test('tonight’s points reach the phones once per game and outlive a change of game', async () => {
  const r = await setup({ bots: 1 });
  const { host, phone } = r;
  assert.equal(host.view().room.night, null);
  assert.equal(host.start(), null);
  assert.equal(await playOut(r), true, 'game finished');
  await until(() => phone.view().room.night?.games === 1, { what: 'phone sees the standings' });
  const before = phone.view().room.night.rows;
  assert.equal(before.length, 2, 'people, not the bot');
  assert.ok(before.every((x) => x.points === x.gain && x.points >= 1));
  host.toLobby();
  host.setGame('bigtwo');
  await until(() => phone.view().room.gameId === 'bigtwo', { what: 'new game' });
  assert.deepEqual(phone.view().room.night.rows, before);
});

test('a phone that refreshes mid-game gets its hand back from the saved room', async () => {
  const r = await setup({ bots: 1 });
  r.host.start();
  await until(() => r.phone.view().mine?.hand?.length, { what: 'hand' });
  await sleep(1500); // let the throttled save land
  const hand = r.phone.view().mine.hand.slice().sort();
  r.phone.close();
  // Same device (same storage) opens the page again.
  const again = await createClient({ code: r.code, role: 'player', net: r.N, me: r.P.me, keys: r.P.keys });
  const first = again.view();
  assert.ok(first.room, 'room comes from the database straight away');
  assert.ok(first.mine?.hand?.length, 'own hand comes from the database straight away');
  await until(() => again.view().status === 'joined', { what: 'rejoined' });
  assert.deepEqual(again.view().mine.hand.slice().sort(), hand);
  again.close();
  r.host.close();
});

test('host leaves: phones see paused; host comes back and the game resumes', async () => {
  const r = await setup({ bots: 0 });
  r.host.start();
  await until(() => r.phone.view().mine?.hand?.length, { what: 'hand' });
  const seq = r.host.view().room.seq;
  await sleep(1400);
  r.host.close();
  await until(() => r.phone.view().paused, { timeout: 9000, what: 'paused' });
  // The host's app opens again on the same device.
  const host2 = await createHost({ code: r.code, token: 'tok-' + r.code, registry, net: r.N, store: r.H.store, me: r.H.me, keys: r.H.keys });
  await until(() => !r.phone.view().paused, { what: 'resumed' });
  assert.equal(host2.view().room.phase, 'playing');
  assert.ok(host2.view().room.seq >= seq);
  assert.equal(host2.view().mine.hand.length + r.phone.view().mine.hand.length > 0, true);
  host2.close();
  r.phone.close();
});

test('host restores from the sealed database copy when its local storage is gone', async () => {
  const r = await setup({ bots: 1 });
  r.host.start();
  await until(() => r.phone.view().mine?.hand?.length, { what: 'hand' });
  await sleep(1500);
  const hand = r.host.view().mine.hand.slice().sort();
  r.host.close();
  r.H.store.del(`host:${r.code}`); // e.g. a different browser profile, same keys
  const host2 = await createHost({ code: r.code, token: 'tok-' + r.code, registry, net: r.N, store: r.H.store, me: r.H.me, keys: r.H.keys });
  assert.equal(host2.view().room.phase, 'playing');
  assert.deepEqual(host2.view().mine.hand.slice().sort(), hand);
  host2.close();
  r.phone.close();
});

test('late joiners wait mid-game; spoofed actions are ignored', async () => {
  const r = await setup({ bots: 1 });
  r.host.start();
  const L = await device('Late');
  const late = await createClient({ code: r.code, role: 'player', net: r.N, me: L.me, keys: L.keys });
  await until(() => late.view().hold, { what: 'told to wait' });
  assert.match(late.view().hold.reason, /already started/);
  assert.equal(late.view().hold.seats.length, 0);
  late.close();

  // Someone pretending to be Ana, with their own key.
  const seq = r.host.view().room.seq;
  const M = await device('Mallory');
  const bus = openBus({ code: r.code, meta: { pk: 'player:m', role: 'player', dev: 'm' } });
  await sleep(50);
  const k = await createKeyring(M.keys.privateKey)(r.H.keys.publicJwk);
  bus.send({ t: 'act', dev: r.P.me.dev, box: await seal(k, { n: Date.now() * 1000, a: { type: 'take' } }) });
  await sleep(200);
  assert.equal(r.host.view().room.seq, seq);
  bus.close();
  r.phone.close();
  r.host.close();
});

test('a wrong room code ends in not-found', async () => {
  const N = net();
  const D = await device('Lost');
  const c = await createClient({ code: 'ZZZQ', role: 'player', net: N, me: D.me, keys: D.keys });
  await until(() => c.view().status === 'not-found', { timeout: 10000, what: 'not found' });
  c.close();
});

test('mid-game leave hands the seat to a bot; coming back takes it back', async () => {
  const r = await setup({ bots: 0 });
  r.host.start();
  await until(() => r.phone.view().mine?.hand?.length, { what: 'hand' });
  await r.phone.leave();
  await until(() => r.host.view().room.players.find((p) => p.dev === r.P.me.dev)?.standIn, { what: 'stand-in' });
  const back = await createClient({ code: r.code, role: 'player', net: r.N, me: r.P.me, keys: r.P.keys });
  await until(() => back.view().status === 'joined' && !r.host.view().room.players.find((p) => p.dev === r.P.me.dev)?.standIn, { what: 'seat handed back' });
  back.close();
  r.host.close();
});

test('cats: each seat gets a cat; picks travel to the host and everyone else', async () => {
  const code = freshCode();
  const N = net();
  const H = await device('Host');
  H.me.cat = 7;
  await N.db.createRoom({ code, game: 'durak', token: 'tok-' + code, hostKey: H.keys.publicJwk, hostName: 'Host' });
  const host = track(await createHost({ code, token: 'tok-' + code, registry, net: N, store: H.store, me: H.me, keys: H.keys, gameId: 'durak' }));
  const P = await device('Ana');
  P.me.cat = 12;
  const phone = track(await createClient({ code, role: 'player', net: N, me: P.me, keys: P.keys }));
  await until(() => phone.view().status === 'joined', { what: 'phone seated' });
  host.addBot();
  const seat = (v, dev) => v.room.players.find((p) => p.dev === dev);
  assert.equal(seat(host.view(), H.me.dev).cat, 7);
  assert.equal(seat(host.view(), P.me.dev).cat, 12);
  const bot = host.view().room.players.find((p) => p.bot);
  assert.ok(bot.cat >= 1 && bot.cat <= 24 && ![7, 12].includes(bot.cat), 'bots get a free cat');

  P.me.cat = 3;
  phone.setCat();
  await until(() => seat(phone.view(), P.me.dev)?.cat === 3, { what: 'phone cat change seen by the phone' });
  host.setCat(20);
  await until(() => seat(phone.view(), H.me.dev)?.cat === 20, { what: 'host cat change seen by the phone' });
  host.close(); phone.close();
});

test('cats are unique in a room: taken cats are refused, a joiner with a taken cat gets a free one', async () => {
  const code = freshCode();
  const N = net();
  const H = await device('Host');
  H.me.cat = 5;
  await N.db.createRoom({ code, game: 'durak', token: 'tok-' + code, hostKey: H.keys.publicJwk, hostName: 'Host' });
  const host = track(await createHost({ code, token: 'tok-' + code, registry, net: N, store: H.store, me: H.me, keys: H.keys, gameId: 'durak' }));
  const A = await device('Ana');
  A.me.cat = 5; // same as the host's
  const a = track(await createClient({ code, role: 'player', net: N, me: A.me, keys: A.keys }));
  await until(() => a.view().status === 'joined', { what: 'Ana seated' });
  const cats = () => host.view().room.players.map((p) => p.cat);
  const seat = (dev) => host.view().room.players.find((p) => p.dev === dev);
  assert.equal(seat(H.me.dev).cat, 5);
  assert.notEqual(seat(A.me.dev).cat, 5, 'joiner gets a different cat');
  const anaCat = seat(A.me.dev).cat;

  host.setCat(anaCat); // taken: refused
  assert.equal(seat(H.me.dev).cat, 5);
  A.me.cat = 5;
  a.setCat(); // taken by the host: refused
  await sleep(150);
  assert.equal(seat(A.me.dev).cat, anaCat);
  A.me.cat = 9;
  a.setCat(); // free: granted
  await until(() => seat(A.me.dev).cat === 9, { what: 'free cat granted' });
  for (let i = 0; i < 4; i++) host.addBot();
  assert.equal(new Set(cats()).size, cats().length, 'no two seats share a cat');
  host.close(); a.close();
});

test('a room opens with no game picked; the host picks, goes back, picks another', async () => {
  const code = freshCode();
  const N = net();
  const H = await device('Host');
  await N.db.createRoom({ code, game: 'durak', token: 'tok-' + code, hostKey: H.keys.publicJwk, hostName: 'Host' });
  const host = track(await createHost({ code, token: 'tok-' + code, registry, net: N, store: H.store, me: H.me, keys: H.keys }));
  const A = await device('Ana');
  const a = track(await createClient({ code, role: 'player', net: N, me: A.me, keys: A.keys }));
  await until(() => a.view().status === 'joined', { what: 'Ana seated' });
  assert.equal(host.view().room.chosen, null);
  assert.equal(host.start(), 'Pick a game first.');
  host.setGame('scopa');
  await until(() => a.view().room.chosen === 'scopa', { what: 'phone sees the pick' });
  host.unchooseGame();
  await until(() => a.view().room.chosen === null, { what: 'phone sees the game list again' });
  host.setGame('durak');
  assert.equal(host.view().room.chosen, 'durak');
  assert.equal(host.start(), null);
  await until(() => a.view().room.phase === 'playing', { what: 'game started' });
  host.close(); a.close();
});

test('a closed host sends no more updates (leaving a room shows where you went, not "closed")', async () => {
  const { host, phone } = await setup({ bots: 0 });
  const late = [];
  host.on('update', (v) => late.push(v));
  await host.endRoom(); // ends with an update still pending
  host.close();
  await sleep(50);
  assert.equal(late.length, 0, 'no update after close');
  phone.close();
});

test('a phone that missed the "closed" message notices the room closed and stops waiting', async () => {
  const { code, N, host, phone } = await setup({ bots: 0 });
  host.close(); // the host vanishes without telling anyone (phone asleep, app killed)
  await until(() => phone.view().hostOnline === false, { what: 'host seen as away' });
  await N.db.saveRoom({ code, token: 'tok-' + code, status: 'closed' }); // ...but the room was closed
  phone.resync(); // what the app does when it comes back to the foreground
  await until(() => phone.view().status === 'closed', { what: 'phone sees the room closed' });
  phone.close();
});
