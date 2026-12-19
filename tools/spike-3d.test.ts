// Unit tests for the 3D Without an Engine spike.
import { describe, it, expect } from 'vitest';
import { auditProject, formatAuditTable, type ProjectAudit } from './three-audit.js';
import { renderSpikeTable, formatDelta, type SpikeMeasurement } from './spike-3d.js';
import { mkdtempSync, writeFileSync, rmSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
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
});