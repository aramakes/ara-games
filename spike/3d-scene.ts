// 3D measurement scene for the "3D Without an Engine" spike (docs/3d-without-engine-report.md).
// This builds the smallest honest 3D scene: one car mesh, one ground plane, fixed camera,
// and a TSL-authored procedural material (or MeshStandardMaterial fallback).
import * as THREE from 'three';
import { WebGPURenderer } from 'three/webgpu';
import { abs, floor, float, material, mix, normalWorld, oneMinus, positionWorld, sin, texture, uniform, vec2, vec3 } from 'three/tsl';

export type RenderMode = 'webgpu' | 'webgl2';

export type SceneConfig = {
  mode: RenderMode;
  useTSL: boolean;
};

export type MeasurementResult = {
  fps: number;
  memoryMB: number;
  durationMs: number;
  mode: RenderMode;
  materialPath: 'tsl' | 'standard';
};

/**
 * Creates the 3D scene: one car (box), one ground plane, fixed camera.
 */
export function createScene(): { scene: THREE.Scene; camera: THREE.PerspectiveCamera; car: THREE.Mesh } {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x87ceeb);

  // Fixed camera overlooking the drift lot
  const camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 100);
  camera.position.set(0, 5, 10);
  camera.lookAt(0, 0, 0);

  // Ground plane
  const groundGeometry = new THREE.PlaneGeometry(20, 20);
  const groundMaterial = new THREE.MeshStandardMaterial({ color: 0x808080, roughness: 0.8 });
  const ground = new THREE.Mesh(groundGeometry, groundMaterial);
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);

  // One car mesh (simple box for the spike)
  const carGeometry = new THREE.BoxGeometry(1, 0.5, 2);
  const carMaterial = new THREE.MeshStandardMaterial({ color: 0xff0000 });
  const car = new THREE.Mesh(carGeometry, carMaterial);
  car.position.set(0, 0.25, 0);
  scene.add(car);

  // Lighting
  const ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
  scene.add(ambientLight);

  const directionalLight = new THREE.DirectionalLight(0xffffff, 0.8);
  directionalLight.position.set(5, 10, 5);
  scene.add(directionalLight);

  return { scene, camera, car };
}

/**
 * Creates a TSL material for the car (procedural checker pattern).
 * Falls back to MeshStandardMaterial if TSL fails.
 */
export function createTSLMaterial(): THREE.Material | null {
  try {
    // TSL procedural checker material
    const scale = uniform(4);
    const color1 = uniform(new THREE.Color(0xff0000));
    const color2 = uniform(new THREE.Color(0xffff00));

    const mat = material(() => {
      const pos = positionWorld;
      const uv = pos.xz.mul(scale).floor();
      const checker = uv.x.add(uv.y).mod(2);
      const color = mix(color1, color2, checker);
      return {
        colorNode: color,
        roughnessNode: float(0.7),
      };
    });

    return mat;
  } catch {
    // TSL fought back, fall back to standard material
    return null;
  }
}

/**
 * Creates a renderer for the specified mode.
 */
export async function createRenderer(mode: RenderMode, canvas: HTMLCanvasElement): Promise<WebGPURenderer | THREE.WebGLRenderer> {
  if (mode === 'webgpu') {
    const renderer = new WebGPURenderer({ canvas, antialias: true });
    await renderer.init();
    return renderer;
  } else {
    return new THREE.WebGLRenderer({ canvas, antialias: true });
  }
}

/**
 * Runs the measurement: renders for durationMs and reports FPS + memory.
 */
export async function measure(
  config: SceneConfig,
  canvas: HTMLCanvasElement,
  durationMs: number = 300_000 // 5 minutes default
): Promise<MeasurementResult> {
  const { scene, camera, car } = createScene();
  
  // Try TSL material if requested
  let materialPath: 'tsl' | 'standard' = 'standard';
  if (config.useTSL) {
    const tslMat = createTSLMaterial();
    if (tslMat) {
      car.material = tslMat;
      materialPath = 'tsl';
    }
  }

  const renderer = await createRenderer(config.mode, canvas);
  renderer.setSize(canvas.width, canvas.height, false);

  let frames = 0;
  const startTime = performance.now();
  let rafId: number;

  const measureMemory = (): number => {
    const perf = performance as any;
    if (perf.memory) {
      return (perf.memory.usedJSHeapSize / 1_048_576);
    }
    return 0;
  };

  const initialMemory = measureMemory();
  let peakMemory = initialMemory;

  // Render loop
  const renderLoop = () => {
    renderer.render(scene, camera);
    frames++;

    // Sample memory periodically
    if (frames % 60 === 0) {
      peakMemory = Math.max(peakMemory, measureMemory());
    }

    const elapsed = performance.now() - startTime;
    if (elapsed < durationMs) {
      rafId = requestAnimationFrame(renderLoop);
    }
  };

  renderLoop();

  // Wait for completion
  await new Promise<void>((resolve) => {
    const checkDone = () => {
      if (performance.now() - startTime >= durationMs) {
        cancelAnimationFrame(rafId);
        resolve();
      } else {
        setTimeout(checkDone, 100);
      }
    };
    checkDone();
  });

  const duration = performance.now() - startTime;
  const fps = (frames / duration) * 1000;

  renderer.dispose();

  return {
    fps: Math.round(fps * 10) / 10,
    memoryMB: Math.round(peakMemory * 10) / 10,
    durationMs: Math.round(duration),
    mode: config.mode,
    materialPath,
  };
}