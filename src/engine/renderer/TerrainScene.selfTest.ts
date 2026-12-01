import {
  createTerrainScene,
  type TerrainSceneViewport
} from './TerrainScene.js';

interface DisposableCounter {
  disposeCount: number;
  dispose(): void;
}

class FakeScene {
  background: unknown;
  readonly children: unknown[] = [];
  clearCount = 0;

  add(object: unknown): void {
    this.children.push(object);
  }

  traverse(callback: (object: object) => void): void {
    for (const child of this.children) callback(child as object);
  }

  clear(): void {
    this.clearCount++;
    this.children.length = 0;
  }
}

class FakeCamera {
  aspect: number;
  projectionUpdates = 0;
  constructor(
    readonly fov: number,
    aspect: number,
    readonly near: number,
    readonly far: number
  ) {
    this.aspect = aspect;
  }
  updateProjectionMatrix(): void {
    this.projectionUpdates++;
  }
}

class FakeColor {
  constructor(readonly value: number) {}
}

class FakeHemisphereLight {
  constructor(readonly sky: number, readonly ground: number, readonly intensity: number) {}
}

class FakeDirectionalLight {
  readonly position = {
    value: [0, 0, 0],
    set: (x: number, y: number, z: number): void => {
      this.position.value = [x, y, z];
    }
  };
  constructor(readonly color: number, readonly intensity: number) {}
}

class FakeRenderer {
  readonly domElement = { remove: (): void => { this.removeCount++; } } as unknown as HTMLCanvasElement;
  readonly capabilities = { getMaxAnisotropy: (): number => 16 };
  readonly pixelRatios: number[] = [];
  readonly sizes: Array<[number, number]> = [];
  outputColorSpace: unknown;
  toneMapping: unknown;
  toneMappingExposure = 0;
  disposeCount = 0;
  removeCount = 0;
  constructor(readonly options: WebGLContextAttributes) {}
  setPixelRatio(value: number): void { this.pixelRatios.push(value); }
  setSize(width: number, height: number): void { this.sizes.push([width, height]); }
  dispose(): void { this.disposeCount++; }
}

export function runTerrainSceneSelfTests(): { passed: string[] } {
  const passed: string[] = [];
  const assert = (condition: boolean, message: string): void => {
    if (!condition) throw new Error('TerrainScene self-test: ' + message);
    passed.push(message);
  };

  const fakeThree = {
    Scene: class extends FakeScene {},
    Color: FakeColor,
    PerspectiveCamera: FakeCamera,
    WebGLRenderer: FakeRenderer,
    HemisphereLight: FakeHemisphereLight,
    DirectionalLight: FakeDirectionalLight,
    SRGBColorSpace: 'srgb',
    ACESFilmicToneMapping: 4
  } as unknown as typeof import('three');

  const appended: Node[] = [];
  const fakeDocument = {
    body: {
      appendChild: (node: Node): Node => {
        appended.push(node);
        return node;
      }
    }
  } as unknown as Pick<Document, 'body'>;
  const initialViewport: TerrainSceneViewport = { width: 800, height: 600, pixelRatio: 2 };
  const terrainScene = createTerrainScene(fakeThree, { document: fakeDocument, viewport: initialViewport }, 1.6);
  const scene = terrainScene.scene as unknown as FakeScene;
  const camera = terrainScene.camera as unknown as FakeCamera;
  const renderer = terrainScene.renderer as unknown as FakeRenderer;

  assert(camera.fov === 72 && camera.near === 0.3 && camera.far === 7000 && camera.aspect === 4 / 3,
    'камера сохраняет прежние FOV, clipping planes и исходное соотношение сторон');
  assert(renderer.options.antialias === true && renderer.options.powerPreference === 'high-performance'
    && renderer.pixelRatios[0] === 1.6 && renderer.sizes[0][0] === 800 && renderer.sizes[0][1] === 600,
    'renderer сохраняет прежние параметры сглаживания, производительности и начального размера');
  assert(appended.length === 1 && appended[0] === renderer.domElement
    && (scene.background as FakeColor).value === 0x9dc7e1,
    'canvas добавляется в документ, а цвет фона сцены сохраняется');
  assert(scene.children.length === 2
    && scene.children[0] instanceof FakeHemisphereLight
    && scene.children[1] instanceof FakeDirectionalLight
    && (scene.children[1] as FakeDirectionalLight).position.value.join(',') === '-65,105,55',
    'сохраняются полусферическое освещение и положение направленного света');
  assert(renderer.outputColorSpace === 'srgb' && renderer.toneMapping === 4
    && renderer.toneMappingExposure === 1.15,
    'сохраняются цветовое пространство, tone mapping и экспозиция');

  const beforeResize = camera.projectionUpdates;
  terrainScene.resize({ width: 1280, height: 720, pixelRatio: 2 }, 1.25);
  assert(camera.aspect === 1280 / 720 && camera.projectionUpdates === beforeResize + 1,
    'resize обновляет aspect и projection matrix камеры');
  assert(renderer.sizes.at(-1)?.[0] === 1280 && renderer.sizes.at(-1)?.[1] === 720
    && renderer.pixelRatios.at(-1) === 1.25,
    'resize обновляет размер renderer и ограничивает pixel ratio качеством');

  const projectionBeforeScale = camera.projectionUpdates;
  terrainScene.setPixelRatio(2, 1.3);
  terrainScene.setRenderScale(1440, 900, 2, 1.1);
  assert(renderer.pixelRatios.at(-2) === 1.3 && renderer.pixelRatios.at(-1) === 1.1
    && renderer.sizes.at(-1)?.[0] === 1440 && renderer.sizes.at(-1)?.[1] === 900
    && camera.projectionUpdates === projectionBeforeScale,
    'смена качества сохраняет отдельное обновление pixel ratio/размера без лишнего пересчёта камеры');

  const counts = { geometry: 0, materialA: 0, materialB: 0, textureA: 0, textureB: 0, textureC: 0, textureD: 0 };
  const geometry: DisposableCounter = { disposeCount: 0, dispose() { counts.geometry++; this.disposeCount++; } };
  const texture = (key: 'textureA' | 'textureB' | 'textureC' | 'textureD'): DisposableCounter & { isTexture: true } => ({
    isTexture: true,
    disposeCount: 0,
    dispose() { counts[key]++; this.disposeCount++; }
  });
  const textureA = texture('textureA');
  const textureB = texture('textureB');
  const textureC = texture('textureC');
  const textureD = texture('textureD');
  const materialA: DisposableCounter & { map: unknown; uniforms: Record<string, { value: unknown }> } = {
    disposeCount: 0,
    map: textureA,
    uniforms: { map: { value: textureA }, layers: { value: [textureB, textureA] } },
    dispose() { counts.materialA++; this.disposeCount++; }
  };
  const materialB: DisposableCounter & { map: unknown } = {
    disposeCount: 0,
    map: textureC,
    dispose() { counts.materialB++; this.disposeCount++; }
  };
  scene.add({ geometry, material: [materialA, materialA] });
  scene.add({ geometry, material: materialB });

  terrainScene.dispose([textureC, textureD]);
  assert(geometry.disposeCount === 1 && counts.geometry === 1,
    'общая геометрия освобождается ровно один раз');
  assert(materialA.disposeCount === 1 && materialB.disposeCount === 1
    && counts.materialA === 1 && counts.materialB === 1,
    'повторно используемые материалы и массивы материалов освобождаются один раз');
  assert([counts.textureA, counts.textureB, counts.textureC, counts.textureD].every(value => value === 1),
    'текстуры карт, uniforms, массивов uniforms и внешних ассетов освобождаются один раз');
  assert(scene.clearCount === 1 && scene.children.length === 0,
    'после освобождения ресурсов сцена очищается');
  assert(renderer.disposeCount === 1 && renderer.removeCount === 1,
    'WebGLRenderer освобождается, а canvas удаляется из документа');

  const sizesBeforeDispose = renderer.sizes.length;
  terrainScene.dispose([textureD]);
  terrainScene.resize({ width: 1920, height: 1080, pixelRatio: 2 }, 2);
  assert(renderer.disposeCount === 1 && renderer.removeCount === 1
    && renderer.sizes.length === sizesBeforeDispose && counts.textureD === 1,
    'повторный dispose идемпотентен, а resize после освобождения ничего не меняет');

  return { passed };
}
