import { addGridAttributeUpdateRanges, type GridUpdateRangeTarget } from './GridUpdateRanges.js';

export function runGridUpdateRangeSelfTests(): { passed: string[] } {
  const passed: string[] = [];
  const assert = (condition: boolean, message: string): void => {
    if (!condition) throw new Error(message);
    passed.push(message);
  };
  class TestAttribute implements GridUpdateRangeTarget {
    ranges: Array<{ start: number; count: number }> = [];
    clearUpdateRanges(): void { this.ranges.length = 0; }
    addUpdateRange(start: number, count: number): void { this.ranges.push({ start, count }); }
  }

  const attribute = new TestAttribute();
  const rows = addGridAttributeUpdateRanges(attribute, 5, 4, 1, 1, 3, 2, 3);
  assert(rows === 2, 'возвращается число затронутых строк');
  assert(attribute.ranges.length === 2
    && attribute.ranges[0].start === 18 && attribute.ranges[0].count === 9
    && attribute.ranges[1].start === 33 && attribute.ranges[1].count === 9,
  'диапазоны учитывают число компонентов и построчную раскладку');

  addGridAttributeUpdateRanges(attribute, 5, 4, -4, -2, 1, 1, 3);
  assert(attribute.ranges.length === 2
    && attribute.ranges[0].start === 0 && attribute.ranges[0].count === 6
    && attribute.ranges[1].start === 15 && attribute.ranges[1].count === 6,
  'границы диапазона ограничиваются размерами сетки');

  const invalidRows = addGridAttributeUpdateRanges(attribute, 5, 4, 4, 3, 2, 1, 3);
  assert(invalidRows === 0 && attribute.ranges.length === 0,
    'пустой обратный прямоугольник очищает предыдущие диапазоны');

  const invalidSize = addGridAttributeUpdateRanges(attribute, 0, 4, 0, 0, 1, 1, 3);
  assert(invalidSize === 0 && attribute.ranges.length === 0,
    'некорректный размер сетки не создаёт диапазоны');

  return { passed };
}
