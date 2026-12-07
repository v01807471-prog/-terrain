/**
 * Добавляет диапазоны обновления для прямоугольника вершин в построчно хранимом атрибуте.
 * Координаты прямоугольника включительные; смещения измеряются в компонентах атрибута.
 */
export interface GridUpdateRangeTarget {
  clearUpdateRanges(): void;
  addUpdateRange(start: number, count: number): void;
}

export function addGridAttributeUpdateRanges(
  attribute: GridUpdateRangeTarget,
  columns: number,
  rows: number,
  minColumn: number,
  minRow: number,
  maxColumn: number,
  maxRow: number,
  itemSize: number
): number {
  attribute.clearUpdateRanges();

  if (!Number.isInteger(columns) || !Number.isInteger(rows)
    || !Number.isInteger(itemSize) || columns < 1 || rows < 1 || itemSize < 1) return 0;

  const x0 = Math.max(0, Math.min(columns - 1, Math.floor(minColumn)));
  const x1 = Math.max(0, Math.min(columns - 1, Math.floor(maxColumn)));
  const z0 = Math.max(0, Math.min(rows - 1, Math.floor(minRow)));
  const z1 = Math.max(0, Math.min(rows - 1, Math.floor(maxRow)));
  if (x1 < x0 || z1 < z0) return 0;

  const count = (x1 - x0 + 1) * itemSize;
  for (let row = z0; row <= z1; row++) {
    attribute.addUpdateRange((row * columns + x0) * itemSize, count);
  }
  return z1 - z0 + 1;
}
