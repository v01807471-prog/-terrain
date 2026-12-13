import { estimateUpdateRangeBytes } from './UpdateRangeBytes.js';

export function runUpdateRangeBytesSelfTests(): { passed: string[] } {
  const passed: string[] = [];
  const assert = (condition: boolean, message: string): void => {
    if (!condition) throw new Error(message);
    passed.push(message);
  };

  assert(estimateUpdateRangeBytes([{ start: 0, count: 6 }], 4, 12) === 24,
    'оценка учитывает число компонентов и размер элемента');
  assert(estimateUpdateRangeBytes([
    { start: 0, count: 4 }, { start: 3, count: 4 }, { start: 7, count: 2 }
  ], 4, 12) === 36, 'перекрывающиеся и соседние диапазоны не учитываются дважды');
  assert(estimateUpdateRangeBytes([], 4, 12) === 0
    && estimateUpdateRangeBytes([{ start: 2, count: 0 }], 4, 12) === 0,
    'пустые диапазоны дают нулевой объём');
  let rejected = 0;
  for (const run of [
    () => estimateUpdateRangeBytes([{ start: -1, count: 1 }], 4, 12),
    () => estimateUpdateRangeBytes([{ start: 11, count: 2 }], 4, 12),
    () => estimateUpdateRangeBytes([{ start: 0, count: 1 }], 0, 12),
    () => estimateUpdateRangeBytes([{ start: 0, count: 1.5 }], 4, 12)
  ]) {
    try { run(); } catch { rejected++; }
  }
  assert(rejected === 4, 'отклоняются отрицательные, дробные и выходящие за атрибут диапазоны');
  return { passed };
}
