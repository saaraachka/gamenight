// Ten and more at one table: everyone gets into the room, and the games hold up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registry } from './helpers.js';
import { suitOf, rankOf, beats } from '../src/games/durak/cards.js';

const people = (n) => Array.from({ length: n }, (_, i) => ({ id: `p${i + 1}`, name: `P${i + 1}`, bot: null }));
const begin = (id, n) => {
  const P = registry.get(id);
  const settings = Object.fromEntries(P.options.map((o) => [o.key, o.default]));
  return { P, r: P.start({ players: people(n), settings, prev: null, rng: Math.random }) };
};

test('Durak, Whiskers and Beadlock start with 10 and 12 players', () => {
  for (const id of ['durak', 'whiskers', 'beadlock']) for (const n of [10, 12]) {
    const { P, r } = begin(id, n);
    assert.equal(r.ok, true, `${id} with ${n}`);
    assert.equal(P.publicView(r.state).players.length, n);
  }
});

test('Durak big table: second-deck cards read right, and only the neighbours throw in', () => {
  assert.deepEqual([rankOf('10H2'), suitOf('10H2'), rankOf('2S'), suitOf('2S')], [10, 'H', 2, 'S']);
  assert.equal(beats('10H', '10H2', 'H'), false);
  const { P, r } = begin('durak', 10);
  let s = r.state;
  assert.equal(P.sanitize({ type: 'attack', card: '10H2' }).card, '10H2');
  s = P.act(s, s.attacker, { type: 'attack', card: s.hands[s.attacker][0] }).state;
  s = P.act(s, s.defender, { type: 'take' }).state;
  const waiting = P.pending(s).actors;
  assert.equal(waiting.length, 2);
  const bystander = s.order.find((p) => p !== s.defender && !waiting.includes(p));
  assert.equal(P.act(s, bystander, { type: 'done' }).ok, false);
  for (const p of waiting) s = P.act(s, p, { type: 'done' }).state;
  assert.equal(s.table.length, 0, 'the bout ends once both neighbours are done');
});
