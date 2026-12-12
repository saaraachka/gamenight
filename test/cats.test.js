// Cat outfits: every game has a wardrobe, every look's pieces exist on disk.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { LOOKS, GAME_LOOK, lookFor } from '../src/core/ui/cats.js';
import { CAT_COUNT } from '../src/core/ids.js';
import { registry } from './helpers.js';

test('every game dresses its cats, and every piece has an image', () => {
  for (const g of registry.list()) assert.ok(LOOKS[GAME_LOOK[g.id]], `no wardrobe for ${g.id}`);
  for (const [country, looks] of Object.entries(LOOKS)) {
    assert.equal(looks.length, 6, country);
    for (const piece of looks.flat().filter(Boolean)) assert.ok(existsSync(`public/cats/wear/${piece}.webp`), piece);
  }
  for (let c = 1; c <= CAT_COUNT; c++) assert.ok(lookFor(c, 'durak'));
  assert.equal(lookFor(1, null), null);
  assert.deepEqual(lookFor(1, 'durak'), ['ushanka', null]);
});
