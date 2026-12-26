import { TerrainPatchUploadQueue } from './TerrainPatchUploadQueue.js';

export function runTerrainPatchUploadQueueSelfTests(): { passed: string[] } {
  const passed: string[] = [];
  const assert = (condition: boolean, message: string): void => {
    if (!condition) throw new Error(message);
    passed.push(message);
  };
  const queue = new TerrainPatchUploadQueue();
  const a = { minX: 0, minZ: 0, maxX: 2, maxZ: 2 };
  queue.enqueue({ id: 'a', bounds: a, version: 1, bytes: 80, priority: 1 });
  queue.enqueue({ id: 'b', bounds: { minX: 10, minZ: 0, maxX: 12, maxZ: 2 }, version: 1, bytes: 40, priority: 3 });
  queue.enqueue({ id: 'a', bounds: { minX: 2, minZ: 1, maxX: 4, maxZ: 3 }, version: 3, bytes: 96, priority: 2 });
  assert(queue.size === 2, 'повторные события одного патча объединяются в одну задачу');
  const selected = queue.drain(50);
  assert(selected.length === 1 && selected[0].id === 'b' && queue.size === 1,
    'бюджет выбирает приоритетный патч, а отложенный сохраняется');
  const deferred = queue.drain(0);
  assert(deferred.length === 1 && deferred[0].id === 'a' && queue.size === 0,
    'задача сверх бюджета остаётся доступной следующему кадру');
  assert(deferred[0].version === 3 && deferred[0].bytes === 96
    && deferred[0].bounds.minX === 0 && deferred[0].bounds.maxX === 4
    && deferred[0].bounds.minZ === 0 && deferred[0].bounds.maxZ === 3,
    'объединённая задача сохраняет последнюю версию, оценку байтов и union dirty bounds');
  queue.enqueue({ id: 'a', bounds: a, version: 4, bytes: 80, priority: 1 });
  queue.clear();
  assert(queue.size === 0, 'очистка удаляет все ожидающие задачи');

  let invalidRejected = false;
  try {
    queue.enqueue({ id: 'bad', bounds: { minX: 0, minZ: 0, maxX: 0, maxZ: 1 }, version: 1, bytes: 1, priority: 0 });
  } catch (error) { invalidRejected = error instanceof RangeError; }
  assert(invalidRejected && queue.size === 0, 'некорректные границы отклоняются до постановки в очередь');
  return { passed };
}
