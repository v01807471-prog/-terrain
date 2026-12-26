import { runTerrainSelfTests } from '../.test-dist/engine/terrain/selfTest.js';
import { runTerrainPhysicsSelfTests } from '../.test-dist/engine/physics/selfTest.js';
import { runStrokeHistorySelfTests } from '../.test-dist/engine/legacy/StrokeHistory.selfTest.js';
import { runStrokeJournalSelfTests } from '../.test-dist/engine/legacy/StrokeJournal.selfTest.js';
import { runBrushMathSelfTests } from '../.test-dist/engine/legacy/brushMath.selfTest.js';
import { runEditorTelemetrySelfTests } from '../.test-dist/ui/EditorTelemetry.js';
import { runClipmapLayoutSelfTests } from '../.test-dist/engine/renderer/ClipmapLayout.selfTest.js';
import { runCameraControllerSelfTests } from '../.test-dist/engine/renderer/CameraController.selfTest.js';
import { runCameraInputAdapterSelfTests } from '../.test-dist/engine/renderer/CameraInputAdapter.selfTest.js';
import { runTerrainApplicationSelfTests } from '../.test-dist/engine/renderer/TerrainApplication.selfTest.js';
import { runTerrainSceneSelfTests } from '../.test-dist/engine/renderer/TerrainScene.selfTest.js';
import { runLegacyWaterRendererSelfTests } from '../.test-dist/engine/renderer/LegacyWaterRenderer.selfTest.js';
import { runLocalEditPatchPoolSelfTests } from '../.test-dist/engine/renderer/LocalEditPatchPool.selfTest.js';
import { runGridUpdateRangeSelfTests } from '../.test-dist/engine/renderer/GridUpdateRanges.selfTest.js';
import { runGridHeightBoundsSelfTests } from '../.test-dist/engine/renderer/GridHeightBounds.selfTest.js';
import { runUpdateRangeBytesSelfTests } from '../.test-dist/engine/renderer/UpdateRangeBytes.selfTest.js';
import { runTerrainUploadBudgetSelfTests } from '../.test-dist/engine/renderer/TerrainUploadBudget.selfTest.js';
import { runTerrainPatchUploadQueueSelfTests } from '../.test-dist/engine/renderer/TerrainPatchUploadQueue.selfTest.js';

const suites = [
  ['Terrain и TerrainEditStore', runTerrainSelfTests()],
  ['История мазков', runStrokeHistorySelfTests()],
  ['Журнал мазков', runStrokeJournalSelfTests()],
  ['Математика кистей', runBrushMathSelfTests()],
  ['Телеметрия редактора', runEditorTelemetrySelfTests()],
  ['Размещение основного Clipmap', runClipmapLayoutSelfTests()],
  ['Контроллер камеры', runCameraControllerSelfTests()],
  ['Адаптер ввода камеры', runCameraInputAdapterSelfTests()],
  ['Жизненный цикл TerrainApplication', runTerrainApplicationSelfTests()],
  ['Создание сцены и GPU-ресурсы', runTerrainSceneSelfTests()],
  ['Legacy-вода основной страницы', runLegacyWaterRendererSelfTests()],
  ['Переиспользование локальных edit patches', runLocalEditPatchPoolSelfTests()],
  ['Диапазоны обновления атрибутов сетки', runGridUpdateRangeSelfTests()],
  ['Обновление вертикальных границ сетки', runGridHeightBoundsSelfTests()],
  ['Оценка объёма GPU-диапазонов', runUpdateRangeBytesSelfTests()],
  ['Планирование бюджета загрузки Terrain', runTerrainUploadBudgetSelfTests()],
  ['Очередь GPU-патчей Terrain', runTerrainPatchUploadQueueSelfTests()],
  ['Физический прототип', runTerrainPhysicsSelfTests()]
];
let total = 0;

for (const [name, result] of suites) {
  total += result.passed.length;
  console.log(`✓ ${name}: ${result.passed.length} проверок`);
  for (const message of result.passed) console.log(`  • ${message}`);
}

console.log(`Успешно выполнено проверок: ${total}`);
