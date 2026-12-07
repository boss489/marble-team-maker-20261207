import {rankWindow, rankedNames} from './rank-rules.js';
import {LONG_RANK_MAP_TITLE} from './long-rank-map.js';

const $ = id => document.getElementById(id);
const bridge = window.__arenaBridge;
let ranks = [], total = 0, order = 'first', windowRange = null, running = false;

function updateFields() {
  const rank = $('game-mode').value === 'rank', selection = $('rank-selection').value;
  const maps = $('map-select'), longMap = bridge.engine.getMaps().find(map => map.title === LONG_RANK_MAP_TITLE);
  if (longMap) {
    const option = [...maps.options].find(item => item.value === String(longMap.index));
    if (rank && !option) maps.add(new Option(longMap.title, longMap.index));
    if (!rank && option) {
      if (maps.value === option.value) { maps.value = '0'; bridge.engine.setMap(0); }
      option.remove();
    }
  }
  document.querySelector('#team-count').closest('.field').hidden = rank;
  document.querySelectorAll('.rank-field').forEach(field => {
    field.hidden = !rank || field.classList.contains('rank-number') && selection !== 'single' || field.classList.contains('rank-range') && selection !== 'range';
  });
  $('settings-title').textContent = rank ? '구슬로 나누는 등수' : '구슬로 만드는 랜덤 조편성';
  $('settings-subtitle').textContent = rank ? '실제 도착 순서로 등수를 정합니다. 원하는 등수나 범위만 확인할 수도 있습니다.' : '한 사람당 구슬 하나. 실제로 들어간 도착 구멍의 조에 배정됩니다.';
  $('game-hint').textContent = rank ? '먼저 도착한 순서 또는 마지막에 도착한 순서로 등수를 계산합니다. 이름은 외부로 전송하지 않습니다.' : '조별 정원은 최대 1명 차이로 계산되며, 구슬이 들어간 구멍으로 배정됩니다. 이름은 외부로 전송하지 않습니다.';
  $('start-button').textContent = rank ? '▶   등수 나누기 시작' : '▶   조편성 시작';
  for (const id of ['rank-target', 'rank-start', 'rank-end']) $(id).max = $('participant-count').textContent.replace(/\D/g, '') || '100';
}

$('game-mode').addEventListener('change', updateFields);
$('rank-selection').addEventListener('change', updateFields);
$('in_names').addEventListener('input', updateFields);
updateFields();

$('start-button').addEventListener('click', event => {
  if ($('game-mode').value !== 'rank') return;
  event.stopImmediatePropagation();
  try {
    const names = bridge.parseNames($('in_names').value);
    if (names.length < 2 || names.length > 100) throw Error('참가자는 2~100명이어야 합니다.');
    order = $('rank-order').value;
    windowRange = rankWindow(names.length, order, $('rank-selection').value, Number($('rank-target').value), Number($('rank-start').value), Number($('rank-end').value));
    total = names.length; ranks = [];
    bridge.engine.setMarbles(names);
    bridge.engine.setWinnerRange(windowRange.start, windowRange.end);
    bridge.engine.setSpeed(Number($('speed-select').value));
    bridge.begin(names);
    running = true;
    $('round-status').textContent = `${total}명 경주 중 · ${order === 'first' ? '먼저 도착하면 1등' : '마지막에 도착하면 1등'}`;
    bridge.engine.start();
  } catch (error) {
    $('error-message').textContent = error.message;
    $('error-message').hidden = false;
  }
}, true);

bridge.engine.addEventListener('goal', event => {
  if (!running || $('game-mode').value !== 'rank') return;
  running = false;
  ranks = rankedNames(event.detail.winners, total, order, windowRange);
  $('result-title').textContent = '등수 결과';
  $('result-summary').textContent = `${total}명 중 ${ranks[0].rank}~${ranks.at(-1).rank}등 · ${order === 'first' ? '도착 순서' : '역순'} 기준`;
  const list = document.createElement('ol');
  for (const {rank, name} of ranks) {
    const item = document.createElement('li');
    item.textContent = `${rank}등 · ${name}`;
    list.appendChild(item);
  }
  const card = document.createElement('article');
  card.className = 'team-card rank-card'; card.appendChild(list);
  $('teams').replaceChildren(card);
  $('result').hidden = false;
  $('round-status').textContent = '등수 나누기가 완료되었습니다';
  $('retry-button').textContent = '↻   다시 경주하기';
  bridge.engine._renderer.closeResultPopup();
});

$('retry-button').addEventListener('click', () => {
  if ($('game-mode').value !== 'rank') return;
  running = false; ranks = [];
  $('result-title').textContent = '조편성 완료!';
  $('retry-button').textContent = '↻   다시 편성하기';
});

$('copy-button').addEventListener('click', async event => {
  if (!ranks.length) return;
  event.stopImmediatePropagation();
  try { await navigator.clipboard.writeText(ranks.map(({rank, name}) => `${rank}등: ${name}`).join('\n')); $('round-status').textContent = '등수 결과를 복사했습니다'; }
  catch { $('round-status').textContent = '복사에 실패했습니다. CSV 저장을 이용해 주세요'; }
}, true);

$('csv-button').addEventListener('click', event => {
  if (!ranks.length) return;
  event.stopImmediatePropagation();
  const cell = value => `"${(/^[=+@\-\t\r]/.test(value) ? "'" : '') + value.replace(/"/g, '""')}"`;
  const csv = '\uFEFF' + [['등수', '이름'], ...ranks.map(({rank, name}) => [String(rank), name])].map(row => row.map(cell).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], {type: 'text/csv;charset=utf-8'}));
  const link = document.createElement('a'); link.href = url; link.download = '등수-결과.csv'; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}, true);
