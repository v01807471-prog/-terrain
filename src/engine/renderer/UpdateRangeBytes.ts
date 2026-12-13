/**
 * Оценивает объём компонентных диапазонов BufferAttribute до передачи в GPU.
 * Перекрывающиеся и соседние диапазоны объединяются, чтобы не учитывать байты дважды.
 */
export interface ComponentUpdateRange {
  start: number;
  count: number;
}

export function estimateUpdateRangeBytes(
  ranges: readonly ComponentUpdateRange[],
  bytesPerElement: number,
  componentCount: number
): number {
  if (!Number.isSafeInteger(bytesPerElement) || bytesPerElement <= 0
    || !Number.isSafeInteger(componentCount) || componentCount < 0) {
    throw new RangeError('Некорректный размер элемента или атрибута');
  }

  const intervals: Array<{ start: number; end: number }> = [];
  for (const range of ranges) {
    if (!Number.isSafeInteger(range.start) || !Number.isSafeInteger(range.count)
      || range.start < 0 || range.count < 0
      || range.start + range.count > componentCount) {
      throw new RangeError('Диапазон обновления выходит за границы атрибута');
    }
    if (range.count > 0) intervals.push({ start: range.start, end: range.start + range.count });
  }
  intervals.sort((a, b) => a.start - b.start || a.end - b.end);

  let components = 0;
  let start = -1;
  let end = -1;
  for (const interval of intervals) {
    if (start < 0) {
      start = interval.start;
      end = interval.end;
    } else if (interval.start <= end) {
      end = Math.max(end, interval.end);
    } else {
      components += end - start;
      start = interval.start;
      end = interval.end;
    }
  }
  if (start >= 0) components += end - start;

  const bytes = components * bytesPerElement;
  if (!Number.isSafeInteger(bytes)) throw new RangeError('Оценка объёма превышает безопасный целочисленный диапазон');
  return bytes;
}
