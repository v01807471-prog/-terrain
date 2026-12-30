import type { TerrainBounds } from '../terrain/types.js';
import { planTerrainUploads } from './TerrainUploadBudget.js';

export interface TerrainPatchUpload {
  id: string;
  bounds: TerrainBounds;
  version: number;
  bytes: number;
  priority: number;
}

export interface ReservedTerrainPatchUpload {
  token: number;
  upload: TerrainPatchUpload;
}

interface PendingUpload extends TerrainPatchUpload {
  order: number;
}

/**
 * Хранит ожидающие и зарезервированные обновления GPU-патчей.
 * Выдача задачи не считается успешной загрузкой: вызывающий код обязан
 * подтвердить её через acknowledge() либо вернуть через retry().
 */
export class TerrainPatchUploadQueue {
  private readonly pending = new Map<string, PendingUpload>();
  private readonly reserved = new Map<number, PendingUpload>();
  private nextOrder = 0;
  private nextToken = 1;

  get size(): number { return this.pending.size + this.reserved.size; }
  get pendingSize(): number { return this.pending.size; }
  get reservedSize(): number { return this.reserved.size; }

  enqueue(upload: TerrainPatchUpload): void {
    validateUpload(upload);
    const previous = this.pending.get(upload.id);
    if (!previous) {
      this.pending.set(upload.id, { ...upload, bounds: { ...upload.bounds }, order: this.nextOrder++ });
      return;
    }
    mergeUpload(previous, upload);
  }

  /** Резервирует выбранные задачи до явного acknowledge() или retry(). */
  reserve(budgetBytes: number): ReservedTerrainPatchUpload[] {
    // Не допускаем параллельные загрузки одного патча: иначе более старая
    // попытка может завершиться после новой и перезаписать актуальную геометрию.
    const reservedIds = new Set([...this.reserved.values()].map(entry => entry.id));
    const entries = [...this.pending.values()].filter(entry => !reservedIds.has(entry.id));
    const tasks = entries.map((entry, id) => ({ id, bytes: entry.bytes, priority: entry.priority }));
    const plan = planTerrainUploads(tasks, budgetBytes);
    const selected = plan.selected
      .map(task => entries[task.id])
      .sort((a, b) => a.order - b.order);
    return selected.map(entry => {
      if (!Number.isSafeInteger(this.nextToken)) throw new RangeError('Исчерпан диапазон идентификаторов резервирования');
      const token = this.nextToken++;
      this.pending.delete(entry.id);
      this.reserved.set(token, entry);
      const { order: _order, ...upload } = entry;
      return { token, upload: { ...upload, bounds: { ...upload.bounds } } };
    });
  }

  /** Подтверждает только конкретную зарезервированную попытку. */
  acknowledge(token: number): boolean {
    return this.reserved.delete(token);
  }

  /**
   * Возвращает неудачную попытку. Если за время загрузки пришло новое событие,
   * объединяет его с исходными dirty bounds и оставляет более новую версию/оценку.
   */
  retry(token: number): boolean {
    const reserved = this.reserved.get(token);
    if (!reserved) return false;
    this.reserved.delete(token);
    const pending = this.pending.get(reserved.id);
    if (pending) {
      const latest = { ...pending };
      pending.bounds = unionBounds(reserved.bounds, latest.bounds);
      pending.version = Math.max(reserved.version, latest.version);
      pending.bytes = latest.bytes;
      pending.priority = Math.max(reserved.priority, latest.priority);
    } else {
      this.pending.set(reserved.id, { ...reserved, bounds: { ...reserved.bounds }, order: this.nextOrder++ });
    }
    return true;
  }

  /** Совместимый одношаговый API для потребителей без подтверждения загрузки. */
  drain(budgetBytes: number): TerrainPatchUpload[] {
    const entries = [...this.pending.values()];
    const tasks = entries.map((entry, id) => ({ id, bytes: entry.bytes, priority: entry.priority }));
    const plan = planTerrainUploads(tasks, budgetBytes);
    const selected = plan.selected
      .map(task => entries[task.id])
      .sort((a, b) => a.order - b.order);
    for (const entry of selected) this.pending.delete(entry.id);
    return selected.map(({ order: _order, ...upload }) => ({ ...upload, bounds: { ...upload.bounds } }));
  }

  clear(): void {
    this.pending.clear();
    this.reserved.clear();
  }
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

function mergeUpload(target: PendingUpload, incoming: TerrainPatchUpload): void {
  target.bounds = unionBounds(target.bounds, incoming.bounds);
  target.version = Math.max(target.version, incoming.version);
  // bytes описывает полную следующую синхронизацию патча, а не сумму событий.
  target.bytes = incoming.bytes;
  target.priority = Math.max(target.priority, incoming.priority);
}

function unionBounds(a: TerrainBounds, b: TerrainBounds): TerrainBounds {
  return {
    minX: Math.min(a.minX, b.minX), minZ: Math.min(a.minZ, b.minZ),
    maxX: Math.max(a.maxX, b.maxX), maxZ: Math.max(a.maxZ, b.maxZ)
  };
}
