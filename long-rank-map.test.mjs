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
  const bumpers = long.entities.filter(entity => entity.shape.type === 'circle' && entity.position.y > 65);
  assert.equal(bumpers.length, 66);
  const ramps = long.entities.filter(entity => entity.shape.type === 'polyline' && entity.shape.points.length === 2);
  assert.equal(ramps.length, 4);
  assert.deepEqual(ramps.map(ramp => ramp.shape.points[0][0]), [8.25, 24, 8.25, 24]);
  const movingBars = long.entities.filter(entity => entity.type === 'kinematic' && [85, 135, 195, 245].includes(entity.position.y));
  assert.deepEqual(movingBars.map(bar => bar.position.y), [85, 135, 195, 245]);
  assert.ok(movingBars.every(bar => bar.props.angularVelocity && bar.shape.width <= 2.5));
  const bottomBars = long.entities.filter(entity => entity.type === 'kinematic' && entity.position.y >= 280);
  assert.deepEqual(bottomBars.map(bar => bar.position.y), [base.entities.at(-1).position.y + base.goalY * 2]);
  const wallX = (points, y) => {
    for (let i = 1; i < points.length; i++) {
      const [x0, y0] = points[i - 1], [x1, y1] = points[i];
      if (y >= y0 && y <= y1) return x0 + (x1 - x0) * (y - y0) / (y1 - y0);
    }
    throw Error(`No wall at ${y}`);
  };
  for (const entity of [...bumpers, ...movingBars]) {
    const {x, y} = entity.position, radius = entity.shape.radius ?? entity.shape.width;
    assert.ok(x - radius > wallX(long.entities[0].shape.points, y) + 0.2, `left clearance at ${y}`);
    assert.ok(x + radius < wallX(long.entities[1].shape.points, y) - 0.2, `right clearance at ${y}`);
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
