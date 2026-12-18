import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createLongRankMap, LONG_RANK_MAP_TITLE} from './long-rank-map.js';

const source = readFileSync(new URL('./marble-team-maker-20261207.eb841bef.js', import.meta.url), 'utf8');
const baseStart = source.indexOf('let c=[') + 'let c='.length;
const base = Function(`return ${source.slice(baseStart, source.indexOf('];c.push(', baseStart) + 1)}`)()[0];
const stage = createLongRankMap(base);
function wallX(wall, y) {
  const points = wall.shape.points;
  const i = points.findIndex((point, index) => index > 0 && point[1] >= y && points[index - 1][1] < y);
  const [x0, y0] = points[i - 1], [x1, y1] = points[i];
  return x0 + (x1 - x0) * (y - y0) / (y1 - y0);
}
// Exercise the shipped engine and WASM so collisions cannot drift from the game.
let factory;
globalThis.parcelRequire90c0 = {register(id, fn) {
  if (id !== '6fGU3') return;
  const module = {exports: {}};
  fn(module);
  factory = module.exports.default;
}};
await import('./Box2D.dde3e5da.js');
const Box2D = await factory({locateFile: () => 'Box2D.wasm',
  wasmBinary: readFileSync(new URL('./Box2D.b9b16b27.wasm', import.meta.url))});
delete globalThis.parcelRequire90c0;

function simulate(count, seed, timeScale = 1, placements, useSkills = true) {
  const math = Object.create(Math);
  math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
  const Physics = Function('Math', `${source.slice(source.indexOf('class B{'), source.indexOf('let E='))};return B;`)(math);
  const Marble = Function('Math', 'l', 'n', 'x', 'V',
    `${source.slice(source.indexOf('class M{'), source.indexOf('function v(t,e,i)'))};return M;`)(
    math, {dark: {}}, {None: 0, Impact: 1}, {useSkills},
    {lenSq: p => p.x * p.x + p.y * p.y, sub: (a, b) => ({x: a.x - b.x, y: a.y - b.y})});
  const physics = new Physics();
  physics.Box2D = Box2D;
  const gravity = new Box2D.b2Vec2(0, 10);
  physics.world = new Box2D.b2World(gravity);
  physics.createStage(stage);
  let marbles = Array.from({length: count}, (_, id) => new Marble(physics, id, count, `M${id}`, 0.1));
  const checkpoints = [80, 90, 130, 145, 190, 200, 240, 255, 320].map(y => ({y, order: []}));
  const finished = [];
  const removals = [];
  for (const marble of marbles) {
    marble.isActive = true;
    if (placements) {
      const p = new Box2D.b2Vec2(...placements[marble.id]);
      physics.marbleMap[marble.id].SetTransform(p, 0);
      Box2D.destroy(p);
    }
  }
  physics.start();
  let frame = 0, longestStall = {seconds: 0};
  const progress = new Map();
  try {
    for (; frame < 12000 / timeScale && marbles.length; frame++) {
      while (removals.length && removals[0].frame <= frame) physics.removeMarble(removals.shift().id);
      physics.step(0.01 * timeScale);
      for (const marble of marbles) {
        marble.update(10, timeScale);
        if (marble.skill === 1) physics.impact(marble.id);
        const previous = progress.get(marble.id) ?? {y: marble.y, frame};
        const stalled = (frame - previous.frame) * 0.01 * timeScale;
        if (stalled > longestStall.seconds) longestStall = {seconds: stalled, x: marble.x, y: marble.y};
        if (marble.y > previous.y + 0.5) progress.set(marble.id, {y: marble.y, frame});
        else progress.set(marble.id, previous);
        assert.ok(Number.isFinite(marble.x) && Number.isFinite(marble.y));
        if (marble.y > -300 && marble.y <= stage.goalY) {
          assert.ok(marble.x >= wallX(stage.entities[0], marble.y) - 0.05
            && marble.x <= wallX(stage.entities[1], marble.y) + 0.05,
          `marble escaped the course at ${marble.x}, ${marble.y}`);
        }
        for (const checkpoint of checkpoints) {
          if (marble.y > checkpoint.y && !checkpoint.order.includes(marble.id)) checkpoint.order.push(marble.id);
        }
      }
      marbles = marbles.filter(marble => {
        if (marble.y <= stage.goalY) return true;
        finished.push(marble.id);
        removals.push({id: marble.id, frame: frame + 50});
        return false;
      });
    }
    assert.equal(marbles.length, 0, `unfinished after 120 seconds: ${JSON.stringify(marbles.map(m => ({id: m.id, x: m.x, y: m.y})))}`);
    assert.equal(new Set(finished).size, count);
    let overtakes = 0;
    for (let i = 1; i < checkpoints.length; i++) {
      const before = checkpoints[i - 1].order, after = checkpoints[i].order;
      for (let a = 0; a < count; a++) for (let b = a + 1; b < count; b++) {
        if (after.indexOf(before[a]) > after.indexOf(before[b])) overtakes++;
      }
    }
    return {seconds: frame * 0.01 * timeScale, overtakes, longestStall};
  } finally {
    physics.clearMarbles();
    physics.clearEntities();
    Box2D.destroy(physics.world);
    Box2D.destroy(gravity);
  }
}

for (const count of [2, 6, 30, 100]) {
  test(`${count} marbles all cross the real finish line for 10 seeded races`, t => {
    let maxSeconds = 0, minOvertakes = Infinity, totalOvertakes = 0, maxStall = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const result = simulate(count, seed);
      maxStall = Math.max(maxStall, result.longestStall.seconds);
      maxSeconds = Math.max(maxSeconds, result.seconds);
      minOvertakes = Math.min(minOvertakes, result.overtakes);
      totalOvertakes += result.overtakes;
    }
    if (count >= 6) {
      assert.ok(minOvertakes > 0, 'each race must have overtakes');
      assert.ok(totalOvertakes / 10 >= count, `too few average position changes: ${totalOvertakes / 10}`);
    }
    assert.ok(maxStall < 20, `marble stopped progressing for ${maxStall}s`);
    t.diagnostic(`slowest finish ${maxSeconds.toFixed(2)}s; longest stall ${maxStall.toFixed(2)}s; checkpoint overtakes min ${minOvertakes}, average ${totalOvertakes / 10}`);
  });
}

test('slow motion also lets all marbles finish', () => {
  simulate(30, 42, 0.2);
});

test('finishing does not depend on random impact skills', () => {
  simulate(100, 42, 1, undefined, false);
});

test('marbles resting on wheels, added rotors, splitters and bumpers escape', () => {
  const placements = [[11, 84.4], [14.5, 134.4], [11, 194.4], [14.5, 244.4],
    [14.5, 140.74], [14.5, 250.74], [5, 81.3], [12.5, 289.3],
    [19.74, 91.77], [13.08, 179.61], [15.5, 328.39],
    ...stage.entities.filter(entity => entity.shape.color === '#a4bfff')
      .map(entity => [entity.position.x, entity.position.y - 0.38])];
  simulate(placements.length, 17, 1, placements);
});

test('long course waits for the final marble to physically arrive', () => {
  const checkFinish = Function('LONG_RANK_MAP_TITLE', 'CustomEvent', 'setTimeout',
    `return ({${source.slice(source.indexOf('_checkFinish(){'), source.indexOf('_calcTimeScale(){'))}})._checkFinish`)(
    LONG_RANK_MAP_TITLE, class {constructor(type, options) {this.detail = options.detail;}}, () => {});
  const events = [];
  const engine = {_isRunning: true, _stage: stage, _winnerRange: {start: 0, end: 1},
    _winners: [{name: 'first'}], _marbles: [{name: 'last', y: 85}], dispatchEvent: e => events.push(e)};
  checkFinish.call(engine);
  assert.equal(engine._isRunning, true);
  assert.equal(events.length, 0);
  engine._winners.push(engine._marbles.pop());
  checkFinish.call(engine);
  assert.equal(engine._isRunning, false);
  assert.deepEqual(events[0].detail.winners, ['first', 'last']);
});
