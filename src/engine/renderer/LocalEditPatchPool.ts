import * as THREE from 'three';
import type { Terrain } from '../terrain/Terrain.js';
import type { TerrainBounds } from '../terrain/types.js';
import { addGridAttributeUpdateRanges } from './GridUpdateRanges.js';
import { updateGridVertexNormals } from './GridVertexNormals.js';
import { updateGridHeightBounds } from './GridHeightBounds.js';
import { estimateUpdateRangeBytes } from './UpdateRangeBytes.js';

interface PatchSlot {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
  geometry: THREE.BufferGeometry;
  vertexCount: number;
  indexCount: number;
  intervalsX: number;
  intervalsZ: number;
  bounds: TerrainBounds;
  key: string;
}

/**
 * Повторно использует меши и BufferGeometry локальных правок.
 * Перевыделение геометрии происходит только при изменении топологии патча.
 */
export class LocalEditPatchPool {
  private readonly slots: PatchSlot[] = [];
  private readonly slotsByKey = new Map<string, PatchSlot>();
  private lastSyncUploadBytes = 0;

  /** Оценка байтов атрибутов, помеченных для загрузки в последнем sync(). */
  get lastSyncBytes(): number { return this.lastSyncUploadBytes; }

  constructor(
    private readonly group: THREE.Group,
    private readonly material: THREE.Material,
    private readonly terrain: Terrain
  ) {}

  sync(regions: readonly TerrainBounds[], dirtyRegions?: readonly TerrainBounds[]): void {
    this.syncRegions(regions, dirtyRegions, true);
  }

  /** Синхронизирует один стабильный патч, не скрывая остальные слоты пула. */
  syncPatch(bounds: TerrainBounds, dirtyRegions?: readonly TerrainBounds[]): void {
    this.syncRegions([bounds], dirtyRegions, false);
  }

  private syncRegions(
    regions: readonly TerrainBounds[],
    dirtyRegions: readonly TerrainBounds[] | undefined,
    hideInactive: boolean
  ): void {
    this.lastSyncUploadBytes = 0;
    const activeKeys = new Set<string>();
    for (let index = 0; index < regions.length; index++) {
      const bounds = regions[index];
      validateEditPatchBounds(bounds);
      const key = getEditPatchKey(bounds);
      if (activeKeys.has(key)) throw new Error('Повторяющиеся границы edit patch');
      activeKeys.add(key);
      const intervalsX = Math.max(1, Math.min(128,
        Math.ceil((bounds.maxX - bounds.minX) / this.terrain.config.editCellSize)));
      const intervalsZ = Math.max(1, Math.min(128,
        Math.ceil((bounds.maxZ - bounds.minZ) / this.terrain.config.editCellSize)));
      const vertexCount = (intervalsX + 1) * (intervalsZ + 1);
      const indexCount = intervalsX * intervalsZ * 6;
      let slot = this.slotsByKey.get(key);

      if (!slot) {
        const geometry = new THREE.BufferGeometry();
        const mesh = new THREE.Mesh(geometry, this.material);
        mesh.frustumCulled = false;
        mesh.renderOrder = 2;
        slot = { mesh, geometry, vertexCount: 0, indexCount: 0, intervalsX: 0, intervalsZ: 0, bounds: { ...bounds }, key };
        this.slots.push(slot);
        this.slotsByKey.set(key, slot);
        this.group.add(mesh);
      }

      const topologyChanged = slot.vertexCount !== vertexCount || slot.indexCount !== indexCount
        || slot.intervalsX !== intervalsX || slot.intervalsZ !== intervalsZ;
      if (topologyChanged) {
        slot.geometry.dispose();
        slot.geometry = new THREE.BufferGeometry();
        slot.mesh.geometry = slot.geometry;
        slot.vertexCount = vertexCount;
        slot.indexCount = indexCount;
        slot.intervalsX = intervalsX;
        slot.intervalsZ = intervalsZ;
        slot.bounds = { ...bounds };
        slot.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(vertexCount * 3), 3));
        const indices = new Uint32Array(indexCount);
        let cursor = 0;
        for (let z = 0; z < intervalsZ; z++) for (let x = 0; x < intervalsX; x++) {
          const a = z * (intervalsX + 1) + x;
          const b = a + 1, c = a + intervalsX + 1, d = c + 1;
          indices[cursor++] = a; indices[cursor++] = c; indices[cursor++] = b;
          indices[cursor++] = b; indices[cursor++] = c; indices[cursor++] = d;
        }
        slot.geometry.setIndex(new THREE.BufferAttribute(indices, 1));
      }

      const positions = slot.geometry.getAttribute('position') as THREE.BufferAttribute;
      const sameBounds = slot.bounds.minX === bounds.minX && slot.bounds.minZ === bounds.minZ
        && slot.bounds.maxX === bounds.maxX && slot.bounds.maxZ === bounds.maxZ;
      const canUpdatePartially = dirtyRegions !== undefined && !topologyChanged && sameBounds
        && bounds.maxX > bounds.minX && bounds.maxZ > bounds.minZ
        && slot.vertexCount === vertexCount && slot.intervalsX === intervalsX && slot.intervalsZ === intervalsZ;
      let minColumn = 0, maxColumn = intervalsX, minRow = 0, maxRow = intervalsZ;
      if (canUpdatePartially) {
        const touched = dirtyRegions!.filter(region =>
          region.maxX >= bounds.minX && region.minX <= bounds.maxX
          && region.maxZ >= bounds.minZ && region.minZ <= bounds.maxZ);
        if (touched.length === 0) {
          slot.mesh.visible = true;
          continue;
        }
        const width = bounds.maxX - bounds.minX;
        const depth = bounds.maxZ - bounds.minZ;
        minColumn = intervalsX;
        maxColumn = 0;
        minRow = intervalsZ;
        maxRow = 0;
        for (const region of touched) {
          minColumn = Math.min(minColumn, Math.floor((Math.max(bounds.minX, region.minX) - bounds.minX) / width * intervalsX));
          maxColumn = Math.max(maxColumn, Math.ceil((Math.min(bounds.maxX, region.maxX) - bounds.minX) / width * intervalsX));
          minRow = Math.min(minRow, Math.floor((Math.max(bounds.minZ, region.minZ) - bounds.minZ) / depth * intervalsZ));
          maxRow = Math.max(maxRow, Math.ceil((Math.min(bounds.maxZ, region.maxZ) - bounds.minZ) / depth * intervalsZ));
        }
        // Один соседний ряд/столбец нужен для корректных нормалей у границы правки.
        minColumn = Math.max(0, minColumn - 1);
        maxColumn = Math.min(intervalsX, maxColumn + 1);
        minRow = Math.max(0, minRow - 1);
        maxRow = Math.min(intervalsZ, maxRow + 1);
        positions.clearUpdateRanges();
        addGridAttributeUpdateRanges(positions, intervalsX + 1, intervalsZ + 1,
          minColumn, minRow, maxColumn, maxRow, 3);
      } else {
        positions.clearUpdateRanges();
        slot.bounds = { ...bounds };
      }
      const width = bounds.maxX - bounds.minX;
      const depth = bounds.maxZ - bounds.minZ;
      const previousBox = canUpdatePartially ? slot.geometry.boundingBox : null;
      let previousExtremaTouched = false;
      for (let z = minRow; z <= maxRow; z++) {
        const wz = bounds.minZ + depth * z / intervalsZ;
        for (let x = minColumn; x <= maxColumn; x++) {
          const wx = bounds.minX + width * x / intervalsX;
          const vertexIndex = z * (intervalsX + 1) + x;
          const previousY = positions.getY(vertexIndex);
          if (previousBox && (previousY <= previousBox.min.y || previousY >= previousBox.max.y)) {
            previousExtremaTouched = true;
          }
          positions.setXYZ(vertexIndex, wx, this.terrain.getHeight(wx, wz), wz);
        }
      }
      this.lastSyncUploadBytes += estimateAttributeUploadBytes(positions);
      positions.needsUpdate = true;
      if (canUpdatePartially) {
        const normals = slot.geometry.getAttribute('normal') as THREE.BufferAttribute;
        updateGridVertexNormals(positions.array, normals.array, intervalsX + 1, intervalsZ + 1,
          minColumn, minRow, maxColumn, maxRow);
        normals.clearUpdateRanges();
        addGridAttributeUpdateRanges(normals, intervalsX + 1, intervalsZ + 1,
          minColumn, minRow, maxColumn, maxRow, 3);
        this.lastSyncUploadBytes += estimateAttributeUploadBytes(normals);
        normals.needsUpdate = true;
      } else {
        const normals = slot.geometry.getAttribute('normal') as THREE.BufferAttribute | undefined;
        normals?.clearUpdateRanges();
        slot.geometry.computeVertexNormals();
        const computedNormals = slot.geometry.getAttribute('normal') as THREE.BufferAttribute;
        this.lastSyncUploadBytes += estimateAttributeUploadBytes(computedNormals);
      }
      if (canUpdatePartially && previousBox) {
        const vertical = updateGridHeightBounds(positions.array, intervalsX + 1, intervalsZ + 1,
          { minY: previousBox.min.y, maxY: previousBox.max.y },
          { minColumn, minRow, maxColumn, maxRow }, previousExtremaTouched);
        previousBox.min.y = vertical.minY;
        previousBox.max.y = vertical.maxY;
        slot.geometry.boundingSphere ??= new THREE.Sphere();
        previousBox.getCenter(slot.geometry.boundingSphere.center);
        slot.geometry.boundingSphere.radius = previousBox.getSize(new THREE.Vector3()).length() * 0.5;
      } else {
        slot.geometry.computeBoundingBox();
        slot.geometry.computeBoundingSphere();
      }
      slot.mesh.visible = true;
    }

    if (hideInactive) {
      for (const slot of this.slots) {
        if (!activeKeys.has(slot.key)) slot.mesh.visible = false;
      }
    }
  }

  get activeCount(): number {
    let count = 0;
    for (const slot of this.slots) if (slot.mesh.visible) count++;
    return count;
  }

  get allocatedCount(): number {
    return this.slots.length;
  }

  dispose(): void {
    for (const slot of this.slots) {
      this.group.remove(slot.mesh);
      slot.geometry.dispose();
    }
    this.slots.length = 0;
    this.slotsByKey.clear();
  }
}

/** Стабильный ключ патча не зависит от порядка dirty-областей. */
function getEditPatchKey(bounds: TerrainBounds): string {
  return `${bounds.minX}:${bounds.minZ}:${bounds.maxX}:${bounds.maxZ}`;
}

/** Оценивает именно диапазоны, помеченные для следующей загрузки Three.js. */
function estimateAttributeUploadBytes(attribute: THREE.BufferAttribute): number {
  const array = attribute.array;
  if (attribute.updateRanges.length === 0) return array.byteLength;
  return estimateUpdateRangeBytes(
    attribute.updateRanges,
    array.BYTES_PER_ELEMENT,
    array.length
  );
}


/** Проверяет границы до вычисления размеров и выделения GPU-геометрии. */
function validateEditPatchBounds(bounds: TerrainBounds): void {
  const values = [bounds.minX, bounds.minZ, bounds.maxX, bounds.maxZ];
  if (!values.every(Number.isFinite) || bounds.maxX <= bounds.minX || bounds.maxZ <= bounds.minZ) {
    throw new RangeError('Границы edit patch должны быть конечными и иметь положительную площадь');
  }
}
