import * as THREE from 'three';
import { Terrain } from '../terrain/Terrain.js';
import { LocalEditPatchPool } from './LocalEditPatchPool.js';
import { updateGridVertexNormals } from './GridVertexNormals.js';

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

  let invalidBoundsRejected = false;
  try { pool.sync([{ minX: 0, minZ: 0, maxX: Number.NaN, maxZ: 4 }]); }
  catch (error) { invalidBoundsRejected = error instanceof RangeError; }
  assert(invalidBoundsRejected && pool.allocatedCount === 0,
    'неконечные границы отклоняются до выделения геометрии');
  invalidBoundsRejected = false;
  try { pool.sync([{ minX: 2, minZ: 0, maxX: 2, maxZ: 4 }]); }
  catch (error) { invalidBoundsRejected = error instanceof RangeError; }
  assert(invalidBoundsRejected && pool.allocatedCount === 0,
    'нулевая ширина патча отклоняется до выделения геометрии');

  pool.sync([bounds]);
  const mesh = group.children[0] as THREE.Mesh;
  const geometry = mesh.geometry;
  const position = geometry.getAttribute('position') as THREE.BufferAttribute;
  const initialY = position.getY(0);
  assert(pool.activeCount === 1 && pool.allocatedCount === 1, 'создаётся один активный патч');
  assert(initialY === 2, 'в геометрию записывается высота Terrain');
  const initialPosition = geometry.getAttribute('position') as THREE.BufferAttribute;
  const initialNormal = geometry.getAttribute('normal') as THREE.BufferAttribute;
  assert(pool.lastSyncBytes === initialPosition.array.byteLength + initialNormal.array.byteLength,
    'полная инициализация учитывает байты position и normal');

  heightOffset = 7;
  const untouchedHeight = position.getY(geometry.getAttribute('position').count - 1);
  pool.sync([bounds], [{ minX: 0, minZ: 0, maxX: 1, maxZ: 1 }]);
  assert(group.children[0] === mesh && mesh.geometry === geometry,
    'частичное обновление сохраняет Mesh и BufferGeometry');
  assert(position.getY(0) === 7 && position.version > 0,
    'частичное обновление записывает новые высоты в существующий атрибут');
  assert(position.getY(position.count - 1) === untouchedHeight,
    'вершины вне dirty-области не пересчитываются на CPU');
  const uploadedComponents = position.updateRanges.reduce((sum, range) => sum + range.count, 0);
  assert(uploadedComponents > 0 && uploadedComponents < position.array.length,
    'GPU получает построчные диапазоны позиций вместо полного атрибута');
  const normal = geometry.getAttribute('normal') as THREE.BufferAttribute;
  assert(normal.version > 0 && normal.updateRanges.length > 0
    && normal.updateRanges.reduce((sum, range) => sum + range.count, 0) < normal.array.length,
    'нормали пересчитываются и загружаются только в локальной области с соседними ячейками');

  const partialBox = geometry.boundingBox;
  if (!partialBox) throw new Error('Для edit patch отсутствует boundingBox');
  let expectedMinY = Infinity, expectedMaxY = -Infinity;
  for (let i = 1; i < position.array.length; i += 3) {
    expectedMinY = Math.min(expectedMinY, position.array[i]);
    expectedMaxY = Math.max(expectedMaxY, position.array[i]);
  }
  assert(Math.abs(partialBox.min.y - expectedMinY) < 1e-6
    && Math.abs(partialBox.max.y - expectedMaxY) < 1e-6,
    'частичное обновление сохраняет точные вертикальные границы после изменения прежнего экстремума');
  const partialSphere = geometry.boundingSphere;
  assert(!!partialSphere && Array.from({ length: position.count }, (_, i) =>
    partialSphere.distanceToPoint(new THREE.Vector3(position.getX(i), position.getY(i), position.getZ(i))) <= partialSphere.radius + 1e-5
  ).every(Boolean),
    'сфера ограничивающего объёма содержит все вершины после частичного обновления');

  const testPositions = new Float32Array([
    0, 0, 0, 1, 0, 0, 2, 0, 0,
    0, 0, 1, 1, 1, 1, 2, 0, 1,
    0, 0, 2, 1, 0, 2, 2, 0, 2
  ]);
  const testNormals = new Float32Array(27);
  const updatedNormals = updateGridVertexNormals(testPositions, testNormals, 3, 3, 1, 1, 1, 1);
  assert(updatedNormals === 1 && testNormals[13] > 0,
    'локальная нормаль учитывает все соседние треугольники и направлена вверх');
  assert(updateGridVertexNormals(testPositions, testNormals, 3, 3, 2, 2, 0, 0) === 0,
    'обратный диапазон не изменяет нормали');


  const referenceGeometry = new THREE.BufferGeometry();
  referenceGeometry.setAttribute('position', new THREE.BufferAttribute(testPositions.slice(), 3));
  const referenceIndices: number[] = [];
  for (let z = 0; z < 2; z++) for (let x = 0; x < 2; x++) {
    const a = z * 3 + x, b = a + 1, c = a + 3, d = c + 1;
    referenceIndices.push(a, c, b, b, c, d);
  }
  referenceGeometry.setIndex(referenceIndices);
  referenceGeometry.computeVertexNormals();
  const referenceNormals = referenceGeometry.getAttribute('normal') as THREE.BufferAttribute;
  const fullNormals = new Float32Array(27);
  assert(updateGridVertexNormals(testPositions, fullNormals, 3, 3, 0, 0, 2, 2) === 9
    && fullNormals.every((value, index) => Math.abs(value - referenceNormals.array[index]) < 1e-6),
    'полный результат локального алгоритма совпадает с нормалями BufferGeometry для той же триангуляции');
  referenceGeometry.dispose();

  pool.sync([]);
  assert(pool.activeCount === 0 && pool.allocatedCount === 1 && !mesh.visible,
    'неиспользуемый патч скрывается, но остаётся в пуле');

  pool.sync([bounds]);
  assert(pool.activeCount === 1 && group.children[0] === mesh,
    'скрытый патч повторно активируется без создания нового Mesh');

  const secondBounds = { minX: 10, minZ: 0, maxX: 14, maxZ: 4 };
  pool.sync([bounds, secondBounds]);
  const firstPatchMesh = group.children[0] as THREE.Mesh;
  const secondPatchMesh = group.children[1] as THREE.Mesh;
  pool.sync([secondBounds, bounds]);
  assert(group.children[0] === firstPatchMesh && group.children[1] === secondPatchMesh
    && (firstPatchMesh.geometry.getAttribute('position') as THREE.BufferAttribute).getX(0) === 0
    && (secondPatchMesh.geometry.getAttribute('position') as THREE.BufferAttribute).getX(0) === 10,
    'перестановка регионов сохраняет идентичность и геометрию каждого edit patch');

  heightOffset = 11;
  pool.syncPatch(bounds, [{ minX: 0, minZ: 0, maxX: 1, maxZ: 1 }]);
  assert(firstPatchMesh.visible && secondPatchMesh.visible
    && firstPatchMesh.geometry === mesh.geometry
    && (firstPatchMesh.geometry.getAttribute('position') as THREE.BufferAttribute).getY(0) === 11,
    'адресная синхронизация обновляет выбранный патч и сохраняет остальные активные слоты');

  pool.dispose();
  assert(group.children.length === 0 && pool.allocatedCount === 0,
    'dispose удаляет меши и освобождает пул');
  material.dispose();
  return { passed };
}
