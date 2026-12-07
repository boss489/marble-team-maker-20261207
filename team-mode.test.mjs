import assert from 'node:assert/strict';
import test from 'node:test';
import { TeamMode, closedRampPaths, rampHeightAt } from './team-mode.js';

function setup(total, count, title = 'Wheel of fortune') {
  const physics = {
    entities: [], removed: [], impulses: [],
    Box2D: { b2Vec2: class { constructor(x, y) { this.x = x; this.y = y; } } },
    createEntities(items) { this.entities.push(...items.map(item => ({ ...item.position, shape: item.shape, body: { SetTransform() {} } }))); },
    removeEntities(items) { this.entities = this.entities.filter(entity => !items.includes(entity)); },
    removeMarble(id) { this.removed.push(id); },
    pushMarble(id, x, y) { this.impulses.push({ id, x, y }); },
    impact() {},
  };
  const events = [];
  const engine = {
    physics, _stage: { title, goalY: 111 }, _camera: { lock() {} },
    _marbles: [], _winners: [], _isRunning: true, dispatchEvent(event) { events.push(event); },
  };
  if (title === 'Yoru ni Kakeru') physics.createEntities([2, 21].map(x => ({ position: { x, y: 0 }, shape: { type: 'box', width: 1, height: 800, color: '#222' } })));
  const mode = new TeamMode(engine, count, total);
  function marble(id, lane) {
    const position = { x: mode.centers[lane], y: mode.sensorY + 0.1 };
    return { id, name: `P${id}`, hue: id * 20, position, get x() { return position.x; }, get y() { return position.y; }, update() {} };
  }
  return { mode, engine, physics, events, marble };
}

test('Yoru ni Kakeru opens the outer lanes only for team play', () => {
  const { mode, engine, physics } = setup(20, 4, 'Yoru ni Kakeru');
  const walls = physics.entities.filter(entity => entity.shape?.type === 'box' && [2, 21].includes(entity.x));
  assert.equal(walls.length, 2);
  assert(walls.every(wall => wall.y + wall.shape.height / 2 === mode.goalY - 8));
  assert.deepEqual(mode.centers.map(x => x < 2 || x > 21), [true, false, false, true]);
  assert.equal(engine._stage.title, 'Yoru ni Kakeru');
});

for (const [total, count, expected] of [
  [20, 4, [5, 5, 5, 5]], [23, 4, [6, 6, 6, 5]], [30, 6, [5, 5, 5, 5, 5, 5]], [23, 3, [8, 8, 7]],
]) {
  test(`${total} participants / ${count} holes fill only their physical holes`, () => {
    const { mode, engine, physics, marble } = setup(total, count);
    assert.deepEqual(mode.capacity, expected);
    let id = 0;
    for (let i = 0; i < count; i++) for (let j = 0; j < expected[i]; j++) engine._marbles.push(marble(++id, i));
    mode.update(10, 1);
    assert.deepEqual(mode.teams.map(t => t.length), expected);
    assert.equal(mode.assigned.size, total);
    assert.equal(physics.removed.length, total);
    assert(mode.closed.every(Boolean));
  });
}

test('simultaneous entry to one full hole never overfills it', () => {
  const { mode, engine, physics, marble } = setup(2, 2);
  engine._marbles.push(marble(1, 0), marble(2, 0));
  mode.update(10, 1);
  assert.deepEqual(mode.teams.map(t => t.length), [1, 0]);
  assert.equal(engine._marbles.length, 1);
  assert.equal(physics.impulses.some(i => i.id === 2 && i.y < 0), true);
  assert.equal(mode.closed[0], true);
  assert.equal(mode.rampEntities.length, 1);
});

test('simultaneous entry to different holes assigns the holes entered', () => {
  const { mode, engine, marble } = setup(2, 2);
  engine._marbles.push(marble(1, 1), marble(2, 0));
  mode.update(10, 1);
  assert.deepEqual(mode.teams, [['P2'], ['P1']]);
});

test('last open hole remains usable and final result uses hole teams', () => {
  const { mode, engine, events, marble } = setup(4, 2);
  engine._marbles.push(marble(1, 0), marble(2, 0));
  mode.update(10, 1);
  assert.deepEqual(mode.closed, [true, false]);
  engine._marbles.push(marble(3, 1), marble(4, 1));
  mode.update(10, 1);
  mode.holdUntil = 0;
  mode.update(10, 1);
  assert.deepEqual(events[0].detail.teams, [['P1', 'P2'], ['P3', 'P4']]);
  assert.equal(engine._isRunning, false);
});

test('restart creates fresh capacities, closed states and assignments', () => {
  const first = setup(2, 2);
  first.engine._marbles.push(first.marble(1, 0));
  first.mode.update(10, 1);
  first.mode.dispose();
  const next = setup(2, 2);
  assert.deepEqual(next.mode.teams, [[], []]);
  assert.deepEqual(next.mode.closed, [false, false]);
  assert.equal(next.mode.assigned.size, 0);
});

test('finish camera fits all holes on desktop and mobile', () => {
  const { mode, engine, marble } = setup(30, 6);
  engine._marbles.push(marble(1, 0), marble(2, 5));
  for (const [width, height] of [[1200, 700], [390, 844]]) {
    const camera = { lock() {}, setPosition(v) { this.position = v; }, set zoom(v) { this.targetZoom = v; }, update() {} };
    mode.updateCamera(camera, { width, height });
    assert(camera.targetZoom > 0 && camera.targetZoom <= 1.3);
    assert.equal(camera.position.x, mode.origin);
    assert((width / 30) / camera.targetZoom >= mode.count * mode.pitch);
  }
});

test('a marble cannot be assigned twice', () => {
  const { mode, marble } = setup(4, 2);
  const participant = marble(1, 1);
  assert.equal(mode._assign(participant, 1, 0), true);
  assert.equal(mode._assign(participant, 0, 1), false);
  assert.deepEqual(mode.teams, [[], ['P1']]);
});

test('the visible entrance width matches detection and separators reject entry', () => {
  const { mode } = setup(20, 4);
  for (let lane = 0; lane < mode.count; lane++) {
    assert.equal(mode._lane(mode.centers[lane]), lane);
    assert.equal(mode._lane(mode.centers[lane] + mode.width / 2 - 0.001), lane);
    assert.equal(mode._lane(mode.centers[lane] + mode.width / 2 + 0.001), -1);
  }
});

for (const side of [-1, 1]) {
  test(`${side < 0 ? 'left' : 'right'} corner: jitter cannot prevent an inward escape impulse`, () => {
    const { mode, physics, marble } = setup(20, 4);
    const participant = marble(1, 0);
    participant.position.x = mode.origin + side * 15.8;
    participant.position.y = mode.goalY + 1;
    mode._escapeStall(participant);
    for (let i = 1; i <= 180; i++) {
      mode.simTime = i * 10;
      participant.position.x += i % 2 ? 0.002 : -0.002;
      mode._escapeStall(participant);
    }
    assert.equal(physics.impulses.length, 1);
    assert(physics.impulses[0].x * side < 0);
    assert(physics.impulses[0].y < 0);
    assert.equal(mode.assigned.size, 0);
    mode.simTime += 1800;
    mode._escapeStall(participant);
    assert.equal(physics.impulses[1].y, physics.impulses[0].y);
    assert(Math.abs(physics.impulses[1].x) > Math.abs(physics.impulses[0].x));
    mode.dispose();
    assert.equal(mode.stallChecks.size, 0);
  });
}

test('moving marbles receive no stall impulse', () => {
  const { mode, physics, marble } = setup(20, 4);
  const participant = marble(1, 0);
  for (let i = 0; i < 600; i++) {
    mode.simTime = i * 10;
    participant.position.y += 0.02;
    mode._escapeStall(participant);
  }
  assert.equal(physics.impulses.length, 0);
});

test('escape nudges share a cooldown and do not stack while rising', () => {
  const { mode, physics, marble } = setup(20, 4);
  const participant = marble(1, 0), velocity = { x: 0, y: 2 };
  physics.marbleMap = { 1: { GetLinearVelocity: () => velocity, GetMass: () => 2 } };
  mode._nudge(participant, 3);
  assert.equal(velocity.y + physics.impulses[0].y / 2, -3.5);
  mode.simTime = 1000;
  mode._nudge(participant, 3);
  assert.equal(physics.impulses.length, 1);
  mode.simTime = 2000;
  velocity.y = -2;
  mode._nudge(participant, 3);
  assert.equal(physics.impulses.length, 1);
});

test('the bottom region caps upward speed with a physical impulse', () => {
  const { mode, physics, marble } = setup(20, 4);
  const participant = marble(1, 0);
  const velocity = { x: 1, y: -18 };
  physics.marbleMap = { 1: { GetLinearVelocity: () => velocity, GetMass: () => 2 } };
  mode._limitRise(participant);
  assert.equal(velocity.y + physics.impulses[0].y / 2, -4.5);
  assert.equal(physics.impulses[0].x, 0);
});

for (const [name, closed] of [
  ['left only', [false, true, true, true, true]],
  ['right only', [true, true, true, true, false]],
  ['middle only', [true, true, false, true, true]],
  ['irregular', [false, true, true, false, true, false, true]],
]) {
  test(`continuous ramps drain toward available openings: ${name}`, () => {
    const pitch = 5, width = 4.64, y = 100;
    const paths = closedRampPaths(0, pitch, width, closed, y);
    for (const path of paths) {
      assert(path.length === 2 || path.length === 3);
      for (let i = 1; i < path.length; i++) {
        assert(path[i][0] > path[i - 1][0]);
        assert(Math.abs(path[i][1] - path[i - 1][1]) > 0);
      }
      const lowEnds = [path[0], path.at(-1)].filter(point => point[1] === y);
      assert(lowEnds.length > 0);
      for (const [x] of lowEnds) {
        assert(closed.some((isClosed, i) => !isClosed && Math.abs(Math.abs(x - (i + 0.5) * pitch) - width / 2) < 1e-8));
      }
      if (path.length === 3) {
        assert.equal(path[0][1], path[2][1]);
        assert(path[1][1] < path[0][1]);
        assert.equal(path[1][0], (path[0][0] + path[2][0]) / 2);
      }
    }
    if (name === 'left only' || name === 'right only') assert.equal(paths.length, 1);
    if (name === 'middle only') assert.equal(paths.length, 2);
  });
}

test('ramp replacement waits for clearance and an unlocked physics world', () => {
  const { mode, engine, physics, marble } = setup(20, 4);
  mode._close(0);
  const path = closedRampPaths(mode.left, mode.pitch, mode.width, mode.closed, mode.splitY)[0];
  const participant = marble(1, 0);
  participant.position.x = (path[0][0] + path[1][0]) / 2;
  participant.position.y = (path[0][1] + path[1][1]) / 2;
  engine._marbles = [participant];
  mode._rebuildRamps();
  assert.equal(mode.rampsDirty, true);
  assert.equal(mode.rampEntities.length, 0);
  participant.position.y -= 3;
  physics.world = { IsLocked: () => true };
  mode._rebuildRamps();
  assert.equal(mode.rampsDirty, true);
  physics.world.IsLocked = () => false;
  mode._rebuildRamps();
  assert.equal(mode.rampsDirty, false);
  assert.equal(mode.rampEntities.length, 1);
});

test('the last active marble and last open hole are both framed, with assigned marbles excluded', () => {
  const { mode, engine, marble } = setup(24, 6);
  mode.closed = [false, true, true, true, true, true];
  const active = marble(1, 5);
  active.position.y = mode.splitY - 2;
  engine._marbles = [active];
  engine._winners = [marble(2, 2)];
  const camera = { lock() {}, setPosition(v) { this.position = v; }, set zoom(v) { this.targetZoom = v; }, update() {} };
  mode.updateCamera(camera, { width: 640, height: 900 });
  const halfWidth = 640 / 30 / camera.targetZoom / 2;
  assert(Math.abs(active.x - camera.position.x) < halfWidth);
  assert(Math.abs(mode.centers[0] - camera.position.x) < halfWidth);
  assert.equal(mode.tracked, active);
  assert.equal(mode.inFinishView, true);
});

test('overflow passes only ramps at a low upward speed and restores collisions above the surface', () => {
  const { mode, physics, marble } = setup(20, 4);
  mode.closed[0] = true;
  mode.rampPaths = closedRampPaths(mode.left, mode.pitch, mode.width, mode.closed, mode.splitY);
  const participant = marble(1, 0);
  const surface = rampHeightAt(participant.x, mode.rampPaths);
  participant.position.y = surface + 2;
  let mask = 0xffff;
  const filter = { get_maskBits: () => mask, set_maskBits: value => { mask = value; } };
  const fixture = { GetFilterData: () => filter, SetFilterData() {} };
  physics.marbleMap = { 1: { GetFixtureList: () => fixture, GetLinearVelocity: () => ({ x: 1, y: 0 }), GetMass: () => 2 } };
  assert.equal(mode._recoverOverflow(participant), true);
  assert.equal(mask, 0xfffd);
  assert.equal(mask & 1, 1);
  assert.equal(physics.impulses[0].x, 0);
  assert.equal(physics.impulses[0].y / 2, -2.5);
  assert.equal(mode.assigned.size, 0);
  participant.position.y = surface - 0.6;
  assert.equal(mode._recoverOverflow(participant), false);
  assert.equal(mask, 0xffff);
  assert.equal(mode.recovering.size, 0);
});

test('marbles above a closed ramp retain collisions and follow the surface', () => {
  const { mode, physics, marble } = setup(20, 4);
  mode.closed[0] = true;
  mode.rampPaths = closedRampPaths(mode.left, mode.pitch, mode.width, mode.closed, mode.splitY);
  const participant = marble(1, 0);
  participant.position.y = rampHeightAt(participant.x, mode.rampPaths) - 0.3;
  assert.equal(mode._recoverOverflow(participant), false);
  assert.equal(mode.recovering.size, 0);
  assert.equal(physics.impulses.length, 0);
});

test('the highest possible closed ramp stays below the fixed peg field', () => {
  const { mode } = setup(30, 6);
  const paths = closedRampPaths(mode.left, mode.pitch, mode.width, [false, true, true, true, true, true], mode.splitY);
  const highestRamp = Math.min(...paths.flat().map(point => point[1]));
  assert(highestRamp > mode.pegEndY + 3);
});
