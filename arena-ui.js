import {ArenaPhysics} from './arena-physics.js';

const $ = id => document.getElementById(id);
const bridge = window.__arenaBridge;
const screen = $('arena-screen'), canvas = $('arena-canvas'), canvasWrap = canvas.parentElement;
let game = null, frame = 0, last = 0, accumulator = 0, paused = false, fastForwardPointer = null, sound = null, effects = [], assigned = [], calloutUntil = 0, finishAt = 0, lastHitSound = 0, classicRender = null, classicWinnerProgress = null;
const theme = bridge.engine._theme;
const colors = i => `hsl(${Math.round(i * 360 / game.count)} 50% 50%)`;
const marbleColor = i => `hsl(${360 / game.names.length * i} 100% ${theme.marbleLightness}%)`;

function tone(frequency, duration = .09) {
  if (!$('arena-sound').checked) return;
  try {
    sound ??= new (window.AudioContext || window.webkitAudioContext)();
    if (sound.state === 'suspended') sound.resume();
    const oscillator = sound.createOscillator(), gain = sound.createGain();
    oscillator.frequency.value = frequency; oscillator.type = 'sine';
    gain.gain.setValueAtTime(.035, sound.currentTime);
    gain.gain.exponentialRampToValueAtTime(.001, sound.currentTime + duration);
    oscillator.connect(gain).connect(sound.destination); oscillator.start(); oscillator.stop(sound.currentTime + duration);
  } catch {}
}
function updatePanel() {
  if (!game) return;
  const assigned = game.names.length - game.remaining;
  $('arena-progress').textContent = `전체 ${game.names.length} · 배정 ${assigned} · 남은 ${game.remaining} · ${Math.round(assigned / game.names.length * 100)}%`;
}
function draw(now) {
  const renderer = bridge.engine._renderer;
  const source = renderer.canvas, rect = source.getBoundingClientRect(), view = source.getContext('2d'), worldScale = .07;
  const entities = [], marbles = [];
  const line = (points, color) => entities.push({x: 0, y: 0, angle: 0, shape: {type: 'polyline', points: points.map(([x, y]) => [x * worldScale, y * worldScale]), ...(color ? {color} : {})}});
  const R = game.radius;
  for (let i = 0; i < game.count; i++) {
    const a = game.gateAngle(i), h = game.gateHalfAngle;
    const start = a + h, end = a + Math.PI * 2 / game.count - h;
    line(Array.from({length: 18}, (_, n) => { const t = start + (end - start) * n / 17; return [R * Math.cos(t), R * Math.sin(t)]; }));
    const side = (radius, s) => [radius * Math.cos(a + s * h), radius * Math.sin(a + s * h)];
    if (game.teams[i].length === game.capacity[i]) line([side(R, -1), side(R, 1)], colors(i));
    else line([side(R, -1), side(R + game.pocketLength, -1)], colors(i));
    if (game.teams[i].length < game.capacity[i]) {
      line([side(R, 1), side(R + game.pocketLength, 1)], colors(i));
      line([side(R + game.pocketLength, -1), side(R + game.pocketLength, 1)], colors(i));
    }
  }
  for (let i = 0; i < game.obstacleCount; i++) {
    const a = i * Math.PI * 2 / game.obstacleCount + game.phase, d = R * .65 + Math.sin(game.time * 1.7) * 10;
    for (const [distance, radius] of [[R * .43, 13], [d, 9]]) entities.push({x: Math.cos(a) * distance * worldScale, y: Math.sin(a) * distance * worldScale, angle: 0, shape: {type: 'circle', radius: radius * worldScale}});
    line([[Math.cos(a - .13) * R * .77, Math.sin(a - .13) * R * .77], [Math.cos(a + .13) * R * .82, Math.sin(a + .13) * R * .82]]);
  }
  for (let i = 0; i < 2; i++) {
    const a = game.time * 1.15 + game.phase + i * Math.PI;
    line([[Math.cos(a) * 14, Math.sin(a) * 14], [Math.cos(a) * 55, Math.sin(a) * 55]]);
  }
  for (const ball of game.balls) {
    marbles.push({name: ball.name, hue: 360 / game.names.length * ball.id, x: ball.x * worldScale, y: ball.y * worldScale, size: game.ballRadius * 2 * worldScale, render(context, zoom, _outline, _mini, _skin, _viewport, marbleTheme) {
      context.fillStyle = `hsl(${this.hue} 100% ${marbleTheme.marbleLightness}%)`;
      context.beginPath(); context.arc(this.x, this.y, this.size / 2, 0, Math.PI * 2); context.fill();
      context.save(); context.font = '12pt sans-serif'; context.textAlign = 'left'; context.textBaseline = 'alphabetic'; context.strokeStyle = 'black'; context.lineWidth = 2; context.translate(this.x, this.y + .25); context.scale(1 / zoom, 1 / zoom); context.strokeText(this.name, 0, 0); context.fillStyle = `hsl(${this.hue} 100% 70%)`; context.fillText(this.name, 0, 0); context.restore();
    }});
  }
  const viewZoom = Math.min(1, Math.min(renderer.width, renderer.height) / (60 * ((R + game.pocketLength + 80) * worldScale)));
  const camera = {x: 0, y: 0, zoom: viewZoom, renderScene(context, size, render) { context.save(); context.scale(viewZoom, viewZoom); context.translate(size.x / (60 * viewZoom), size.y / (60 * viewZoom)); render(context); context.restore(); }};
  renderer.render({camera, stage: {adBoards: []}, entities, marbles, winners: assigned, particleManager: bridge.engine._particleManager, effects: [], winnerRange: {start: 0, end: game.names.length - 1}, result: null, size: {x: renderer.width, y: renderer.height}, theme}, []);
  const screenScale = rect.width / renderer.width, centerX = rect.width / 2, centerY = rect.height / 2, pixelsPerWorld = 30 * screenScale * viewZoom;
  view.save(); view.setTransform(source.width / rect.width, 0, 0, source.height / rect.height, 0, 0);
  view.font = 'bold 13px sans-serif'; view.textAlign = 'center'; view.textBaseline = 'middle';
  for (let i = 0; i < game.count; i++) {
    const a = game.gateAngle(i);
    const label = game.count <= 12 ? `${i + 1}조 ${game.teams[i].length}/${game.capacity[i]}` : `${i + 1}`;
    view.font = 'bold 16px sans-serif';
    const width = view.measureText(label).width + 16, height = 28;
    const distance = (R + game.pocketLength) * worldScale * pixelsPerWorld + height / 2 + 6;
    const x = centerX + Math.cos(a) * distance, y = centerY + Math.sin(a) * distance;
    view.fillStyle = 'rgba(8, 15, 32, .92)'; view.strokeStyle = colors(i); view.lineWidth = 2;
    view.beginPath();
    if (typeof view.roundRect === 'function') view.roundRect(x - width / 2, y - height / 2, width, height, 8);
    else {
      const left = x - width / 2, top = y - height / 2, right = left + width, bottom = top + height;
      view.moveTo(left + 8, top); view.arcTo(right, top, right, bottom, 8); view.arcTo(right, bottom, left, bottom, 8);
      view.arcTo(left, bottom, left, top, 8); view.arcTo(left, top, right, top, 8); view.closePath();
    }
    view.fill(); view.stroke();
    view.fillStyle = '#fff'; view.fillText(label, x, y);
  }
  effects = effects.filter(e => now - e.at < 650);
  for (const e of effects) { const p = (now - e.at) / 650; view.fillStyle = e.color; view.globalAlpha = 1 - p * p; view.fillRect(centerX + e.vx * p, centerY + e.vy * p, 3, 3); }
  view.globalAlpha = 1; view.restore();
  if (now > calloutUntil) $('arena-callout').textContent = '';
  return;
}
function tick(now) {
  if (!game) return;
  const delta = Math.min((now - (last || now)) / 1000, .05); last = now;
  const renderer = bridge.engine._renderer, viewZoom = Math.min(1, Math.min(renderer.width, renderer.height) / (60 * ((game.radius + game.pocketLength + 80) * .07)));
  if (!paused) {
    accumulator += delta * Number($('speed-select').value) * (fastForwardPointer === null ? 1 : 2);
    let steps = 0, maxSteps = fastForwardPointer === null ? 24 : 48;
    while (accumulator >= 1 / 120 && steps++ < maxSteps) {
      for (const event of game.step(1 / 120)) {
        if (event.type === 'assign') {
          assigned.push({name: event.name, hue: 360 / game.names.length * game.names.indexOf(event.name), team: event.gate});
          bridge.engine._particleManager.shot(renderer.width / 2 + event.x * .07 * 30 * viewZoom, renderer.height / 2 + event.y * .07 * 30 * viewZoom);
          tone(520, .12); updatePanel(); document.body.classList.toggle('arena-final', game.remaining === 1);
        } else if (event.power > 90 && effects.length < 30) { for (let i = 0; i < 4; i++) { const a = Math.random() * Math.PI * 2; effects.push({x: event.x, y: event.y, vx: Math.cos(a) * 22, vy: Math.sin(a) * 22, color: `hsl(${Math.random() * 360} 50% 50%)`, at: now}); } if (now - lastHitSound > 250) { tone(240, .05); lastHitSound = now; } }
      }
      accumulator -= 1 / 120;
    }
    if (steps > maxSteps) accumulator = 0;
  }
  draw(now);
  if (game.finished) {
    if (!finishAt) { finishAt = now; tone(520, .3); $('arena-callout').textContent = '조편성 완료!'; calloutUntil = now + 1000; for (let i = 0; i < 26; i++) { const a = i * Math.PI * 2 / 26; effects.push({x: 0, y: 0, vx: Math.cos(a) * 120, vy: Math.sin(a) * 120, color: colors(i % game.count), at: now}); } }
    if (now - finishAt > 850) {
      const teams = game.teams.map(t => [...t]);
      paused = true; frame = 0; document.body.classList.add('arena-result-visible');
      bridge.engine._renderer.closeResultPopup(); bridge.finish(teams); return;
    }
  }
  frame = requestAnimationFrame(tick);
}
function stop() { cancelAnimationFrame(frame); frame = 0; game = null; fastForwardPointer = null; screen.hidden = true; document.body.classList.remove('arena-active', 'arena-final', 'arena-result-visible'); if (classicRender) { bridge.engine._render = classicRender; classicRender = null; document.body.appendChild(bridge.engine._renderer.canvas); bridge.engine._renderer.refreshSize(); } if (classicWinnerProgress) { bridge.engine._renderer.renderWinnerProgress = classicWinnerProgress; classicWinnerProgress = null; } $('arena-callout').textContent = ''; if (sound) { sound.close().catch(() => {}); sound = null; } }
function begin(names, count) {
  stop(); game = new ArenaPhysics(names, count); bridge.begin(names); screen.hidden = false; document.body.classList.add('arena-active');
  classicRender = bridge.engine._render; bridge.engine._render = () => {};
  const renderer = bridge.engine._renderer;
  classicWinnerProgress = renderer.renderWinnerProgress;
  renderer.renderWinnerProgress = function({winners, winnerRange, theme}) {
    const ctx = this.ctx, line = 24, pad = 10, x = 12, y = 12, width = Math.min(220, this.width - 24), maxRows = Math.max(0, Math.floor((this.height - 80) / line)), rows = maxRows ? winners.slice(-maxRows) : [];
    const height = pad * 2 + line * (rows.length + 1);
    ctx.save(); ctx.fillStyle = theme.winnerBackground; ctx.fillRect(x, y, width, height);
    ctx.strokeStyle = '#ffd700'; ctx.lineWidth = 2; ctx.strokeRect(x, y, width, height);
    ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.font = 'bold 15px sans-serif'; ctx.fillStyle = theme.winnerText;
    ctx.fillText(`배정 ${winners.length} / ${winnerRange.end + 1}`, x + pad, y + pad + line / 2);
    rows.forEach((marble, index) => { const rowY = y + pad + line * (index + 1.5); ctx.font = 'bold 14px sans-serif'; ctx.fillStyle = `hsl(${marble.hue} 100% ${theme.marbleLightness}%)`; ctx.fillText(`${marble.team + 1}조`, x + pad, rowY); ctx.fillText(marble.name, x + 62, rowY); });
    ctx.restore();
  };
  const rendererCanvas = renderer.canvas; canvas.remove(); rendererCanvas.id = 'arena-canvas'; canvasWrap.appendChild(rendererCanvas); renderer.refreshSize();
  effects = []; assigned = []; paused = false; accumulator = 0; last = 0; finishAt = 0; $('arena-pause').textContent = '일시정지'; updatePanel(); frame = requestAnimationFrame(tick);
}
function validate() {
  const names = bridge.parseNames($('in_names').value), count = Number($('team-count').value);
  if (names.length < 2 || names.length > 100) throw Error('참가자는 2~100명이어야 합니다.');
  if (!Number.isInteger(count) || count < 2 || count > names.length) throw Error(`조 수는 2~${names.length} 사이여야 합니다.`);
  return {names, count};
}
$('start-button').addEventListener('click', event => {
  if ($('game-mode').value !== 'arena') return;
  event.stopImmediatePropagation();
  try { const {names, count} = validate(); begin(names, count); }
  catch (error) { $('error-message').textContent = error.message; $('error-message').hidden = false; }
}, true);
$('arena-pause').addEventListener('click', () => { paused = !paused; $('arena-pause').textContent = paused ? '계속' : '일시정지'; });
canvasWrap.addEventListener('pointerdown', event => { if (game && fastForwardPointer === null) fastForwardPointer = event.pointerId; });
for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, event => { if (event.pointerId === fastForwardPointer) fastForwardPointer = null; });
window.addEventListener('blur', () => { fastForwardPointer = null; });
$('arena-restart').addEventListener('click', () => { if (game) begin(game.names, game.count); });
$('arena-back').addEventListener('click', () => { stop(); bridge.cancel(); });
$('mode-back').addEventListener('click', () => { stop(); bridge.engine._isRunning = false; bridge.engine.clearMarbles(); bridge.cancel(); });
$('retry-button').addEventListener('click', () => { stop(); }, true);
function updateMapLimit() {
  const arena = $('game-mode').value === 'arena';
  $('map-select').closest('.field').hidden = arena;
  const limit = !arena && bridge.engine.getCurrentMap()?.title === 'Yoru ni Kakeru' ? 4 : 100;
  $('team-count').max = String(limit);
  if (Number($('team-count').value) > limit) $('team-count').value = String(limit);
}
$('game-mode').addEventListener('change', updateMapLimit);
$('map-select').addEventListener('change', updateMapLimit);
