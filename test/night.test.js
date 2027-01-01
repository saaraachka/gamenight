// Tonight's points: the same for every game, kept when the room changes game.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registry } from './helpers.js';
import { placesBy, payOut, addGame, newNight, nightView } from '../src/core/night.js';

const ids = (n) => Array.from({ length: n }, (_, i) => `p${i + 1}`);

test('points by place: last always gets 1, ties share', () => {
  const pay = (values) => Object.values(payOut(placesBy(values.map((v, i) => ({ id: `p${i}`, v })), (p) => p.v)));
  assert.deepEqual(pay([9, 1]), [5, 1]);
  assert.deepEqual(pay([9, 5, 1]), [5, 3, 1]);
  assert.deepEqual(pay([1, 9, 5, 4, 3]), [1, 5, 3, 2, 1]);
  assert.deepEqual(pay([9, 9, 5, 1]), [5, 5, 2, 1]);
  assert.deepEqual(pay([7, 7]), [5, 5]);
});

test('the evening adds up across games; bots take places but aren’t listed', () => {
  const seats = [{ id: 'p1', dev: 'a', name: 'Ana' }, { id: 'p2', dev: 'b', name: 'Ben' }, { id: 'p3', bot: 'normal', name: 'Robo' }];
  let n = addGame(newNight(), { gameId: 'durak', places: { p1: 2, p2: 3, p3: 1 }, seats });
  n = addGame(n, { gameId: 'kozel', places: { p1: 3, p2: 1, p3: 2 }, seats });
  assert.equal(addGame(n, { gameId: 'mahjong', places: null, seats }), n, 'a drawn game counts for nobody');
  const v = nightView(n, [{ dev: 'b', name: 'Benny', cat: 4 }]);
  assert.deepEqual(v.rows.map((r) => [r.name, r.points, r.wins, r.gain, r.place]), [['Benny', 6, 1, 5, 1], ['Ana', 4, 0, 1, 2]]);
  assert.equal(nightView(newNight()), null);
});

test('every game can say who finished where', () => {
  const pl = (o) => Object.entries(o).map(([id, x]) => ({ id, ...x }));
  const P = (id, pub) => registry.get(id).places(pub);
  for (const g of registry.list()) assert.equal(typeof g.places, 'function', g.id);
  assert.deepEqual(P('durak', { players: pl({ p1: {}, p2: {}, p3: {} }), out: ['p3', 'p1'] }), { p1: 2, p2: 3, p3: 1 });
  assert.deepEqual(P('bigtwo', { winner: 'p2', players: pl({ p1: {}, p2: {}, p3: {} }), result: [{ pid: 'p1', left: 9 }, { pid: 'p2', left: 0 }, { pid: 'p3', left: 2 }] }), { p1: 3, p2: 1, p3: 2 });
  assert.deepEqual(P('kozel', { players: pl({ p1: { score: 104 }, p2: { score: 20 } }) }), { p1: 2, p2: 1 });
  assert.deepEqual(P('scala40', { champion: 'p1', players: pl({ p1: { score: 90 }, p2: { score: 120 }, p3: { score: 104 } }) }), { p1: 1, p2: 3, p3: 2 });
  assert.equal(P('mahjong', { winner: null, players: [] }), null);
  assert.equal(P('beadlock', { players: pl({ p1: { result: { out: 'time' } }, p2: {} }) }), false);
  assert.deepEqual(P('beadlock', { players: pl({ p1: { result: { out: 'time' } }, p2: { result: { place: 1 } } }) }), { p1: 2, p2: 1 });
});

// Real finished games: bots play them out.
for (const [id, n] of [['durak', 4], ['bigtwo', 4], ['scopa', 3], ['scala40', 3], ['mahjong', 4], ['tessera', 3], ['kozel', 4], ['whiskers', 4]]) {
  test(`${id}: a finished game gives everyone a place`, async () => {
    const P = registry.get(id);
    const settings = Object.fromEntries(P.options.map((o) => [o.key, o.default]));
    const players = ids(n).map((p) => ({ id: p, name: p, bot: 'normal' }));
    for (let game = 0; game < 6; game++) {
      let s = P.start({ players, settings, prev: null, rng: Math.random }).state;
      for (let i = 0; i < 20000 && !P.isOver(s); i++) {
        if (P.interlude?.is(P.publicView(s))) { s = P.interlude.next(s, Math.random).state; continue; }
        const pid = id === 'whiskers' && P.pending(s)?.actors[0]; // its clock only draws, so the bot plays
        s = pid ? P.act(s, pid, P.bot(s, pid)).state : P.timeout(s); // elsewhere the clock plays a legal move
      }
      assert.ok(P.isOver(s), 'finished');
      const places = P.places(P.publicView(s));
      if (!places) { assert.equal(id, 'mahjong'); continue; }
      assert.deepEqual(Object.keys(places).sort(), ids(n));
      assert.ok(Object.values(places).every((x) => Number.isInteger(x) && x >= 1 && x <= n), JSON.stringify(places));
      assert.ok(Object.values(places).includes(1));
    }
  });
}
