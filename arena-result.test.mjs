import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('Arena finish shows the existing result screen over the arena', () => {
  const source = readFileSync(new URL('./arena-ui.js', import.meta.url), 'utf8');
  const code = source.slice(source.indexOf('function tick('), source.indexOf('function stop()'));
  const events = [];
  const game = {finished: true, teams: [['가'], ['나']]};
  const document = {body: {classList: {add(name) { events.push(name); }}}};
  const bridge = {engine: {_renderer: {closeResultPopup() { events.push('close-classic-popup'); }}}, finish(teams) { events.push(teams); }};
  const tick = new Function('game', 'draw', 'document', 'bridge',
    `let paused = true, finishAt = 100, last = 0, frame = 1; ${code}; return tick;`)(game, () => {}, document, bridge);

  tick(1000);
  assert.deepEqual(events, ['arena-result-visible', 'close-classic-popup', [['가'], ['나']]]);
});

test('Arena progress remains visible without a side panel', () => {
  const source = readFileSync(new URL('./arena-ui.js', import.meta.url), 'utf8');
  const code = source.slice(source.indexOf('function updatePanel('), source.indexOf('function draw('));
  const elements = {'arena-progress': {}};
  const game = {names: ['가', '나'], remaining: 1};
  const updatePanel = new Function('game', '$', `${code}; return updatePanel;`)(game, id => elements[id]);

  updatePanel();
  assert.equal(elements['arena-progress'].textContent, '전체 2 · 배정 1 · 남은 1 · 50%');
});

test('holding the arena doubles the selected playback speed', () => {
  const source = readFileSync(new URL('./arena-ui.js', import.meta.url), 'utf8');
  const code = source.slice(source.indexOf('function tick('), source.indexOf('function stop()'));
  const steps = (pointer, speed = '1', elapsed = 17) => {
    let count = 0;
    const game = {radius: 195, pocketLength: 42, finished: false, step() { count++; return []; }};
    const bridge = {engine: {_renderer: {width: 800, height: 600}}};
    const tick = new Function('game', 'bridge', '$', 'draw', 'requestAnimationFrame', 'fastForwardPointer',
      `let paused = false, accumulator = 0, last = 1000; ${code}; return tick;`)(
      game, bridge, () => ({value: speed}), () => {}, () => 1, pointer);
    tick(1000 + elapsed);
    return count;
  };

  assert.equal(steps(null), 2);
  assert.equal(steps(1), 4);
  assert.equal(steps(1, '4', 34), 32);
});
