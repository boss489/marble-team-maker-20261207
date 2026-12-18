import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createLongRankMap} from './long-rank-map.js';

test('long rank map triples the course without changing the original', () => {
  const source = readFileSync(new URL('./marble-team-maker-20261207.eb841bef.js', import.meta.url), 'utf8');
  const start = source.indexOf('let c=[') + 'let c='.length;
  const end = source.indexOf('];c.push(', start) + 1;
  const base = Function(`return ${source.slice(start, end)}`)()[0];
  const original = JSON.stringify(base);
  const long = createLongRankMap(base);

  assert.equal(long.goalY, base.goalY * 3);
  assert.equal(long.zoomY, base.zoomY + base.goalY * 2);
  assert.ok(long.entities.length > base.entities.length);
  assert.equal(JSON.stringify(base), original);
  for (const wall of long.entities.slice(0, 2)) {
    assert.ok(wall.shape.points.some(([, y]) => y > base.goalY * 2));
    assert.ok(wall.shape.points.at(-1)[1] > long.goalY);
    const extensionPoints = wall.shape.points.filter(([, y]) => y >= 65 && y <= long.goalY);
    assert.ok(extensionPoints.every((point, index) => !index || point[1] - extensionPoints[index - 1][1] <= 30));
  }
  assert.deepEqual(long.entities.slice(0, 2).map(wall => wall.shape.points.filter(([x, y]) => y > 65 && y < 290 && (x === 2 || x === 17.5)).length), [4, 4]);
  const bumpers = long.entities.filter(entity => entity.type === 'static' && entity.shape.type === 'circle' && entity.position.y > 65);
  assert.equal(bumpers.length, 63);
  const ramps = long.entities.filter(entity => entity.shape.type === 'polyline' && entity.shape.points.length === 2);
  assert.equal(ramps.length, 4);
  assert.deepEqual(ramps.map(ramp => ramp.shape.points[0][0]), [8.25, 24, 8.25, 24]);
  const movingBars = long.entities.filter(entity => entity.type === 'kinematic' && entity.shape.type === 'box' && [85, 135, 195, 245].includes(entity.position.y));
  assert.equal(movingBars.length, 12);
  assert.ok(movingBars.every(bar => bar.props.angularVelocity && bar.shape.width <= 2.5));
  for (const y of [85, 135, 195, 245]) {
    const blades = movingBars.filter(bar => bar.position.y === y);
    assert.deepEqual(blades.map(bar => bar.shape.rotation), [0, Math.PI / 3, Math.PI * 2 / 3]);
    assert.equal(new Set(blades.map(bar => bar.props.angularVelocity)).size, 1);
    assert.ok(long.entities.some(entity => entity.position.y === y && entity.shape.type === 'circle'));
  }
  const bottomBar = long.entities.at(-1);
  assert.deepEqual(bottomBar, {...base.entities.at(-1), position: {
    ...base.entities.at(-1).position, y: base.entities.at(-1).position.y + base.goalY * 2,
  }});
  assert.equal(long.entities[0].shape.points.at(-1)[0], base.entities[0].shape.points.at(-1)[0]);
  assert.ok(long.entities[1].shape.points.at(-1)[0] - long.entities[0].shape.points.at(-1)[0] >= 1.5);
  assert.ok(!long.entities.some(entity => entity.type === 'static' && entity.shape.type === 'box' && entity.position.y >= 65));
  const wallX = (points, y) => {
    for (let i = 1; i < points.length; i++) {
      const [x0, y0] = points[i - 1], [x1, y1] = points[i];
      if (y >= y0 && y <= y1) return x0 + (x1 - x0) * (y - y0) / (y1 - y0);
    }
    throw Error(`No wall at ${y}`);
  };
  const rotors = long.entities.filter(entity => entity.type === 'kinematic');
  assert.equal(rotors.length, 34);
  const extraRotors = rotors.filter(entity => entity.shape.color === '#a4bfff');
  assert.equal(extraRotors.length, 10);
  for (const entity of [...bumpers, ...rotors.filter(entity => entity !== bottomBar)]) {
    const {x, y} = entity.position, radius = entity.shape.radius ?? Math.hypot(entity.shape.width, entity.shape.height);
    for (let dy = -radius; dy <= radius; dy += 0.1) {
      const halfWidth = Math.sqrt(Math.max(0, radius * radius - dy * dy));
      assert.ok(x - halfWidth > wallX(long.entities[0].shape.points, y + dy) + 0.5, `left clearance at ${x}, ${y + dy}`);
      assert.ok(x + halfWidth < wallX(long.entities[1].shape.points, y + dy) - 0.5, `right clearance at ${x}, ${y + dy}`);
    }
  }
  // The restored finish bar crosses the left wall, but leaves a full marble lane on its right.
  assert.ok(wallX(long.entities[1].shape.points, bottomBar.position.y)
    - bottomBar.position.x - Math.hypot(bottomBar.shape.width, bottomBar.shape.height) > 0.5);
  for (const rotor of extraRotors) {
    const radius = Math.hypot(rotor.shape.width, rotor.shape.height);
    for (const obstacle of long.entities.slice(2)) {
      if (obstacle === rotor) continue;
      const x = rotor.position.x - obstacle.position.x, y = rotor.position.y - obstacle.position.y;
      const shape = obstacle.shape;
      if (shape.type === 'circle' || shape.type === 'box') {
        const otherRadius = shape.radius ?? Math.hypot(shape.width, shape.height);
        assert.ok(Math.hypot(x, y) - otherRadius - radius > 0.6, `rotor clearance at ${rotor.position.y}`);
      } else for (let i = 1; i < shape.points.length; i++) {
        const [x0, y0] = shape.points[i - 1], [x1, y1] = shape.points[i];
        const dx = x1 - x0, dy = y1 - y0;
        const t = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / (dx * dx + dy * dy)));
        assert.ok(Math.hypot(x - x0 - t * dx, y - y0 - t * dy) - radius > 0.6, `rotor/ramp clearance at ${rotor.position.y}`);
      }
    }
  }
  for (const circle of bumpers) for (const ramp of ramps) {
    const {x, y} = circle.position;
    const [[x0, y0], [x1, y1]] = ramp.shape.points;
    const dx = x1 - x0, dy = y1 - y0;
    const t = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / (dx * dx + dy * dy)));
    assert.ok(Math.hypot(x - x0 - t * dx, y - y0 - t * dy) > 1.5, `ramp clearance at ${x}, ${y}`);
  }
  for (let i = 0; i < bumpers.length; i++) for (let j = i + 1; j < bumpers.length; j++) {
    const a = bumpers[i].position, b = bumpers[j].position;
    assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > 2, `circle clearance at ${a.x}, ${a.y}`);
  }
});
