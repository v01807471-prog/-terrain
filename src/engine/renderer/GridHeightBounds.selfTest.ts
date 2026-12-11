import { updateGridHeightBounds } from './GridHeightBounds.js';

export function runGridHeightBoundsSelfTests(): { passed: string[] } {
  const passed: string[] = [];
  const assert = (condition: boolean, message: string): void => {
    if (!condition) throw new Error(message);
    passed.push(message);
  };
  const positions = new Float32Array([
    0, 0, 0, 1, 1, 0, 2, 2, 0,
    0, 3, 1, 1, 4, 1, 2, 5, 1,
    0, 6, 2, 1, 7, 2, 2, 8, 2
  ]);
  positions[13] = 20;
  const expanded = updateGridHeightBounds(positions, 3, 3, { minY: 0, maxY: 8 },
    { minColumn: 1, minRow: 1, maxColumn: 1, maxRow: 1 }, false);
  assert(expanded.minY === 0 && expanded.maxY === 20,
    'локальная область расширяет вертикальные границы без полного обхода сетки');

  positions[1] = 2;
  const contracted = updateGridHeightBounds(positions, 3, 3, expanded,
    { minColumn: 0, minRow: 0, maxColumn: 0, maxRow: 0 }, true);
  assert(contracted.minY === 1 && contracted.maxY === 20,
    'затронутый прежний минимум запускает точный пересчёт экстремумов');

  const unchanged = updateGridHeightBounds(positions, 3, 3, contracted,
    { minColumn: 2, minRow: 2, maxColumn: 1, maxRow: 1 }, false);
  assert(unchanged.minY === contracted.minY && unchanged.maxY === contracted.maxY,
    'пустой обратный диапазон сохраняет прежние границы');
  let rejected = false;
  try { updateGridHeightBounds(positions, 2, 2, contracted,
    { minColumn: 0, minRow: 0, maxColumn: 1, maxRow: 1 }, false); } catch { rejected = true; }
  assert(rejected, 'несоответствие размера буфера сетке отклоняется');
  return { passed };
}
