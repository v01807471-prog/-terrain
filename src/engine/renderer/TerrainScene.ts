import type { PerspectiveCamera, Scene, WebGLRenderer } from 'three';

type ThreeNamespace = typeof import('three');

export interface TerrainSceneViewport {
  readonly width: number;
  readonly height: number;
  readonly pixelRatio: number;
}

export interface TerrainSceneHost {
  readonly document: Pick<Document, 'body'>;
  readonly viewport: TerrainSceneViewport;
}

interface DisposableTexture {
  readonly isTexture?: boolean;
  dispose(): void;
}

interface DisposableGeometry {
  dispose(): void;
}

interface DisposableMaterial {
  dispose(): void;
  readonly map?: unknown;
  readonly uniforms?: Record<string, { readonly value: unknown }>;
}

interface DrawableResources {
  readonly geometry?: DisposableGeometry;
  readonly material?: DisposableMaterial | readonly DisposableMaterial[];
}

export interface TerrainSceneResources {
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  readonly renderer: WebGLRenderer;
  resize(viewport: TerrainSceneViewport, pixelRatioCap: number): void;
  setPixelRatio(pixelRatio: number, pixelRatioCap: number): void;
  setRenderScale(width: number, height: number, pixelRatio: number, pixelRatioCap: number): void;
  dispose(additionalTextures?: Iterable<unknown>): void;
}

const SKY = 0x9dc7e1;

/** Создаёт основную Three.js-сцену и владеет её GPU-ресурсами. */
export function createTerrainScene(
  three: ThreeNamespace,
  host: TerrainSceneHost,
  pixelRatioCap = 1.6
): TerrainSceneResources {
  const width = Math.max(1, host.viewport.width);
  const height = Math.max(1, host.viewport.height);
  const ratio = Number.isFinite(host.viewport.pixelRatio) && host.viewport.pixelRatio > 0
    ? host.viewport.pixelRatio
    : 1;
  const initialCap = Number.isFinite(pixelRatioCap) && pixelRatioCap > 0 ? pixelRatioCap : 1.6;

  const scene = new three.Scene();
  scene.background = new three.Color(SKY);

  const camera = new three.PerspectiveCamera(72, width / height, 0.3, 7000);
  const renderer = new three.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance'
  });

  renderer.setPixelRatio(Math.min(ratio, initialCap));
  renderer.setSize(width, height);
  renderer.outputColorSpace = three.SRGBColorSpace;
  renderer.toneMapping = three.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  host.document.body.appendChild(renderer.domElement);

  scene.add(new three.HemisphereLight(0xcce8ff, 0x65704c, 1.9));

  const sun = new three.DirectionalLight(0xfff0d5, 2.1);
  sun.position.set(-65, 105, 55);
  scene.add(sun);

  let disposed = false;

  const resolvePixelRatio = (pixelRatio: number, cap: number): number => {
    const ratio = Number.isFinite(pixelRatio) && pixelRatio > 0 ? pixelRatio : 1;
    const safeCap = Number.isFinite(cap) && cap > 0 ? cap : 1.6;
    return Math.min(ratio, safeCap);
  };

  return {
    scene,
    camera,
    renderer,
    resize(viewport, nextPixelRatioCap): void {
      if (disposed) return;

      const nextWidth = Math.max(1, Number.isFinite(viewport.width) ? viewport.width : 1);
      const nextHeight = Math.max(1, Number.isFinite(viewport.height) ? viewport.height : 1);
      camera.aspect = nextWidth / nextHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(nextWidth, nextHeight);
      renderer.setPixelRatio(resolvePixelRatio(viewport.pixelRatio, nextPixelRatioCap));
    },
    setPixelRatio(pixelRatio, nextPixelRatioCap): void {
      if (disposed) return;
      renderer.setPixelRatio(resolvePixelRatio(pixelRatio, nextPixelRatioCap));
    },
    setRenderScale(nextWidth, nextHeight, pixelRatio, nextPixelRatioCap): void {
      if (disposed) return;
      const width = Math.max(1, Number.isFinite(nextWidth) ? nextWidth : 1);
      const height = Math.max(1, Number.isFinite(nextHeight) ? nextHeight : 1);
      renderer.setPixelRatio(resolvePixelRatio(pixelRatio, nextPixelRatioCap));
      renderer.setSize(width, height);
    },
    dispose(additionalTextures = []): void {
      if (disposed) return;
      disposed = true;

      const geometries = new Set<DisposableGeometry>();
      const materials = new Set<DisposableMaterial>();
      const textures = new Set<DisposableTexture>();

      const collectTexture = (value: unknown): void => {
        if (!value || typeof value !== 'object') return;
        const candidate = value as Partial<DisposableTexture>;
        if (candidate.isTexture && typeof candidate.dispose === 'function') {
          textures.add(value as DisposableTexture);
          return;
        }
        if (Array.isArray(value)) {
          for (const item of value) collectTexture(item);
        }
      };

      for (const texture of additionalTextures) collectTexture(texture);

      scene.traverse(object => {
        const drawable = object as unknown as DrawableResources;
        if (drawable.geometry) geometries.add(drawable.geometry);

        const objectMaterials = Array.isArray(drawable.material)
          ? drawable.material
          : drawable.material
            ? [drawable.material]
            : [];

        for (const material of objectMaterials) {
          materials.add(material);
          if (material.uniforms) {
            for (const uniformName in material.uniforms) {
              const uniform = material.uniforms[uniformName];
              if (uniform) collectTexture(uniform.value);
            }
          }
          collectTexture(material.map);
        }
      });

      for (const texture of textures) texture.dispose();
      for (const material of materials) material.dispose();
      for (const geometry of geometries) geometry.dispose();

      scene.clear();
      renderer.dispose();
      renderer.domElement.remove();
    }
  };
}
