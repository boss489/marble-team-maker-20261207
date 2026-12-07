const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export class ArenaPhysics {
  constructor(names, count, random = Math.random) {
    if (!Array.isArray(names) || names.length < 2 || count < 2 || count > names.length || !Number.isInteger(count)) throw Error('참가자와 조 개수를 확인해 주세요.');
    this.names = [...names]; this.count = count; this.random = random;
    this.capacity = Array.from({length: count}, (_, i) => Math.floor(names.length / count) + (i < names.length % count ? 1 : 0));
    if (this.capacity.reduce((a, b) => a + b, 0) !== names.length) throw Error('조별 정원 합계가 참가자 수와 다릅니다.');
    this.teams = Array.from({length: count}, () => []);
    this.radius = Math.max(195, Math.sqrt(names.length) * 25, count * 16);
    this.ballRadius = 6; this.pocketLength = 42; this.obstacleCount = Math.min(count, 12); this.phase = random() * TAU;
    this.gateHalfAngle = 24 / this.radius;
    this.time = 0; this.lastAssignedAt = 0; this.events = [];
    const slots = Array.from({length: names.length}, (_, i) => i);
    for (let i = slots.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [slots[i], slots[j]] = [slots[j], slots[i]]; }
    this.balls = names.map((name, i) => {
      const a = slots[i] * 2.3999632297 + random() * .12, d = 20 + Math.sqrt(slots[i]) * 9;
      const launch = random() * TAU, speed = 90 + random() * 45;
      return {id: i, name, x: Math.cos(a) * d, y: Math.sin(a) * d, vx: Math.cos(launch) * speed, vy: Math.sin(launch) * speed, history: [], trail: [], stuckAt: 0};
    });
  }
  get remaining() { return this.balls.length; }
  get finished() { return this.balls.length === 0; }
  gateAngle(i) { return -Math.PI / 2 + i * TAU / this.count; }
  gateAt(angle) {
    let best = -1, gap = Infinity;
    for (let i = 0; i < this.count; i++) {
      if (this.teams[i].length >= this.capacity[i]) continue;
      const difference = Math.abs(Math.atan2(Math.sin(angle - this.gateAngle(i)), Math.cos(angle - this.gateAngle(i))));
      if (difference < this.gateHalfAngle && difference < gap) { best = i; gap = difference; }
    }
    return best;
  }
  _bounce(ball, nx, ny, strength = 1) {
    const dot = ball.vx * nx + ball.vy * ny;
    if (dot < 0) { ball.vx -= 1.85 * dot * nx * strength; ball.vy -= 1.85 * dot * ny * strength; ball.squash = Math.min(.24, -dot / 700); this.events.push({type: 'hit', x: ball.x, y: ball.y, power: -dot}); }
  }
  _circle(ball, x, y, radius, kick = 0) {
    const dx = ball.x - x, dy = ball.y - y, dist = Math.hypot(dx, dy), limit = radius + this.ballRadius;
    if (dist >= limit) return;
    const nx = dist ? dx / dist : 1, ny = dist ? dy / dist : 0;
    ball.x = x + nx * limit; ball.y = y + ny * limit;
    this._bounce(ball, nx, ny);
    ball.vx += nx * kick; ball.vy += ny * kick;
  }
  _segment(ball, ax, ay, bx, by, kick = 0) {
    const dx = bx - ax, dy = by - ay;
    const t = clamp(((ball.x - ax) * dx + (ball.y - ay) * dy) / (dx * dx + dy * dy), 0, 1);
    this._circle(ball, ax + t * dx, ay + t * dy, 3, kick);
  }
  step(dt) {
    dt = Math.min(dt, 1 / 60); this.time += dt; this.events = [];
    const R = this.radius, catchUp = this.balls.length <= Math.max(4, this.names.length * .25), late = catchUp || this.time - this.lastAssignedAt > 6;
    const open = this.capacity.map((cap, i) => this.teams[i].length < cap ? i : -1).filter(i => i >= 0);
    for (const ball of this.balls) {
      ball.squash = (ball.squash || 0) * .88;
      const speed = Math.hypot(ball.vx, ball.vy);
      if (speed < 62) { const a = speed > 1 ? Math.atan2(ball.vy, ball.vx) : this.random() * TAU; ball.vx += Math.cos(a) * 90 * dt; ball.vy += Math.sin(a) * 90 * dt; }
      const idleFor = this.time - this.lastAssignedAt, delay = catchUp ? 0 : 4;
      if (late && idleFor > delay && open.length) {
        let dx = 0, dy = 0, nearest = Infinity;
        for (const i of open) { const a = this.gateAngle(i), target = R + this.pocketLength / 2, x = Math.cos(a) * target - ball.x, y = Math.sin(a) * target - ball.y, distance = x * x + y * y; if (distance < nearest) { nearest = distance; dx = x; dy = y; } }
        const force = Math.min(600, (idleFor - delay) * 40) / Math.sqrt(nearest);
        ball.vx += dx * force * dt; ball.vy += dy * force * dt;
      }
      const v = Math.hypot(ball.vx, ball.vy);
      if (v > 215) { ball.vx *= 215 / v; ball.vy *= 215 / v; }
      ball.trail.push({x: ball.x, y: ball.y}); if (ball.trail.length > 8) ball.trail.shift();
      ball.x += ball.vx * dt; ball.y += ball.vy * dt;
      // Each ring repeats once per gate so no gate owns a unique obstacle path.
      for (let i = 0; i < this.obstacleCount; i++) {
        const a = i * TAU / this.obstacleCount + this.phase;
        this._circle(ball, Math.cos(a) * R * .43, Math.sin(a) * R * .43, 13, (Math.sin(this.time * 3) > .7 ? 38 : 16) * dt);
        this._circle(ball, Math.cos(a) * (R * .65 + Math.sin(this.time * 1.7) * 10), Math.sin(a) * (R * .65 + Math.sin(this.time * 1.7) * 10), 9);
        this._segment(ball, Math.cos(a - .13) * R * .77, Math.sin(a - .13) * R * .77, Math.cos(a + .13) * R * .82, Math.sin(a + .13) * R * .82);
      }
      for (let i = 0; i < 2; i++) { const a = this.time * 1.15 + this.phase + i * Math.PI; this._segment(ball, Math.cos(a) * 14, Math.sin(a) * 14, Math.cos(a) * 55, Math.sin(a) * 55, 15 * dt); }
      const distance = Math.hypot(ball.x, ball.y), angle = Math.atan2(ball.y, ball.x);
      if (distance >= R - 10) {
        const nearest = Math.round(((angle + Math.PI / 2 + TAU) % TAU) / (TAU / this.count)) % this.count;
        for (let offset = -1; offset <= 1; offset++) {
          if (this.count === 2 && offset === 1) continue;
          const i = (nearest + offset + this.count) % this.count;
          if (this.teams[i].length >= this.capacity[i]) continue;
          const a = this.gateAngle(i), outer = R + this.pocketLength, h = this.gateHalfAngle;
          const point = (radius, theta) => [Math.cos(theta) * radius, Math.sin(theta) * radius];
          const [ix, iy] = point(R, a - h), [ox, oy] = point(outer, a - h);
          const [jx, jy] = point(R, a + h), [px, py] = point(outer, a + h);
          this._segment(ball, ix, iy, ox, oy);
          this._segment(ball, jx, jy, px, py);
          this._segment(ball, ox, oy, px, py);
        }
      }
      const gate = this.gateAt(angle);
      if (gate >= 0 && distance >= R + this.ballRadius) {
        this.teams[gate].push(ball.name); ball.assigned = true; this.lastAssignedAt = this.time;
        this.events.push({type: 'assign', name: ball.name, gate, x: ball.x, y: ball.y, closed: this.teams[gate].length === this.capacity[gate]});
      } else if (distance >= R - this.ballRadius && gate < 0) {
        const nx = ball.x / distance, ny = ball.y / distance;
        ball.x = nx * (R - this.ballRadius); ball.y = ny * (R - this.ballRadius);
        this._bounce(ball, -nx, -ny);
      }
      if (this.time - ball.stuckAt > 2) {
        const old = ball.history[0];
        if (old && Math.hypot(ball.x - old.x, ball.y - old.y) < 15) { const a = this.random() * TAU; ball.vx += Math.cos(a) * 55; ball.vy += Math.sin(a) * 55; }
        ball.history = [{x: ball.x, y: ball.y}]; ball.stuckAt = this.time;
      }
    }
    this.balls = this.balls.filter(b => !b.assigned);
    for (let i = 0; i < this.balls.length; i++) for (let j = i + 1; j < this.balls.length; j++) {
      const a = this.balls[i], b = this.balls[j], dx = b.x - a.x, dy = b.y - a.y, dist = Math.hypot(dx, dy);
      if (dist >= this.ballRadius * 2 || dist === 0) continue;
      const nx = dx / dist, ny = dy / dist, overlap = this.ballRadius * 2 - dist;
      a.x -= nx * overlap / 2; a.y -= ny * overlap / 2; b.x += nx * overlap / 2; b.y += ny * overlap / 2;
      const relative = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
      if (relative > 0) { const impulse = relative * .9; a.vx -= nx * impulse; a.vy -= ny * impulse; b.vx += nx * impulse; b.vy += ny * impulse; }
    }
    return this.events;
  }
}
