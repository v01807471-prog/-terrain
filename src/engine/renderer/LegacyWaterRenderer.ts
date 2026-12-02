import type { Mesh, Scene } from 'three';

type ThreeNamespace = typeof import('three');
type Uniform = { value: any };
type UniformMap = Record<string, Uniform>;

export interface LegacyWaterShaderSources {
  readonly vertex: string;
  readonly fragmentTemplate: string;
  readonly noise: string;
}

export interface LegacyWaterSettings {
  readonly on?: number | boolean;
  readonly level: number;
  readonly clarity: number;
  readonly wave: number;
  readonly wscale: number;
  readonly wspeed: number;
  readonly glint: number;
  readonly foam: number;
  readonly opacity: number;
  readonly shore: number;
  readonly fade: number;
  readonly shallow: readonly number[];
  readonly deep: readonly number[];
}

export interface LegacyFogSettings {
  readonly on?: number | boolean;
  readonly near?: number;
  readonly far?: number;
  readonly color?: string;
}

export interface LegacyCompiledEnvironment {
  readonly glHeight: string;
  readonly water?: LegacyWaterSettings | null;
  readonly fog?: LegacyFogSettings | null;
}

/**
 * Сохраняет legacy-воду основной страницы отдельно от V2 WaterRenderer.
 * Terrain остаётся источником высоты; модуль получает только GLSL и общие uniforms.
 */
export class LegacyWaterRenderer {
  readonly mesh: Mesh;
  readonly uniforms: UniformMap;

  private readonly three: ThreeNamespace;
  private readonly scene: Scene;
  private readonly terrainUniforms: UniformMap;
  private readonly shaders: LegacyWaterShaderSources;
  private currentSeaLevel = -1e9;
  private currentFog: LegacyFogSettings | null = null;
  private disposed = false;

  constructor(
    three: ThreeNamespace,
    scene: Scene,
    terrainUniforms: UniformMap,
    shaders: LegacyWaterShaderSources
  ) {
    this.three = three;
    this.scene = scene;
    this.terrainUniforms = terrainUniforms;
    this.shaders = shaders;

    this.uniforms = {
      uSea: { value: -6 },
      uWaterShallow: { value: new three.Vector3(0.03, 0.32, 0.36) },
      uWaterDeep: { value: new three.Vector3(0, 0.025, 0.08) },
      uClarity: { value: 0.35 },
      uWave: { value: 1 },
      uTime: { value: 0 },
      uWaveScale: { value: 1 },
      uWaveSpeed: { value: 1 },
      uGlint: { value: 1 },
      uFoam: { value: 0.75 },
      uOpacity: { value: 1 },
      uShore: { value: 0.6 },
      uFade: { value: 220 }
    };

    const geometry = new three.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    this.mesh = new three.Mesh(geometry, new three.MeshBasicMaterial());
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 10;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  get seaLevel(): number {
    return this.currentSeaLevel;
  }

  /** Пересобирает материал только при применении нового графа, не в кадровом цикле. */
  rebuild(graph: LegacyCompiledEnvironment): void {
    if (this.disposed) return;

    const previous = this.mesh.material;
    if (Array.isArray(previous)) {
      for (const material of previous) material.dispose();
    } else {
      previous.dispose();
    }

    const fragmentShader = this.shaders.fragmentTemplate
      .replace('__NOISE__', () => this.shaders.noise)
      .replace('__GRAPH_HEIGHT__', () => graph.glHeight);

    this.mesh.material = new this.three.ShaderMaterial({
      uniforms: { ...this.terrainUniforms, ...this.uniforms } as any,
      vertexShader: this.shaders.vertex,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      side: this.three.DoubleSide
    });
  }

  /** Применяет настройки воды и тумана, вычисленные компилятором графа. */
  applyEnvironment(graph: LegacyCompiledEnvironment, qualityDistance: number): void {
    if (this.disposed) return;

    const water = graph.water;
    const enabled = !!(water && water.on);
    this.currentSeaLevel = enabled ? water!.level : -1e9;
    this.mesh.visible = enabled;

    if (enabled && water) {
      this.uniforms.uSea.value = water.level;
      this.uniforms.uClarity.value = water.clarity;
      this.uniforms.uWave.value = water.wave;
      this.uniforms.uWaveScale.value = water.wscale;
      this.uniforms.uWaveSpeed.value = water.wspeed;
      this.uniforms.uGlint.value = water.glint;
      this.uniforms.uFoam.value = water.foam;
      this.uniforms.uOpacity.value = water.opacity;
      this.uniforms.uShore.value = water.shore;
      this.uniforms.uFade.value = water.fade;
      this.uniforms.uWaterShallow.value.set(water.shallow[0], water.shallow[1], water.shallow[2]);
      this.uniforms.uWaterDeep.value.set(water.deep[0], water.deep[1], water.deep[2]);
    }

    this.currentFog = graph.fog || null;
    this.applyFog(qualityDistance);
  }

  /** Сохраняет прежнюю связь fog-графа с terrain uniforms и фоном сцены. */
  applyFog(qualityDistance: number): void {
    if (this.disposed) return;

    const fog = this.currentFog;
    const enabled = !fog || !!fog.on;
    const near = fog && (fog.near ?? 0) > 0
      ? fog.near!
      : Math.min(700, qualityDistance * 0.15);
    const far = fog && (fog.far ?? 0) > 0
      ? fog.far!
      : qualityDistance * 0.92;

    this.terrainUniforms.uFogNear.value = enabled ? near : 1e8;
    this.terrainUniforms.uFogFar.value = enabled ? Math.max(far, near + 1) : 2e8;

    const color = fog && typeof fog.color === 'string' && /^#[0-9a-f]{6}$/i.test(fog.color)
      ? fog.color
      : '#9dc7e1';
    const background = this.scene.background as { set(value: string): unknown } | null;
    background?.set(color);

    this.terrainUniforms.uFogColor.value.set(
      parseInt(color.slice(1, 3), 16) / 255,
      parseInt(color.slice(3, 5), 16) / 255,
      parseInt(color.slice(5, 7), 16) / 255
    );
  }

  /** Сохраняет прежний масштаб водной плоскости относительно дальности Clipmap. */
  setScale(qualityDistance: number): void {
    if (this.disposed) return;
    this.mesh.scale.set(qualityDistance * 1.3, 1, qualityDistance * 1.3);
  }

  /** Центрирует плоскость под камерой, сохраняя sea level из water uniform. */
  setPosition(x: number, z: number): void {
    if (this.disposed) return;
    this.mesh.position.set(x, this.uniforms.uSea.value, z);
  }

  /** Время волн обновляется прежним монотонным временем кадрового цикла. */
  updateTime(nowMilliseconds: number): void {
    if (this.disposed) return;
    this.uniforms.uTime.value = nowMilliseconds * 0.001;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    this.scene.remove(this.mesh);
    this.mesh.geometry.dispose();

    const materials = Array.isArray(this.mesh.material)
      ? this.mesh.material
      : [this.mesh.material];
    for (const material of materials) material.dispose();
  }
}
