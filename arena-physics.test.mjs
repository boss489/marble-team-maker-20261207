import assert from 'node:assert/strict';
import test from 'node:test';
import {ArenaPhysics} from './arena-physics.js';

function seeded(seed) { return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296); }

test('arena finishes with exact capacities and unique physical gate assignments across sizes', t => {
  const metrics = new Map();
  for (const total of [10, 30, 50, 100]) for (const count of [2, 3, 4, 6, 8, 12].filter(n => n <= total)) {
    for (let seed = 1; seed <= 5; seed++) {
      const names = Array.from({length: total}, (_, i) => `P${i}`);
      const arena = new ArenaPhysics(names, count, seeded(seed));
      let steps = 0, lastAt = 0;
      while (!arena.finished && steps++ < 120 * 240) { const before = arena.remaining; arena.step(1 / 120); if (before > 1 && arena.remaining === 1) lastAt = arena.time; }
      assert.ok(arena.finished, `${total} participants, ${count} teams, seed ${seed} stalled`);
      assert.deepEqual(arena.teams.map(t => t.length), arena.capacity);
      assert.deepEqual(new Set(arena.teams.flat()), new Set(names));
      const entry = metrics.get(total) || {runs: 0, finish: 0, last: 0}; entry.runs++; entry.finish += arena.time; entry.last += arena.time - lastAt; metrics.set(total, entry);
    }
  }
  for (const [total, {runs, finish, last}] of metrics) t.diagnostic(`${total}명: 평균 완료 ${(finish / runs).toFixed(1)}초, 마지막 구슬 ${(last / runs).toFixed(1)}초 (${runs}회)`);
});

test('first gate and participant assignments show no large directional or name bias', t => {
  const first = [0, 0, 0, 0], people = Array.from({length: 30}, () => [0, 0, 0, 0]);
  for (let seed = 1; seed <= 100; seed++) {
    const arena = new ArenaPhysics(Array.from({length: 30}, (_, i) => `P${i}`), 4, seeded(seed));
    let opening = -1, steps = 0;
    while (!arena.finished && steps++ < 120 * 240) for (const event of arena.step(1 / 120)) if (event.type === 'assign' && opening < 0) opening = event.gate;
    assert.ok(arena.finished, `seed ${seed} stalled`);
    first[opening]++;
    arena.teams.forEach((team, i) => team.forEach(name => people[Number(name.slice(1))][i]++));
  }
  assert.ok(first.every(n => n >= 10 && n <= 40), `first entries: ${first}`);
  assert.ok(people.flat().every(n => n >= 7 && n <= 42), 'a participant repeatedly landed in the same team');
  t.diagnostic(`첫 입구 진입: ${first.join('/')}; 개인별 조 배정 빈도: ${Math.min(...people.flat())}~${Math.max(...people.flat())}/100`);
});

test('balls are assigned only after entering a pocket, and a full gate reflects the next ball inward', () => {
  const arena = new ArenaPhysics(['A', 'B', 'C'], 2, seeded(1));
  const R = arena.radius, gate = arena.gateAngle(0);
  const first = arena.balls[0]; first.x = Math.cos(gate) * (R + 2); first.y = Math.sin(gate) * (R + 2); first.vx = Math.cos(gate) * 20; first.vy = Math.sin(gate) * 20;
  arena.step(1 / 120);
  assert.equal(arena.teams[0].length, 0, 'touching the circle opening alone does not assign');
  for (const ball of arena.balls.slice(0, 2)) { ball.x = Math.cos(gate) * (R + arena.pocketLength - 11); ball.y = Math.sin(gate) * (R + arena.pocketLength - 11); ball.vx = Math.cos(gate) * 160; ball.vy = Math.sin(gate) * 160; }
  const last = arena.balls[2]; last.x = Math.cos(gate) * (R - 7); last.y = Math.sin(gate) * (R - 7); last.vx = Math.cos(gate) * 160; last.vy = Math.sin(gate) * 160;
  arena.step(1 / 60);
  assert.equal(arena.teams[0].length, 2);
  assert.equal(arena.balls.length, 1);
  assert.ok(arena.balls[0].vy > 0, 'closed gate reflects the third ball inward');
});

test('restart creates a clean allocation', () => {
  const first = new ArenaPhysics(['A', 'B'], 2, seeded(1));
  first.teams[0].push('A');
  const restarted = new ArenaPhysics(first.names, first.count, seeded(1));
  assert.deepEqual(restarted.teams, [[], []]);
  assert.equal(restarted.remaining, 2);
});
