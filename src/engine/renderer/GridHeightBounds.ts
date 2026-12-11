/**
 * Обновляет вертикальные границы регулярной сетки после локального изменения.
 * Если прежний минимум/максимум был затронут, выполняется точный полный проход;
 * иначе достаточно проверить только изменённый прямоугольник.
 */
export interface GridHeightBounds {
  minY: number;
  maxY: number;
}

export interface GridVertexRect {
  minColumn: number;
  minRow: number;
  maxColumn: number;
  maxRow: number;
}

export function updateGridHeightBounds(
  positions: ArrayLike<number>,
  columns: number,
  rows: number,
  previous: GridHeightBounds,
  changed: GridVertexRect,
  previousExtremaTouched: boolean
): GridHeightBounds {
  if (!Number.isInteger(columns) || !Number.isInteger(rows) || columns < 1 || rows < 1
    || positions.length !== columns * rows * 3) {
    throw new RangeError('Размер массива позиций не соответствует сетке');
  }

  let minY = previous.minY;
  let maxY = previous.maxY;
  let minColumn = 0, minRow = 0, maxColumn = columns - 1, maxRow = rows - 1;
  if (previousExtremaTouched) {
    minY = Infinity;
    maxY = -Infinity;
  } else {
    minColumn = Math.max(0, Math.min(columns - 1, Math.floor(changed.minColumn)));
    maxColumn = Math.max(0, Math.min(columns - 1, Math.floor(changed.maxColumn)));
    minRow = Math.max(0, Math.min(rows - 1, Math.floor(changed.minRow)));
    maxRow = Math.max(0, Math.min(rows - 1, Math.floor(changed.maxRow)));
    if (maxColumn < minColumn || maxRow < minRow) return { minY, maxY };
  }

  for (let row = minRow; row <= maxRow; row++) {
    for (let column = minColumn; column <= maxColumn; column++) {
      const y = positions[(row * columns + column) * 3 + 1];
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  return { minY, maxY };
}
