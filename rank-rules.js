export function rankWindow(total, order, selection, target, start, end) {
  const valid = value => Number.isInteger(value) && value >= 1 && value <= total;
  if (!Number.isInteger(total) || total < 2 || !['first', 'last'].includes(order) || !['all', 'single', 'range'].includes(selection)) throw Error('등수 설정을 확인해 주세요.');
  if (selection === 'all') [start, end] = [1, total];
  if (selection === 'single') [start, end] = [target, target];
  if (!valid(start) || !valid(end) || start > end) throw Error(`등수는 1~${total} 사이에서 시작 등수 이하의 끝 등수를 입력해 주세요.`);
  return order === 'first' ? {start: start - 1, end: end - 1} : {start: total - end, end: total - start};
}

export function rankedNames(names, total, order, window) {
  return names.map((name, index) => ({rank: order === 'first' ? window.start + index + 1 : total - window.start - index, name}))
    .sort((a, b) => a.rank - b.rank);
}
