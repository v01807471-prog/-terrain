/**
 * Локальный пересчёт нормалей регулярной треугольной сетки.
 * Диапазон вершин задаётся включительно; соседние ячейки учитываются полностью.
 */
export function updateGridVertexNormals(
  positions: ArrayLike<number>,
  normals: { [index: number]: number; length: number },
  columns: number,
  rows: number,
  minColumn: number,
  minRow: number,
  maxColumn: number,
  maxRow: number
): number {
  if (!Number.isInteger(columns) || !Number.isInteger(rows) || columns < 2 || rows < 2) return 0;
  if (positions.length !== columns * rows * 3 || normals.length !== positions.length) return 0;

  const x0 = Math.max(0, Math.min(columns - 1, Math.floor(minColumn)));
  const x1 = Math.max(0, Math.min(columns - 1, Math.floor(maxColumn)));
  const z0 = Math.max(0, Math.min(rows - 1, Math.floor(minRow)));
  const z1 = Math.max(0, Math.min(rows - 1, Math.floor(maxRow)));
  if (x1 < x0 || z1 < z0) return 0;

  const px = (vertex: number) => positions[vertex * 3];
  const py = (vertex: number) => positions[vertex * 3 + 1];
  const pz = (vertex: number) => positions[vertex * 3 + 2];
  const addTriangle = (
    a: number, b: number, c: number, vertex: number,
    sum: { x: number; y: number; z: number }
  ): void => {
    if (vertex !== a && vertex !== b && vertex !== c) return;
    const abx = px(b) - px(a), aby = py(b) - py(a), abz = pz(b) - pz(a);
    const acx = px(c) - px(a), acy = py(c) - py(a), acz = pz(c) - pz(a);
    sum.x += aby * acz - abz * acy;
    sum.y += abz * acx - abx * acz;
    sum.z += abx * acy - aby * acx;
  };

  let updated = 0;
  for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
    const vertex = z * columns + x;
    const sum = { x: 0, y: 0, z: 0 };
    for (let cellZ = Math.max(0, z - 1); cellZ <= Math.min(rows - 2, z); cellZ++) {
      for (let cellX = Math.max(0, x - 1); cellX <= Math.min(columns - 2, x); cellX++) {
        const a = cellZ * columns + cellX;
        const b = a + 1, c = a + columns, d = c + 1;
        addTriangle(a, c, b, vertex, sum);
        addTriangle(b, c, d, vertex, sum);
      }
    }
    const length = Math.hypot(sum.x, sum.y, sum.z) || 1;
    normals[vertex * 3] = sum.x / length;
    normals[vertex * 3 + 1] = sum.y / length;
    normals[vertex * 3 + 2] = sum.z / length;
    updated++;
  }
  return updated;
}
