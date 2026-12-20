/** Описание неделимой операции синхронизации одного edit patch. */
export interface TerrainUploadTask {
  id: number;
  bytes: number;
  priority: number;
}

/** Результат планирования: отложенные задачи остаются у вызывающей очереди. */
export interface TerrainUploadPlan {
  selected: TerrainUploadTask[];
  deferred: TerrainUploadTask[];
  estimatedBytes: number;
}

/**
 * Выбирает задачи по приоритету, сохраняя исходный порядок при равенстве.
 * Если самая приоритетная задача превышает бюджет, она всё равно допускается:
 * атомарный патч нельзя дробить без отдельного протокола синхронизации.
 */
export function planTerrainUploads(tasks: readonly TerrainUploadTask[], budgetBytes: number): TerrainUploadPlan {
  if (!Number.isSafeInteger(budgetBytes) || budgetBytes < 0) throw new RangeError('Бюджет загрузки должен быть неотрицательным целым числом');
  const ids = new Set<number>();
  for (const task of tasks) {
    if (!Number.isSafeInteger(task.id) || ids.has(task.id) || !Number.isSafeInteger(task.bytes)
      || task.bytes < 0 || !Number.isFinite(task.priority)) throw new RangeError('Некорректная или повторная задача загрузки');
    ids.add(task.id);
  }
  const ordered = tasks.map((task, index) => ({ task, index })).sort((a, b) => b.task.priority - a.task.priority || a.index - b.index);
  const selected: TerrainUploadTask[] = [], deferred: TerrainUploadTask[] = [];
  let estimatedBytes = 0;
  for (const { task } of ordered) {
    if (task.bytes <= budgetBytes - estimatedBytes || selected.length === 0) {
      if (task.bytes > Number.MAX_SAFE_INTEGER - estimatedBytes) {
        throw new RangeError('Суммарная оценка загрузки превышает безопасный целочисленный диапазон');
      }
      selected.push(task);
      estimatedBytes += task.bytes;
    } else deferred.push(task);
  }
  return { selected, deferred, estimatedBytes };
}
