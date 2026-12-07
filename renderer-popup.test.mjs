import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const bundle = readFileSync(new URL('./marble-team-maker-20261207.eb841bef.js', import.meta.url), 'utf8');
const start = bundle.indexOf('renderWinnerList(t,');
const method = bundle.slice(start, bundle.indexOf('renderWinner(t,e)', start));
const render = new Function('F', 'O', 'teamLabel', `return ({${method}}).renderWinnerList`)(
  () => ({ x: 1, y: 1, w: 24, h: 24 }), () => 24,
  (rank, marble) => marble.teamNumber ? `${marble.teamNumber}조` : `#${rank + 1}`
);

test('Winner popup groups actual teams without changing finish order, and fits its title', () => {
  const drawn = [];
  const ctx = new Proxy({}, { get: (_, key) => key === 'fillText' ? (...args) => drawn.push(args) : () => {} });
  const renderer = { ctx, width: 390, height: 844 };
  const marbles = [{ name: '둘', teamNumber: 2 }, { name: '하나', teamNumber: 1 }];
  render.call(renderer, marbles, { theme: {}, winnerRange: { start: 0 }, teamMode: { count: 2 } });
  assert.equal(drawn[0][0], '조편성 결과 (2개 조 · 2명)');
  assert.ok(drawn[0][3] > 0 && drawn[0][3] <= renderer.width);
  assert.deepEqual(drawn.slice(1).map(row => row[0]), ['1조', '하나', '2조', '둘']);
  assert.equal(marbles[0].name, '둘');
  assert.ok(renderer._resultCloseRect);
  drawn.length = 0;
  render.call(renderer, marbles, { theme: {}, winnerRange: { start: 0 } });
  assert.equal(drawn[0][0], 'Winners (2)');
  assert.equal(drawn[2][0], '둘');
});
