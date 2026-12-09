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

  const px = (i: number) => positions[i * 3];
  const py = (i: number) => positions[i * 3 + 1];
  const pz = (i: number) => positions[i * 3 + 2];
  const cross = (a: number, b: number, c: number): [number, number, number] => {
    const abx = px(b) - px(a), aby = py(b) - py(a), abz = pz(b) - pz(a);
    const acx = px(c) - px(a), acy = py(c) - py(a), acz = pz(c) - pz(a);
    return [aby * acz - abz * acy, abz * acx - abx * acz, abx * acy - aby * acx];
  };
  const write = (vertex: number, nx: number, ny: number, nz: number): void => {
    const length = Math.hypot(nx, ny, nz) || 1;
    normals[vertex * 3] = nx / length;
    normals[vertex * 3 + 1] = ny / length;
    normals[vertex * 3 + 2] = nz / length;
  };

  let updated = 0;
  for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
    const vertex = z * columns + x;
    let nx = 0, ny = 0, nz = 0;
    for (let cellZ = Math.max(0, z - 1); cellZ <= Math.min(rows - 2, z); cellZ++) {
      for (let cellX = Math.max(0, x - 1); cellX <= Math.min(columns - 2, x); cellX++) {
        const a = cellZ * columns + cellX;
        const b = a + 1, c = a + columns, d = c + 1;
        const triangles = [[a, c, b], [b, c, d]];
        for (const triangle of triangles) {
          if (!triangle.includes(vertex)) continue;
          const normal = cross(triangle[0], triangle[1], triangle[2]);
          nx += normal[0]; ny += normal[1]; nz += normal[2];
        }
      }
    }
    write(vertex, nx, ny, nz);
    updated++;
  }
  return updated;
}
