import type { TerrainBounds } from '../terrain/types.js';
import { planTerrainUploads } from './TerrainUploadBudget.js';

export interface TerrainPatchUpload {
  id: string;
  bounds: TerrainBounds;
  version: number;
  bytes: number;
  priority: number;
}

interface PendingUpload extends TerrainPatchUpload {
  order: number;
}

/**
 * Хранит последние ожидающие изменения каждого GPU-патча.
 * Повторное событие объединяет dirty bounds и не создаёт вторую задачу.
 * Выбранные задачи удаляются только при выдаче; отложенные остаются в очереди.
 */
export class TerrainPatchUploadQueue {
  private readonly pending = new Map<string, PendingUpload>();
  private nextOrder = 0;

  get size(): number { return this.pending.size; }

  enqueue(upload: TerrainPatchUpload): void {
    validateUpload(upload);
    const previous = this.pending.get(upload.id);
    if (!previous) {
      this.pending.set(upload.id, { ...upload, bounds: { ...upload.bounds }, order: this.nextOrder++ });
      return;
    }
    previous.bounds = unionBounds(previous.bounds, upload.bounds);
    previous.version = Math.max(previous.version, upload.version);
    // bytes описывает полную следующую синхронизацию патча, а не сумму событий.
    previous.bytes = upload.bytes;
    previous.priority = Math.max(previous.priority, upload.priority);
  }

  drain(budgetBytes: number): TerrainPatchUpload[] {
    const entries = [...this.pending.values()];
    const tasks = entries.map((entry, id) => ({ id, bytes: entry.bytes, priority: entry.priority }));
    const plan = planTerrainUploads(tasks, budgetBytes);
    const selected = plan.selected
      .map(task => entries[task.id])
      .sort((a, b) => a.order - b.order);
    for (const entry of selected) this.pending.delete(entry.id);
    return selected.map(({ order: _order, ...upload }) => upload);
  }

  clear(): void { this.pending.clear(); }
}

function validateUpload(upload: TerrainPatchUpload): void {
  const b = upload.bounds;
  if (!upload.id || !Number.isSafeInteger(upload.version) || upload.version < 0
    || !Number.isSafeInteger(upload.bytes) || upload.bytes < 0
    || !Number.isFinite(upload.priority)
    || ![b.minX, b.minZ, b.maxX, b.maxZ].every(Number.isFinite)
    || b.maxX <= b.minX || b.maxZ <= b.minZ) {
    throw new RangeError('Некорректная задача загрузки edit patch');
  }
}

function unionBounds(a: TerrainBounds, b: TerrainBounds): TerrainBounds {
  return {
    minX: Math.min(a.minX, b.minX), minZ: Math.min(a.minZ, b.minZ),
    maxX: Math.max(a.maxX, b.maxX), maxZ: Math.max(a.maxZ, b.maxZ)
  };
}
