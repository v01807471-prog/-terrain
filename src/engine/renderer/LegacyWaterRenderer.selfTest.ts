import * as THREE from 'three';
import { LegacyWaterRenderer } from './LegacyWaterRenderer.js';

export function runLegacyWaterRendererSelfTests(): { passed: string[] } {
  const passed: string[] = [];
  const assert = (condition: boolean, message: string): void => {
    if (!condition) throw new Error('Legacy water renderer self-test: ' + message);
    passed.push(message);
  };

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#ffffff');
  const terrainUniforms = {
    uFogNear: { value: 0 },
    uFogFar: { value: 0 },
    uFogColor: { value: new THREE.Color('#000000') }
  };
  const water = new LegacyWaterRenderer(THREE, scene, terrainUniforms, {
    vertex: 'legacy-water-vertex',
    fragmentTemplate: 'noise:\n__NOISE__\nheight:\n__GRAPH_HEIGHT__',
    noise: 'legacy-noise-source'
  });

  assert(scene.children.includes(water.mesh) && water.mesh.renderOrder === 10
    && water.mesh.frustumCulled === false && water.mesh.visible === false,
    'создаётся скрытая водная плоскость с прежними renderOrder и отключённым frustum culling');
  assert(water.uniforms.uSea.value === -6
    && water.uniforms.uClarity.value === 0.35
    && water.uniforms.uWave.value === 1
    && water.uniforms.uFoam.value === 0.75
    && water.uniforms.uOpacity.value === 1,
    'сохраняются исходные значения water uniforms');

  let placeholderDisposed = 0;
  const placeholder = water.mesh.material as THREE.Material;
  placeholder.addEventListener('dispose', () => placeholderDisposed++);
  const graph = {
    glHeight: 'float graphHeight(vec2 p) { return p.x * 0.25; }',
    water: {
      on: 1,
      level: 4.5,
      clarity: 0.62,
      wave: 1.7,
      wscale: 0.8,
      wspeed: 1.2,
      glint: 1.4,
      foam: 0.9,
      opacity: 0.85,
      shore: 0.75,
      fade: 360,
      shallow: [0.1, 0.3, 0.4],
      deep: [0.01, 0.04, 0.09]
    },
    fog: { on: 1, near: 80, far: 420, color: '#123456' }
  };

  water.rebuild(graph);
  const firstMaterial = water.mesh.material as THREE.ShaderMaterial;
  assert(placeholderDisposed === 1 && firstMaterial.vertexShader === 'legacy-water-vertex'
    && firstMaterial.fragmentShader.includes('legacy-noise-source')
    && firstMaterial.fragmentShader.includes(graph.glHeight)
    && !firstMaterial.fragmentShader.includes('__NOISE__')
    && !firstMaterial.fragmentShader.includes('__GRAPH_HEIGHT__'),
    'первая компиляция сохраняет vertex/noise/graph-height GLSL и освобождает временный материал');

  assert(firstMaterial.transparent && firstMaterial.depthWrite === false
    && firstMaterial.side === THREE.DoubleSide
    && firstMaterial.uniforms.uFogColor === terrainUniforms.uFogColor,
    'материал сохраняет прозрачность, depthWrite, DoubleSide и общие terrain uniforms');

  let firstMaterialDisposed = 0;
  firstMaterial.addEventListener('dispose', () => firstMaterialDisposed++);
  water.rebuild({ ...graph, glHeight: 'float graphHeight(vec2 p) { return p.y * 0.5; }' });
  assert(firstMaterialDisposed === 1
    && (water.mesh.material as THREE.ShaderMaterial).fragmentShader.includes('p.y * 0.5'),
    'повторное применение графа освобождает старый материал и обновляет только shader graph');

  water.applyEnvironment(graph, 1000);
  assert(water.mesh.visible && water.seaLevel === 4.5
    && water.uniforms.uSea.value === 4.5
    && water.uniforms.uClarity.value === 0.62
    && water.uniforms.uWave.value === 1.7
    && water.uniforms.uWaveScale.value === 0.8
    && water.uniforms.uWaveSpeed.value === 1.2
    && water.uniforms.uGlint.value === 1.4
    && water.uniforms.uFoam.value === 0.9
    && water.uniforms.uOpacity.value === 0.85
    && water.uniforms.uShore.value === 0.75
    && water.uniforms.uFade.value === 360,
    'настройки графа применяются ко всем прежним параметрам воды и sea level');

  const shallow = water.uniforms.uWaterShallow.value as THREE.Vector3;
  const deep = water.uniforms.uWaterDeep.value as THREE.Vector3;
  assert(shallow.toArray().join(',') === '0.1,0.3,0.4'
    && deep.toArray().join(',') === '0.01,0.04,0.09',
    'цвета мелкой и глубокой воды копируются в повторно используемые Vector3');

  const fogColor = terrainUniforms.uFogColor.value as THREE.Color;
  assert(terrainUniforms.uFogNear.value === 80 && terrainUniforms.uFogFar.value === 420
    && (scene.background as THREE.Color).getHexString() === '123456'
    && Math.abs(fogColor.r - 18 / 255) < 1e-8
    && Math.abs(fogColor.g - 52 / 255) < 1e-8
    && Math.abs(fogColor.b - 86 / 255) < 1e-8,
    'fog-граф синхронизирует диапазон тумана, цвет фона и линейные компоненты terrain fog uniform');

  water.setScale(250);
  water.setPosition(12, -8);
  assert(water.mesh.scale.toArray().join(',') === '325,1,325'
    && water.mesh.position.toArray().join(',') === '12,4.5,-8',
    'масштаб и положение плоскости сохраняют дальность и привязку к камере/sea level');

  water.updateTime(1250);
  assert(water.uniforms.uTime.value === 1.25,
    'время волн обновляется в секундах из миллисекунд кадрового цикла');

  water.applyEnvironment({
    glHeight: graph.glHeight,
    water: { ...graph.water, on: 0 },
    fog: { on: 0, near: 0, far: 0, color: 'invalid' }
  }, 1000);
  assert(!water.mesh.visible && water.seaLevel === -1e9
    && water.uniforms.uSea.value === 4.5,
    'отключение воды скрывает плоскость и сбрасывает collision sea level, не перезаписывая последний uniform');
  assert(terrainUniforms.uFogNear.value === 1e8 && terrainUniforms.uFogFar.value === 2e8
    && (scene.background as THREE.Color).getHexString() === '9dc7e1',
    'выключенный fog-граф отключает fog uniforms и сохраняет резервный цвет сцены');

  water.applyEnvironment({ glHeight: graph.glHeight, water: null, fog: null }, 1000);
  assert(terrainUniforms.uFogNear.value === 150 && terrainUniforms.uFogFar.value === 920
    && (scene.background as THREE.Color).getHexString() === '9dc7e1',
    'отсутствующий fog-граф сохраняет стандартную дальность, вычисленную из качества');

  let geometryDisposed = 0;
  let materialDisposed = 0;
  water.mesh.geometry.addEventListener('dispose', () => geometryDisposed++);
  (water.mesh.material as THREE.Material).addEventListener('dispose', () => materialDisposed++);
  water.dispose();
  water.dispose();
  water.updateTime(9000);
  assert(!scene.children.includes(water.mesh) && geometryDisposed === 1 && materialDisposed === 1,
    'dispose удаляет mesh и освобождает геометрию/материал ровно один раз');
  assert(water.uniforms.uTime.value === 1.25,
    'после dispose обновление времени не меняет состояние воды');

  return { passed };
}
