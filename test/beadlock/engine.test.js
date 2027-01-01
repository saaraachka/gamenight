// Beadlock's rules: checking boards, the race, playing alone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import beadlock from '../../src/games/beadlock/rules.js';
import { act, startPuzzle } from '../../src/games/beadlock/engine.js';
import { LETTERS, locate } from '../../src/games/beadlock/pieces.js';
import { levelById } from '../../src/games/beadlock/levels.js';

const SET = { mode: 'challenge', set: 'starter', finish: 'all', hints: false, timer: 0 };
const P = (n) => Array.from({ length: n }, (_, i) => ({ id: `p${i + 1}`, name: `P${i + 1}` }));
const deal = (n, settings = {}, prev = null) => beadlock.start({ players: P(n), settings: { ...SET, ...settings }, prev, rng: () => 0.4 }).state;
const solution = (s) => { const l = levelById(s.level); return [...LETTERS].map((L, i) => (l.loose.includes(L) ? locate(i, [...l.solution].flatMap((c, j) => (c === L ? [j] : []))) : null)); };
const move = (s, board, x = {}) => ({ type: 'board', board, level: s.level, puzzleNo: s.puzzleNo, ...x });
const ok = (r) => { assert.ok(r.ok, r.error); return r.state; };

test('one to eight players, and no bots', () => {
  assert.deepEqual([beadlock.players.min, beadlock.players.max, beadlock.players.bots], [1, 12, false]);
  assert.equal(beadlock.bot, undefined);
});

test('a race: places in order, the first one wins, over when everyone is done', () => {
  let s = deal(3);
  const all = solution(s);
  const part = all.map((x, i) => (i === all.findIndex(Boolean) ? x : null));
  s = ok(beadlock.act(s, 'p1', move(s, part)));
  assert.ok(beadlock.publicView(s).players[0].filled > 0);
  s = ok(beadlock.act(s, 'p2', move(s, all)));
  assert.deepEqual([s.phase, s.result.p2.place, s.wins.p2], ['playing', 1, 1]);
  assert.deepEqual(beadlock.pending(s).actors, ['p1', 'p3']);
  assert.equal(beadlock.act(s, 'p2', move(s, part)).ok, false, 'done is done');
  s = ok(beadlock.act(s, 'p3', { type: 'giveUp' }));
  s = ok(beadlock.act(s, 'p1', move(s, all)));
  assert.deepEqual([s.phase, s.result.p1.place, s.result.p3.out], ['over', 2, 'gaveUp']);
  assert.equal(beadlock.tally(beadlock.publicView(s), 'p2'), 'won ×1');
  // Next puzzle: a different one, wins kept.
  const n = deal(3, {}, s);
  assert.notEqual(n.level, s.level);
  assert.equal(n.wins.p2, 1);
});

test('first to solve can end the race, and time can too', () => {
  let s = deal(2, { finish: 'first' });
  s = ok(beadlock.act(s, 'p1', move(s, solution(s))));
  assert.equal(s.phase, 'over');
  const t = beadlock.timeout(deal(2, { timer: 120 }));
  assert.deepEqual([t.phase, t.result.p1.out, t.result.p2.out], ['over', 'time', 'time']);
});

test('leaving a race does not hold the others up', () => {
  let s = beadlock.leave(deal(2), 'p2');
  assert.deepEqual([s.phase, s.result.p2.out], ['playing', 'left']);
  s = ok(beadlock.act(s, 'p1', move(s, solution(s))));
  assert.equal(s.phase, 'over');
});

test('boards are checked bead by bead', () => {
  const s = deal(2);
  const all = solution(s);
  const loose = all.flatMap((x, i) => (x ? [i] : []));
  const clash = all.slice(); clash[loose[1]] = [all[loose[1]][0], all[loose[0]][1], all[loose[0]][2]];
  assert.equal(beadlock.act(s, 'p1', move(s, clash)).ok, false, 'overlap or off the board');
  const locked = all.slice(); locked[all.findIndex((x) => !x)] = [0, 0, 0];
  assert.equal(beadlock.act(s, 'p1', move(s, locked)).ok, false, 'a locked piece cannot be moved');
  assert.equal(beadlock.act(s, 'p1', { ...move(s, all), puzzleNo: 9 }).ok, false, 'a board for another puzzle');
  assert.equal(beadlock.act(s, 'p1', move(s, all, { hint: true })).ok, false, 'hints are off in this race');
  assert.equal(beadlock.act(deal(2, { hints: true }), 'p1', move(s, all, { hint: true })).ok, true);
});

test('nobody sees where the others’ beads are until it is over', () => {
  let s = deal(2);
  const all = solution(s);
  s = ok(beadlock.act(s, 'p1', move(s, all)));
  assert.ok(beadlock.publicView(s).players.every((p) => p.board === null));
  assert.equal(beadlock.privateView(s, 'p2').board.some(Boolean), false);
  s = ok(beadlock.act(s, 'p2', { type: 'giveUp' }));
  assert.deepEqual(beadlock.publicView(s).players[0].board, all);
});

test('alone: in order, any puzzle you like, hints always on', () => {
  let s = deal(1);
  assert.equal(s.level, 'starter-1');
  assert.equal(beadlock.publicView(s).hintsOn, true);
  s = ok(beadlock.act(s, 'p1', { type: 'pick', level: 'expert-3' }));
  assert.equal(s.level, 'expert-3');
  assert.equal(beadlock.act(deal(2), 'p1', { type: 'pick', level: 'expert-3' }).ok, false);
  s = act(s, 'p1', move(s, solution(s)), s.startedAt + 65000).state;
  assert.deepEqual([s.phase, s.result.p1.ms], ['over', 65000]);
  assert.equal(deal(1, {}, s).level, 'expert-4', 'next puzzle carries on where you picked');
  assert.equal(deal(1, { set: 'shapes' }, s).level, 'shapes-1', 'a new setting starts that set');
});

test('free play is the empty board and all twelve pieces', () => {
  const s = startPuzzle({ players: P(1), settings: { ...SET, mode: 'free' } });
  const v = beadlock.publicView(s);
  assert.deepEqual([v.total, v.level.loose.length], [55, 12]);
});

test('only well-formed moves get through', () => {
  const b = new Array(12).fill(null);
  assert.deepEqual(beadlock.sanitize({ type: 'board', board: [[1, 2, 3], ...b.slice(1)], level: 'free', puzzleNo: 1, x: 1 }), { type: 'board', board: [[1, 2, 3], ...b.slice(1)], level: 'free', puzzleNo: 1 });
  for (const bad of [null, {}, { type: 'board', board: b.slice(1), level: 'free', puzzleNo: 1 }, { type: 'board', board: [[8, 0, 0], ...b.slice(1)], level: 'free', puzzleNo: 1 }, { type: 'board', board: [['1', 0, 0], ...b.slice(1)], level: 'free', puzzleNo: 1 }, { type: 'board', board: [[0, -1, 0], ...b.slice(1)], level: 'free', puzzleNo: 1 }, { type: 'pick' }]) assert.equal(beadlock.sanitize(bad), null);
});
