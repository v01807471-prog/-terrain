import * as THREE from 'three';
import type { Terrain } from '../terrain/Terrain.js';
import type { TerrainBounds } from '../terrain/types.js';

interface PatchSlot {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
  geometry: THREE.BufferGeometry;
  vertexCount: number;
  indexCount: number;
  intervalsX: number;
  intervalsZ: number;
}

/**
 * Повторно использует меши и BufferGeometry локальных правок.
 * Перевыделение геометрии происходит только при изменении топологии патча.
 */
export class LocalEditPatchPool {
  private readonly slots: PatchSlot[] = [];

  constructor(
    private readonly group: THREE.Group,
    private readonly material: THREE.Material,
    private readonly terrain: Terrain
  ) {}

  sync(regions: readonly TerrainBounds[]): void {
    for (let index = 0; index < regions.length; index++) {
      const bounds = regions[index];
      const intervalsX = Math.max(1, Math.min(128,
        Math.ceil((bounds.maxX - bounds.minX) / this.terrain.config.editCellSize)));
      const intervalsZ = Math.max(1, Math.min(128,
        Math.ceil((bounds.maxZ - bounds.minZ) / this.terrain.config.editCellSize)));
      const vertexCount = (intervalsX + 1) * (intervalsZ + 1);
      const indexCount = intervalsX * intervalsZ * 6;
      let slot = this.slots[index];

      if (!slot) {
        const geometry = new THREE.BufferGeometry();
        const mesh = new THREE.Mesh(geometry, this.material);
        mesh.frustumCulled = false;
        mesh.renderOrder = 2;
        slot = { mesh, geometry, vertexCount: 0, indexCount: 0, intervalsX: 0, intervalsZ: 0 };
        this.slots.push(slot);
        this.group.add(mesh);
      }

      if (slot.vertexCount !== vertexCount || slot.indexCount !== indexCount
        || slot.intervalsX !== intervalsX || slot.intervalsZ !== intervalsZ) {
        slot.geometry.dispose();
        slot.geometry = new THREE.BufferGeometry();
        slot.mesh.geometry = slot.geometry;
        slot.vertexCount = vertexCount;
        slot.indexCount = indexCount;
        slot.intervalsX = intervalsX;
        slot.intervalsZ = intervalsZ;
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
      const width = bounds.maxX - bounds.minX;
      const depth = bounds.maxZ - bounds.minZ;
      for (let z = 0; z <= intervalsZ; z++) {
        const wz = bounds.minZ + depth * z / intervalsZ;
        for (let x = 0; x <= intervalsX; x++) {
          const wx = bounds.minX + width * x / intervalsX;
          positions.setXYZ(z * (intervalsX + 1) + x, wx, this.terrain.getHeight(wx, wz), wz);
        }
      }
      positions.needsUpdate = true;
      slot.geometry.computeVertexNormals();
      slot.geometry.computeBoundingBox();
      slot.geometry.computeBoundingSphere();
      slot.mesh.visible = true;
    }

    for (let index = regions.length; index < this.slots.length; index++) {
      this.slots[index].mesh.visible = false;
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
  }
}
