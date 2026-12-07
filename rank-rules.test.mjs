import test from 'node:test';
import assert from 'node:assert/strict';
import {rankWindow, rankedNames} from './rank-rules.js';

test('first arrival is rank 1 and a requested range stops after its last rank', () => {
  const window = rankWindow(5, 'first', 'range', 0, 2, 4);
  assert.deepEqual(window, {start: 1, end: 3});
  assert.deepEqual(rankedNames(['나', '다', '라'], 5, 'first', window), [
    {rank: 2, name: '나'}, {rank: 3, name: '다'}, {rank: 4, name: '라'},
  ]);
});

test('last arrival is rank 1 for a target and a range', () => {
  assert.deepEqual(rankWindow(5, 'last', 'single', 1, 0, 0), {start: 4, end: 4});
  const window = rankWindow(5, 'last', 'range', 0, 2, 4);
  assert.deepEqual(window, {start: 1, end: 3});
  assert.deepEqual(rankedNames(['나', '다', '라'], 5, 'last', window), [
    {rank: 2, name: '라'}, {rank: 3, name: '다'}, {rank: 4, name: '나'},
  ]);
});

test('whole ranking and invalid inputs', () => {
  assert.deepEqual(rankWindow(3, 'first', 'all', 0, 0, 0), {start: 0, end: 2});
  assert.deepEqual(rankWindow(3, 'last', 'all', 0, 0, 0), {start: 0, end: 2});
  for (const [start, end] of [[0, 2], [2, 4], [3, 2], [1.5, 2]]) {
    assert.throws(() => rankWindow(3, 'first', 'range', 0, start, end));
  }
});
