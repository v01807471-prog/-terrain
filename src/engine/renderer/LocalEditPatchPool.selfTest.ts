import * as THREE from 'three';
import { Terrain } from '../terrain/Terrain.js';
import { LocalEditPatchPool } from './LocalEditPatchPool.js';

export function runLocalEditPatchPoolSelfTests(): { passed: string[] } {
  const passed: string[] = [];
  const assert = (condition: boolean, message: string): void => {
    if (!condition) throw new Error(message);
    passed.push(message);
  };
  let heightOffset = 2;
  const terrain = new Terrain((x, z) => heightOffset + x * 0.1 + z * 0.2);
  const group = new THREE.Group();
  const material = new THREE.MeshBasicMaterial();
  const pool = new LocalEditPatchPool(group, material, terrain);
  const bounds = { minX: 0, minZ: 0, maxX: 4, maxZ: 4 };

  pool.sync([bounds]);
  const mesh = group.children[0] as THREE.Mesh;
  const geometry = mesh.geometry;
  const position = geometry.getAttribute('position') as THREE.BufferAttribute;
  const initialY = position.getY(0);
  assert(pool.activeCount === 1 && pool.allocatedCount === 1, 'создаётся один активный патч');
  assert(initialY === 2, 'в геометрию записывается высота Terrain');

  heightOffset = 7;
  pool.sync([bounds]);
  assert(group.children[0] === mesh && mesh.geometry === geometry,
    'повторное обновление сохраняет Mesh и BufferGeometry');
  assert(position.getY(0) === 7 && position.version > 0,
    'повторное обновление записывает только новые значения в существующий атрибут');

  pool.sync([]);
  assert(pool.activeCount === 0 && pool.allocatedCount === 1 && !mesh.visible,
    'неиспользуемый патч скрывается, но остаётся в пуле');

  pool.sync([bounds]);
  assert(pool.activeCount === 1 && group.children[0] === mesh,
    'скрытый патч повторно активируется без создания нового Mesh');

  pool.dispose();
  assert(group.children.length === 0 && pool.allocatedCount === 0,
    'dispose удаляет меши и освобождает пул');
  material.dispose();
  return { passed };
}
