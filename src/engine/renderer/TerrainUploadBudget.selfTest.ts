import { planTerrainUploads } from './TerrainUploadBudget.js';

export function runTerrainUploadBudgetSelfTests(): { passed: string[] } {
  const passed: string[] = [];
  const assert: (condition: boolean, message: string) => void = (condition, message) => { if (!condition) throw new Error(message); passed.push(message); };
  const tasks = [{ id: 1, bytes: 40, priority: 1 }, { id: 2, bytes: 30, priority: 3 }, { id: 3, bytes: 20, priority: 2 }];
  const plan = planTerrainUploads(tasks, 50);
  assert(plan.selected.map(task => task.id).join(',') === '2,3' && plan.deferred.map(task => task.id).join(',') === '1',
    'в бюджет помещаются наиболее приоритетные патчи, остаток сохраняется');
  assert(plan.estimatedBytes === 50, 'оценка плана равна сумме выбранных задач');
  const oversized = planTerrainUploads([{ id: 4, bytes: 120, priority: 0 }], 50);
  assert(oversized.selected.length === 1 && oversized.estimatedBytes === 120, 'атомарная задача крупнее бюджета не блокируется навсегда');
  const oversizedWithDeferred = planTerrainUploads([
    { id: 7, bytes: Number.MAX_SAFE_INTEGER, priority: 2 },
    { id: 8, bytes: 1, priority: 1 }
  ], Number.MAX_SAFE_INTEGER);
  assert(oversizedWithDeferred.selected.length === 1 && oversizedWithDeferred.deferred[0].id === 8
    && oversizedWithDeferred.estimatedBytes === Number.MAX_SAFE_INTEGER,
    'после допуска неделимой задачи остальные операции откладываются без переполнения оценки');
  const empty = planTerrainUploads(tasks, 0);
  assert(empty.selected.length === 1 && empty.deferred.length === 2, 'нулевой бюджет оставляет одну неделимую задачу для гарантии прогресса');
  const stable = planTerrainUploads([{ id: 5, bytes: 10, priority: 1 }, { id: 6, bytes: 10, priority: 1 }], 10);
  assert(stable.selected[0].id === 5 && stable.deferred[0].id === 6, 'при одинаковом приоритете сохраняется порядок поступления');
  let rejected = 0;
  for (const run of [
    () => planTerrainUploads(tasks, -1),
    () => planTerrainUploads([{ id: 1, bytes: 1, priority: 0 }, { id: 1, bytes: 2, priority: 1 }], 4),
    () => planTerrainUploads([{ id: 1, bytes: -1, priority: 0 }], 4),
    () => planTerrainUploads([{ id: 1, bytes: Number.MAX_SAFE_INTEGER + 1, priority: 1 }], Number.MAX_SAFE_INTEGER)
  ]) { try { run(); } catch { rejected++; } }
  assert(rejected === 4, 'отклоняются отрицательный бюджет, дубли ID, отрицательный и небезопасный размер');
  return { passed };
}