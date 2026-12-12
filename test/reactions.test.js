import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reactionsFor, waitingOn } from '../src/core/ui/reactions.js';

const view = (lastEvent, extra = {}) => ({ phase: 'playing', players: [{ id: 'a' }, { id: 'b' }, { id: 'c' }], lastEvent, ...extra });

test('reactions: an ordinary move makes the mover curious', () => {
  const r = reactionsFor(view({ seq: 1, type: 'start' }), view({ seq: 2, type: 'play', pid: 'a', left: 5 }));
  assert.deepEqual(r, [{ pid: 'a', mood: 'curious' }]);
});

test('reactions: a big play is smug for the player and shocking for everyone else', () => {
  const r = reactionsFor(view(null), view({ seq: 2, type: 'play', pid: 'b', scopa: true }));
  assert.deepEqual(r, [{ pid: 'b', mood: 'smug' }, { pid: 'a', mood: 'shocked' }, { pid: 'c', mood: 'shocked' }]);
});

test('reactions: last card draws side-eyes; picking up disappoints; a win delights', () => {
  assert.deepEqual(reactionsFor(view(null), view({ seq: 3, type: 'play', pid: 'c', left: 1 }))[1], { pid: 'a', mood: 'side-eye' });
  assert.deepEqual(reactionsFor(view(null), view({ type: 'take', pid: 'a' })), [{ pid: 'a', mood: 'disappointed' }]);
  assert.equal(reactionsFor(view(null), view({ type: 'win', pid: 'b' }))[0].mood, 'delighted');
});

test('reactions: nothing new, or no previous view, means no reaction', () => {
  const v = view({ seq: 4, type: 'play', pid: 'a' });
  assert.deepEqual(reactionsFor(v, v), []);
  assert.deepEqual(reactionsFor(null, v), []);
  assert.deepEqual(reactionsFor(view(null), view({ seq: 5, type: 'start', pid: 'a' })), []);
});

test('reactions: whose turn it is, across game shapes', () => {
  assert.equal(waitingOn({ phase: 'playing', turn: 'a' }), 'a');
  assert.equal(waitingOn({ phase: 'playing', turn: { pid: 'b' } }), 'b');
  assert.equal(waitingOn({ phase: 'playing', currentPlayerId: 'c' }), 'c');
  assert.equal(waitingOn({ phase: 'over', turn: 'a' }), null);
});
