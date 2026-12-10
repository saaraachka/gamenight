import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../src/core/ids.js';
import { deviceKeys, createKeyring, seal, open, isPublicJwk } from '../src/core/seal.js';
import { memBacking } from './helpers.js';

test('host and player derive the same key; a third device cannot read it', async () => {
  const host = await deviceKeys(createStore(memBacking()));
  const phone = await deviceKeys(createStore(memBacking()));
  const snoop = await deviceKeys(createStore(memBacking()));
  assert.ok(isPublicJwk(host.publicJwk));
  const hk = await createKeyring(host.privateKey)(phone.publicJwk);
  const pk = await createKeyring(phone.privateKey)(host.publicJwk);
  const box = await seal(hk, { hand: ['6H', '14S'] });
  assert.deepEqual(await open(pk, box), { hand: ['6H', '14S'] });
  const sk = await createKeyring(snoop.privateKey)(host.publicJwk);
  await assert.rejects(open(sk, box));
});

test('tampered boxes are rejected', async () => {
  const a = await deviceKeys(createStore(memBacking()));
  const k = await createKeyring(a.privateKey)(a.publicJwk);
  const box = await seal(k, { n: 1 });
  const bad = { ...box, ct: box.ct.slice(0, -4) + (box.ct.endsWith('AAAA') ? 'BBBB' : 'AAAA') };
  await assert.rejects(open(k, bad));
});

test('device keys persist across reloads', async () => {
  const backing = memBacking();
  const a = await deviceKeys(createStore(backing));
  const b = await deviceKeys(createStore(backing));
  assert.deepEqual(a.publicJwk, b.publicJwk);
});
