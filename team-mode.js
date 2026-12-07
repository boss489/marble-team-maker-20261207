const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export function closedRampPaths(left, pitch, width, closed, y) {
  const paths = [], count = closed.length, slope = 0.24;
  for (let start = 0; start < count; start++) {
    if (!closed[start]) continue;
    let end = start;
    while (end + 1 < count && closed[end + 1]) end++;
    const hasLeft = start > 0, hasRight = end + 1 < count;
    if (hasLeft || hasRight) {
      const x0 = hasLeft ? left + (start - 0.5) * pitch + width / 2 : left;
      const x1 = hasRight ? left + (end + 1.5) * pitch - width / 2 : left + count * pitch;
      if (hasLeft && hasRight) {
        const middle = (x0 + x1) / 2;
        paths.push([[x0, y], [middle, y - (middle - x0) * slope], [x1, y]]);
      } else if (hasLeft) paths.push([[x0, y], [x1, y - (x1 - x0) * slope]]);
      else paths.push([[x0, y - (x1 - x0) * slope], [x1, y]]);
    }
    start = end;
  }
  return paths;
}

export function rampHeightAt(x, paths) {
  for (const points of paths) for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    if (x >= a[0] && x <= b[0]) return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]);
  }
  return null;
}

function distanceToSegment(x, y, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const t = clamp(((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1), 0, 1);
  return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy);
}

export class TeamMode {
  constructor(engine, count, total, onAssign = () => {}) {
    this.engine = engine;
    this.physics = engine.physics;
    this.count = count;
    this.total = total;
    this.onAssign = onAssign;
    this.goalY = engine._stage.goalY;
    this.origin = { 'Wheel of fortune': 15.55, BubblePop: 12.5, 'Pot of greed': 13, 'Yoru ni Kakeru': 11.5 }[engine._stage.title] ?? 13;
    this.pitch = Math.max(2.5, 30 / count);
    this.width = this.pitch - 0.36;
    this.left = this.origin - this.pitch * count / 2;
    this.centers = Array.from({ length: count }, (_, i) => this.left + (i + 0.5) * this.pitch);
    this.pegEndY = this.goalY + Math.max(14, count * 1.8);
    this.splitY = this.pegEndY + Math.max(8, this.pitch * count * 0.24 + 4);
    this.sensorY = this.splitY + 0.45;
    this.endY = this.splitY + 4;
    this.capacity = Array.from({ length: count }, (_, i) => Math.floor(total / count) + (i < total % count ? 1 : 0));
    this.teams = Array.from({ length: count }, () => []);
    this.closed = Array(count).fill(false);
    this.assigned = new Set();
    this.rampEntities = [];
    this.rampPaths = [];
    this.rampsDirty = false;
    this.recovering = new Set();
    this.simTime = 0;
    this.stallChecks = new Map();
    this.lastNudges = new Map();
    this.displayCounts = Array(count).fill(0);
    this.particles = [];
    this.highlight = null;
    this.holdUntil = 0;

    this.tracked = null;
    this.trackedUntil = 0;
    this.finished = false;
    try {
      const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (Audio) this.audio = new Audio();
    } catch {}
    for (const body of Object.values(this.physics.marbleMap ?? {})) body.SetBullet?.(true);
    this._build();
  }

  _entity(shape, position = { x: 0, y: 0 }) {
    return { type: 'static', position, shape, props: { density: 1, angularVelocity: 0, restitution: 0.2 } };
  }

  _build() {
    const g = this.goalY, split = this.splitY, end = this.endY;
    if (this.engine._stage.title === 'Yoru ni Kakeru') {
      const stageWalls = this.physics.entities.filter(entity => entity.shape?.type === 'box' && entity.shape.height === 800 && [2, 21].includes(entity.x));
      if (stageWalls.length === 2) {
        this.physics.removeEntities(stageWalls);
        // The original walls continue below the finish and block the outer team lanes.
        this.physics.createEntities(stageWalls.map(wall => this._entity({ ...wall.shape, height: g + 392 }, { x: wall.x, y: (g - 408) / 2 })));
      }
    }
    const walls = [-1, 1].map(side => this._entity({ type: 'polyline', rotation: 0, points: [
      [this.origin + side * 16, -300], [this.origin + side * 16, g + 2],
      [this.origin + side * this.count * this.pitch / 2, split],
      [this.origin + side * this.count * this.pitch / 2, end + 0.5],
    ] }));
    const floor = this._entity({ type: 'polyline', rotation: 0, points: [[this.left, end + 0.5], [this.left + this.count * this.pitch, end + 0.5]] });
    const pegs = [];
    for (let row = 0, y = g + 4; y < this.pegEndY - 3; row++, y += 3) {
      const half = 1 + (this.pitch * this.count / 2 - 1) * ((y - g - 1) / (this.pegEndY - g));
      for (let x = this.origin - half + 0.9 + (row % 2) * 0.7; x < this.origin + half - 0.4; x += 1.5) {
        pegs.push(this._entity({ type: 'circle', radius: 0.18, rotation: 0, color: '#b7c7de' }, { x, y }));
      }
    }
    this.physics.createEntities([...walls, floor, ...pegs]);
  }

  _lane(x) {
    const lane = Math.floor((x - this.left) / this.pitch);
    return lane >= 0 && lane < this.count && Math.abs(x - this.centers[lane]) <= this.pitch / 2 - 0.18 ? lane : -1;
  }

  _close(index) {
    if (this.closed[index]) return;
    this.closed[index] = true;
    this.rampsDirty = true;
    this._beep();
  }

  _rebuildRamps() {
    if (!this.rampsDirty || this.physics.world?.IsLocked?.()) return;
    const paths = closedRampPaths(this.left, this.pitch, this.width, this.closed, this.splitY);
    // Change bodies only after Step, with clearance for current and near-future marble positions.
    for (const marble of this.engine._marbles) {
      const velocity = this.physics.marbleMap?.[marble.id]?.GetLinearVelocity() ?? { x: 0, y: 0 };
      for (const points of paths) for (let i = 1; i < points.length; i++) {
        const clearance = Math.min(
          distanceToSegment(marble.x, marble.y, points[i - 1], points[i]),
          distanceToSegment(marble.x + velocity.x * 0.06, marble.y + velocity.y * 0.06, points[i - 1], points[i]),
        );
        if (clearance < 0.45) return;
      }
    }
    this.physics.removeEntities(this.rampEntities);
    const first = this.physics.entities.length;
    this.physics.createEntities(paths.map(points => this._entity({ type: 'polyline', rotation: 0, points, color: '#69717e' })));
    this.rampEntities = this.physics.entities.slice(first);
    for (const entity of this.rampEntities) {
      for (let fixture = entity.body.GetFixtureList?.(); fixture && this.physics.Box2D.getPointer(fixture); fixture = fixture.GetNext()) {
        const filter = fixture.GetFilterData();
        filter.set_categoryBits(2);
        fixture.SetFilterData(filter);
      }
    }
    this.rampPaths = paths;
    this.rampsDirty = false;
  }

  _beep() {
    try {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) return;
      this.audio ??= new Audio();
      if (this.audio.state === 'suspended') this.audio.resume().catch(() => {});
      const oscillator = this.audio.createOscillator(), gain = this.audio.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.value = 520;
      gain.gain.setValueAtTime(0.035, this.audio.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, this.audio.currentTime + 0.12);
      oscillator.connect(gain).connect(this.audio.destination);
      oscillator.start(); oscillator.stop(this.audio.currentTime + 0.12);
    } catch { /* Browsers may block audio until the next user gesture. */ }
  }

  _assign(marble, lane, now) {
    if (this.assigned.has(marble.id) || this.closed[lane] || this.teams[lane].length >= this.capacity[lane]) return false;
    this.assigned.add(marble.id);
    this.recovering.delete(marble.id);
    this.stallChecks.delete(marble.id);
    this.lastNudges.delete(marble.id);
    marble.teamNumber = lane + 1;
    this.teams[lane].push(marble.name);
    const { x, y } = marble.position;
    this.engine._winners.push(marble);
    this.physics.removeMarble(marble.id);
    this.highlight = { name: marble.name, lane, x, y, until: now + 1100 };
    this.holdUntil = now + 900;

    const color = `hsl(${Math.round(lane * 360 / this.count)} 85% 65%)`;
    for (let i = 0; i < 18; i++) {
      const angle = Math.random() * Math.PI * 2, speed = Math.random() * 3 + 1;
      this.particles.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: 1, color });
    }
    this.onAssign(marble.name, lane + 1, this.teams[lane].length, this.capacity[lane]);
    if (this.teams[lane].length === this.capacity[lane]) this._close(lane);

    return true;
  }

  _setRampPass(id, pass) {
    const fixture = this.physics.marbleMap?.[id]?.GetFixtureList?.();
    if (!fixture) return;
    const filter = fixture.GetFilterData();
    filter.set_maskBits(pass ? filter.get_maskBits() & ~2 : filter.get_maskBits() | 2);
    fixture.SetFilterData(filter);
  }

  _recoverOverflow(marble) {
    const lane = this._lane(marble.x);
    const paths = this.rampPaths.length ? this.rampPaths : closedRampPaths(this.left, this.pitch, this.width, this.closed, this.splitY);
    const surface = rampHeightAt(marble.x, paths);
    const returning = this.recovering.has(marble.id);
    if (surface === null || marble.y < surface - 0.55 || (lane >= 0 && !this.closed[lane])) {
      if (returning) {
        this._setRampPass(marble.id, false);
        this.recovering.delete(marble.id);
      }
      return false;
    }
    if (!returning && !(lane >= 0 && this.closed[lane] && marble.y > surface + 0.35)) return false;
    const body = this.physics.marbleMap?.[marble.id];
    if (!body) return false;
    if (!returning) {
      this.recovering.add(marble.id);
      this._setRampPass(marble.id, true);
    }
    // Restore an overflow marble through the ramp underside at a slow speed; keep walls and pegs solid.
    const velocity = body.GetLinearVelocity();
    this.physics.pushMarble(marble.id, 0, (-2.5 - velocity.y) * body.GetMass());
    return true;
  }

  _nudge(marble, horizontal, upward = 3.5) {
    if (this.simTime - (this.lastNudges.get(marble.id) ?? -Infinity) < 1500) return;
    const body = this.physics.marbleMap?.[marble.id];
    const velocity = body?.GetLinearVelocity() ?? { x: 0, y: 0 };
    if (velocity.y < -1.5) return;
    const mass = body?.GetMass() ?? 1;
    this.physics.pushMarble(marble.id, (clamp(horizontal, -5, 5) - velocity.x) * mass, (-upward - velocity.y) * mass);
    this.lastNudges.set(marble.id, this.simTime);
  }

  _limitRise(marble) {
    if (marble.y <= this.goalY) return;
    const body = this.physics.marbleMap?.[marble.id];
    if (!body) return;
    const velocity = body.GetLinearVelocity();
    if (velocity.y < -4.5) this.physics.pushMarble(marble.id, 0, (-4.5 - velocity.y) * body.GetMass());
  }

  _escapeStall(marble) {
    const { x, y } = marble.position;
    let check = this.stallChecks.get(marble.id);
    if (!check) {
      this.stallChecks.set(marble.id, { x, y, since: this.simTime, attempts: 0 });
      return;
    }
    // Measure travel over a time window; tiny frame-to-frame jitter must not hide a trapped marble.
    if (Math.hypot(x - check.x, y - check.y) > 0.45) {
      check.x = x; check.y = y; check.since = this.simTime; check.attempts = 0;
      return;
    }
    if (this.simTime - check.since < 1800) return;
    const spread = clamp((y - this.goalY - 2) / (this.splitY - this.goalY - 2), 0, 1);
    const halfWidth = 16 + (this.count * this.pitch / 2 - 16) * spread;
    const nearLeft = x < this.origin - halfWidth + 1.2;
    const nearRight = x > this.origin + halfWidth - 1.2;
    const direction = nearLeft ? 1 : nearRight ? -1 : Math.random() < 0.5 ? -1 : 1;
    const strength = Math.min(5, 3 + check.attempts);
    this._nudge(marble, direction * strength);
    check.since = this.simTime;
    check.attempts++;
  }

  update(deltaMs, timeScale) {
    const now = performance.now();
    this.simTime += deltaMs * timeScale;
    const engine = this.engine;
    const stillActive = [];
    for (const marble of engine._marbles) {
      marble.update(deltaMs, timeScale);
      if (marble.skill === 1) this.physics.impact(marble.id);
      const returning = this._recoverOverflow(marble);
      if (!returning) this._limitRise(marble);
      if (marble.y > this.goalY + 0.8 && !marble.fanKicked) {
        marble.fanKicked = true;
        this.physics.pushMarble(marble.id, (Math.random() - 0.5) * Math.min(15, this.count * this.pitch * 0.9), 0);
      }
      const lane = marble.y >= this.sensorY && marble.y <= this.endY + 0.5 ? this._lane(marble.x) : -1;
      if (lane >= 0 && !this.closed[lane] && this._assign(marble, lane, now)) continue;
      if (!returning && lane >= 0 && this.closed[lane] && (!marble.rejectedAt || this.simTime - marble.rejectedAt > 1500)) {
        marble.rejectedAt = this.simTime;
        this._nudge(marble, (Math.random() - 0.5) * 6);
      }
      if (!returning && marble.y > this.endY + 0.5 && (!marble.rejectedAt || this.simTime - marble.rejectedAt > 1000)) {
        marble.rejectedAt = this.simTime;
        this._nudge(marble, (Math.random() - 0.5) * 5);
      }
      if (!returning) this._escapeStall(marble);
      stillActive.push(marble);
    }
    engine._marbles = stillActive;
    this._rebuildRamps();
    for (let i = 0; i < this.count; i++) this.displayCounts[i] += (this.teams[i].length - this.displayCounts[i]) * 0.12;
    const seconds = deltaMs * timeScale / 1000;
    this.particles = this.particles.filter(p => (p.x += p.vx * seconds, p.y += p.vy * seconds, p.vy += 6 * seconds, p.life -= seconds * 1.8, p.life > 0));
    engine._timeScale = stillActive.length === 1 && stillActive[0].y > this.goalY ? 0.45 : 1;
    if (!this.finished && this.assigned.size === this.total && now >= this.holdUntil) {
      this.finished = true;
      engine._result = [...engine._winners];
      engine._isRunning = false;
      engine.dispatchEvent(new CustomEvent('goal', { detail: { winner: engine._winners[0]?.name, winners: engine._winners.map(m => m.name), teams: this.teams.map(team => [...team]) } }));
    }
  }

  updateCamera(camera, renderer) {
    const now = performance.now();
    const active = this.engine._marbles;
    const approaching = active.filter(m => m.y > this.goalY - 8);
    const candidate = approaching.sort((a, b) => b.y - a.y)[0] ?? active[0];
    if (!active.includes(this.tracked) || now >= this.trackedUntil) {
      this.tracked = candidate;
      this.trackedUntil = now + 500;
    }
    const focus = this.tracked;
    const viewW = renderer.width / 30, viewH = renderer.height / 30;
    const horizontalPadding = renderer.canvas?.getBoundingClientRect().width < 600 ? 2 : 6;
    camera.lock(true);
    this.inFinishView = !focus || approaching.length > 0 || focus.y > this.goalY - 10;
    if (this.inFinishView) {
      const openings = this.centers.filter((_, i) => !this.closed[i]);
      const xs = [...(openings.length ? openings : this.centers), ...approaching.map(m => m.x)];
      const minX = Math.min(...xs) - this.pitch / 2 - 0.6;
      const maxX = Math.max(...xs) + this.pitch / 2 + 0.6;
      const highestRamp = this.rampPaths.flat().map(point => point[1]);
      const minY = Math.min(this.splitY - 3, ...approaching.map(m => m.y), ...highestRamp) - 1;
      const maxY = Math.max(this.endY + 1, ...approaching.map(m => m.y));
      camera.setPosition({ x: (minX + maxX) / 2, y: (minY + maxY) / 2 });
      camera.zoom = clamp(Math.min((viewW - horizontalPadding) / (maxX - minX), (viewH - 4) / (maxY - minY + 2)), 0.03, 1.3);
    } else {
      camera.setPosition({ x: focus.x, y: focus.y });
      camera.zoom = 1;
    }
    camera.update({ marbles: [], stage: this.engine._stage, intensity: 0, targetIndex: 0, focusOnRival: false, viewSize: { x: viewW, y: viewH } });
  }

  renderWorld(ctx) {
    const now = performance.now();
    ctx.save();
    for (let i = 0; i < this.count; i++) {
      const x = this.centers[i], color = `hsl(${Math.round(i * 360 / this.count)} 85% 65%)`;
      ctx.fillStyle = this.closed[i] ? '#282c33' : color.replace(')', ' / .10)');
      ctx.fillRect(x - this.width / 2, this.sensorY, this.width, this.endY + 0.5 - this.sensorY);
      ctx.strokeStyle = this.closed[i] ? '#9ca3af' : color;
      ctx.lineWidth = this.highlight?.lane === i && this.highlight.until > now ? 0.13 : 0.06;
      ctx.strokeRect(x - this.width / 2, this.sensorY, this.width, this.endY + 0.5 - this.sensorY);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = this.closed[i] ? '#aaa' : color;
      ctx.font = `bold ${Math.min(0.85, this.pitch / 5)}px sans-serif`;
      const pulse = Math.min(1, Math.abs(this.teams[i].length - this.displayCounts[i]) * 2);
      ctx.font = `bold ${Math.min(0.85, this.pitch / 5) * (1 + pulse * 0.15)}px sans-serif`;
      ctx.fillText(`${i + 1}조${this.closed[i] ? ' 마감' : ''}`, x, this.splitY + 1.6);
      ctx.fillText(`${this.teams[i].length}/${this.capacity[i]}명`, x, this.splitY + 2.7);
    }
    if (this.highlight?.until > now) {
      ctx.globalAlpha = Math.min(1, (this.highlight.until - now) / 350);
      ctx.fillStyle = `hsl(${Math.round(this.highlight.lane * 360 / this.count)} 85% 65%)`;
      ctx.beginPath(); ctx.arc(this.highlight.x, this.highlight.y, 0.25, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    }
    for (const p of this.particles) {
      ctx.globalAlpha = p.life; ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, 0.08, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  renderOverlay(ctx, width, height) {
    if (!this.highlight || this.highlight.until < performance.now()) return;
    const { name, lane } = this.highlight;
    ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = 'bold 20px sans-serif'; ctx.fillStyle = `hsl(${Math.round(lane * 360 / this.count)} 85% 65%)`;
    ctx.fillText(this.assigned.size === this.total ? `조편성 완료! · ${name} → ${lane + 1}조` : `${name} → ${lane + 1}조`, width / 2, 34);
    ctx.restore();
  }

  dispose() {
    for (const id of this.recovering) this._setRampPass(id, false);
    this.recovering.clear();
    this.stallChecks.clear();
    this.lastNudges.clear();
    this.engine._camera.lock(false);
    this.audio?.close();
  }
}
