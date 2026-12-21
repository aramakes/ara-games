// Unit tests for the 3D Without an Engine spike.
import { describe, it, expect, vi } from 'vitest';
import * as THREE from 'three';
import { auditProject, formatAuditTable, type ProjectAudit } from './three-audit.js';
import { renderSpikeTable, formatDelta, resolveProjectRoot, resolveHouseRoot, type SpikeMeasurement } from './spike-3d.js';
import { createScene, createTSLMaterial, measure } from '../spike/3d-scene.js';
import { existsSync, mkdtempSync, writeFileSync, rmSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';

describe('three-audit', () => {
  it('returns undefined for missing package.json', () => {
    const result = auditProject('/nonexistent/path', 'test-project');
    expect(result).toBeUndefined();
  });

  it('audits a project with Three.js dependency', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'ara-audit-test-'));
    try {
      const pkgPath = join(tmp, 'package.json');
      writeFileSync(pkgPath, JSON.stringify({
        dependencies: {
          'three': '^0.187.0',
          'vite': '^8.3.4',
        },
      }));

      const result = auditProject(tmp, 'test-project');
      expect(result).toBeDefined();
      expect(result?.name).toBe('test-project');
      expect(result?.threeVersion).toBe('^0.187.0');
      expect(result?.hasWebGPU).toBe(false);
      expect(result?.renderPath).toBe('webgl');
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('detects WebGPU in source files', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'ara-audit-test-'));
    try {
      const pkgPath = join(tmp, 'package.json');
      writeFileSync(pkgPath, JSON.stringify({
        dependencies: {
          'three': '^0.187.0',
        },
      }));

      const srcDir = join(tmp, 'src');
      mkdirSync(srcDir, { recursive: true });
      writeFileSync(join(srcDir, 'main.ts'), 'import { WebGPURenderer } from "three/webgpu";');

      const result = auditProject(tmp, 'webgpu-project');
      expect(result?.hasWebGPU).toBe(true);
      expect(result?.renderPath).toBe('webgpu');
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('formats audit table', () => {
    const audits: ProjectAudit[] = [
      {
        name: 'ara-driving',
        path: '/path/to/ara-driving',
        threeVersion: '^0.187.0',
        hasWebGPU: false,
        renderPath: 'webgl',
      },
      {
        name: 'cat-crates',
        path: '/path/to/cat-crates',
        threeVersion: '^0.186.0',
        hasWebGPU: true,
        renderPath: 'webgpu',
      },
    ];

    const table = formatAuditTable(audits);
    expect(table).toContain('ara-driving');
    expect(table).toContain('cat-crates');
    expect(table).toContain('0.187.0');
    expect(table).toContain('webgpu');
  });

  it('formats empty audit table', () => {
    const table = formatAuditTable([]);
    expect(table).toContain('No projects');
  });
});

describe('spike-3d', () => {
  it('formats spike table', () => {
    const rows: SpikeMeasurement[] = [
      {
        metric: 'Test metric',
        value: '42 fps',
        device: 'test device',
        status: 'measured',
      },
      {
        metric: 'Pending metric',
        value: 'pending',
        device: 'test device',
        status: 'pending owner measurement',
      },
    ];

    const table = renderSpikeTable(rows);
    expect(table).toContain('Test metric');
    expect(table).toContain('42 fps');
    expect(table).toContain('pending');
  });

  it('formats delta correctly', () => {
    expect(formatDelta(60, 30)).toBe('+30 fps (+100%)');
    expect(formatDelta(30, 60)).toBe('-30 fps (-50%)');
    expect(formatDelta(50, 50)).toBe('+0 fps (+0%)');
  });

  it('resolves the project root from tools/spike-3d.ts rather than its parent', () => {
    const spikeScriptUrl = new URL('./spike-3d.ts', import.meta.url).href;
    const root = resolveProjectRoot(spikeScriptUrl);
    expect(existsSync(join(root, 'package.json'))).toBe(true);
    expect(existsSync(join(root, 'spike', '3d-scene.ts'))).toBe(true);
  });

  it('resolves house root by walking up to find ARA_ORG with ara-games subdir', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'ara-house-root-test-'));
    try {
      const orgDir = join(tmp, 'ARA_ORG');
      const gamesDir = join(orgDir, 'ara-games');
      mkdirSync(gamesDir, { recursive: true });
      writeFileSync(join(gamesDir, 'package.json'), JSON.stringify({ name: 'ara-games' }));

      const worktreeDir = join(orgDir, '_worktrees', 'ara-games', 'my-branch');
      mkdirSync(worktreeDir, { recursive: true });

      const result = resolveHouseRoot(worktreeDir);
      expect(result).toBe(orgDir);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('resolves house root in a deeply nested slashed-branch worktree layout', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'ara-house-root-deep-'));
    try {
      const orgDir = join(tmp, 'ARA_ORG');
      const gamesDir = join(orgDir, 'ara-games');
      mkdirSync(gamesDir, { recursive: true });
      writeFileSync(join(gamesDir, 'package.json'), JSON.stringify({ name: 'ara-games' }));

      // Realistic worktree path with slashed branch nested 5 levels below ARA_ORG
      const worktreeDir = join(orgDir, '_worktrees', 'ara-games', 'hq', 'aramakes-hub', 'spike-3d');
      mkdirSync(worktreeDir, { recursive: true });
      writeFileSync(join(worktreeDir, 'package.json'), JSON.stringify({ name: 'ara-games' }));

      const result = resolveHouseRoot(worktreeDir);
      expect(result).toBe(orgDir);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('resolves house root when projectRoot is already the ARA_ORG root', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'ara-house-root-self-'));
    try {
      const orgDir = join(tmp, 'ARA_ORG');
      const gamesDir = join(orgDir, 'ara-games');
      mkdirSync(gamesDir, { recursive: true });
      writeFileSync(join(gamesDir, 'package.json'), JSON.stringify({ name: 'ara-games' }));

      const result = resolveHouseRoot(orgDir);
      expect(result).toBe(orgDir);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('throws loudly when no ARA_ORG root is found in a detached worktree layout', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'ara-house-root-missing-'));
    try {
      // Mirrors ~/.t3/worktrees/ara-games/<branch> where ARA_ORG is not an ancestor
      const worktreeDir = join(tmp, '.t3', 'worktrees', 'ara-games', 'hq-aramakes-hub-rlqog');
      mkdirSync(worktreeDir, { recursive: true });
      writeFileSync(join(worktreeDir, 'package.json'), JSON.stringify({ name: 'ara-games' }));

      expect(() => resolveHouseRoot(worktreeDir)).toThrow(
        `Could not locate ARA_ORG house root from "${resolve(worktreeDir)}"`
      );
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});

describe('3d-scene', () => {
  it('createScene builds a scene with camera, car mesh, ground plane, and lights', () => {
    const { scene, camera, car } = createScene();

    expect(scene).toBeInstanceOf(THREE.Scene);
    expect(scene.background).toBeInstanceOf(THREE.Color);
    expect((scene.background as THREE.Color).getHex()).toBe(0x87ceeb);

    expect(camera).toBeInstanceOf(THREE.PerspectiveCamera);
    expect(camera.fov).toBe(50);
    expect(camera.position.toArray()).toEqual([0, 5, 10]);

    expect(car).toBeInstanceOf(THREE.Mesh);
    expect(car.geometry).toBeInstanceOf(THREE.BoxGeometry);
    expect(car.material).toBeInstanceOf(THREE.MeshStandardMaterial);
    expect(car.position.toArray()).toEqual([0, 0.25, 0]);

    const meshes = scene.children.filter((c): c is THREE.Mesh => c instanceof THREE.Mesh);
    const lights = scene.children.filter((c): c is THREE.Light => c instanceof THREE.Light);
    expect(meshes).toHaveLength(2);
    expect(lights.some((l) => l instanceof THREE.AmbientLight)).toBe(true);
    expect(lights.some((l) => l instanceof THREE.DirectionalLight)).toBe(true);
  });

  it('createTSLMaterial returns a Three.js node material with color and roughness nodes', () => {
    const mat = createTSLMaterial();
    expect(mat).not.toBeNull();
    expect(mat).toBeInstanceOf(THREE.Material);
    const nodeMat = mat as THREE.Material & { colorNode?: unknown; roughnessNode?: unknown };
    expect(nodeMat.colorNode).toBeDefined();
    expect(nodeMat.roughnessNode).toBeDefined();
  });

  it('measure runs with standard material in webgl2 mode and disposes renderer', async () => {
    const renderedCarMaterials: THREE.Material[] = [];
    const renderer = {
      setSize: vi.fn(),
      render: vi.fn((scene: THREE.Scene) => {
        const meshes = scene.children.filter((c): c is THREE.Mesh => c instanceof THREE.Mesh);
        const carMesh = meshes.find((m) => m.geometry instanceof THREE.BoxGeometry);
        if (carMesh && !Array.isArray(carMesh.material)) {
          renderedCarMaterials.push(carMesh.material);
        }
      }),
      dispose: vi.fn(),
    };
    const createRenderer = vi.fn(async () => renderer);
    const timers: ReturnType<typeof setTimeout>[] = [];
    let nextId = 1;
    const requestAnimationFrame = vi.fn((cb: FrameRequestCallback) => {
      const id = nextId++;
      timers.push(setTimeout(() => cb(performance.now()), 5));
      return id;
    });
    const cancelAnimationFrame = vi.fn();

    const canvas = { width: 800, height: 450 } as HTMLCanvasElement;
    const result = await measure(
      { mode: 'webgl2', useTSL: false },
      canvas,
      20,
      { createRenderer, requestAnimationFrame, cancelAnimationFrame }
    );
    timers.forEach((t) => clearTimeout(t));

    expect(createRenderer).toHaveBeenCalledWith('webgl2', canvas);
    expect(renderer.setSize).toHaveBeenCalledWith(800, 450, false);
    expect(renderer.render).toHaveBeenCalled();
    expect(renderer.dispose).toHaveBeenCalledTimes(1);
    expect(cancelAnimationFrame).toHaveBeenCalled();
    expect(renderedCarMaterials[0]).toBeInstanceOf(THREE.MeshStandardMaterial);
    expect(result.mode).toBe('webgl2');
    expect(result.materialPath).toBe('standard');
    expect(result.fps).toBeGreaterThanOrEqual(0);
    expect(Number.isFinite(result.fps)).toBe(true);
    expect(result.memoryMB).toBeGreaterThanOrEqual(0);
    expect(result.durationMs).toBeGreaterThanOrEqual(15);
  });

  it('measure swaps to TSL material in webgpu mode when useTSL is true', async () => {
    const renderedCarMaterials: THREE.Material[] = [];
    const renderer = {
      setSize: vi.fn(),
      render: vi.fn((scene: THREE.Scene) => {
        const meshes = scene.children.filter((c): c is THREE.Mesh => c instanceof THREE.Mesh);
        const carMesh = meshes.find((m) => m.geometry instanceof THREE.BoxGeometry);
        if (carMesh && !Array.isArray(carMesh.material)) {
          renderedCarMaterials.push(carMesh.material);
        }
      }),
      dispose: vi.fn(),
    };
    const createRenderer = vi.fn(async () => renderer);
    const requestAnimationFrame = vi.fn(() => 1);
    const cancelAnimationFrame = vi.fn();

    const canvas = { width: 640, height: 360 } as HTMLCanvasElement;
    const result = await measure(
      { mode: 'webgpu', useTSL: true },
      canvas,
      0,
      { createRenderer, requestAnimationFrame, cancelAnimationFrame }
    );

    expect(createRenderer).toHaveBeenCalledWith('webgpu', canvas);
    expect(result.mode).toBe('webgpu');
    expect(result.materialPath).toBe('tsl');
    expect(renderedCarMaterials[0]).not.toBeInstanceOf(THREE.MeshStandardMaterial);
    expect((renderedCarMaterials[0] as THREE.Material & { colorNode?: unknown }).colorNode).toBeDefined();
    expect(cancelAnimationFrame).not.toHaveBeenCalled();
    expect(Number.isFinite(result.fps)).toBe(true);
    expect(renderer.dispose).toHaveBeenCalledTimes(1);
  });
});