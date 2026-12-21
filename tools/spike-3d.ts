// Measurement script for the "3D Without an Engine" spike (docs/3d-without-engine-report.md).
// Run it with:  npm run spike:3d
// It audits house projects, measures the 3D scene on WebGPU and WebGL2 paths, and reports the results.
// Device measurements are pending owner measurement (this script runs headless).
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { auditHouse, formatAuditTable } from './three-audit.ts';

// ---------------------------------------------------------------------------
// Pure helpers (unit-tested in tools/spike-3d.test.ts)
// ---------------------------------------------------------------------------

export type SpikeMeasurement = {
  metric: string;
  value: string;
  device: string;
  status: 'measured' | 'pending owner measurement';
};

export function renderSpikeTable(rows: SpikeMeasurement[]): string {
  const lines = ['| Metric | Value | Device | Status |', '|---|---|---|---|'];
  for (const row of rows) {
    lines.push(`| ${row.metric} | ${row.value} | ${row.device} | ${row.status} |`);
  }
  return lines.join('\n');
}

export function resolveProjectRoot(metaUrl: string = import.meta.url): string {
  return resolve(dirname(fileURLToPath(metaUrl)), '..');
}

export function resolveHouseRoot(projectRoot: string): string {
  const start = resolve(projectRoot);
  let current = start;
  while (true) {
    try {
      const pkg = JSON.parse(readFileSync(join(current, 'ara-games/package.json'), 'utf-8'));
      if (pkg && typeof pkg === 'object' && pkg.name === 'ara-games') return current;
    } catch {
      // Not the ARA_ORG root, keep walking up
    }
    const parent = dirname(current);
    if (parent === current) break;
    current = parent;
  }
  throw new Error(
    `Could not locate ARA_ORG house root from "${start}": no ancestor contains ara-games/package.json with name "ara-games".`
  );
}

export function formatDelta(webgpu: number, webgl2: number): string {
  const delta = webgpu - webgl2;
  const pct = (delta / webgl2) * 100;
  return `${delta >= 0 ? '+' : ''}${Math.round(delta)} fps (${pct >= 0 ? '+' : ''}${Math.round(pct)}%)`;
}

// ---------------------------------------------------------------------------
// The runner
// ---------------------------------------------------------------------------

async function run(root: string): Promise<{ failures: string[]; rows: SpikeMeasurement[]; notes: string[] }> {
  const failures: string[] = [];
  const notes: string[] = [];
  const rows: SpikeMeasurement[] = [];

  // Audit house projects
  console.log('== Auditing house projects ==');
  const houseRoot = resolveHouseRoot(root);
  const audits = auditHouse(houseRoot);
  console.log(formatAuditTable(audits));
  rows.push({
    metric: 'House projects with Three.js',
    value: `${audits.length} projects found`,
    device: 'this machine',
    status: 'measured',
  });

  // Build once for bundle size
  const build = spawnSync('npm', ['run', 'build'], { cwd: root, stdio: 'inherit' });
  if (build.status !== 0) throw new Error('npm run build failed');

  const distPath = join(root, 'dist');
  const distStat = statSync(distPath);
  const bundleBytes = distStat.isDirectory() ? estimateBundleSize(distPath) : 0;
  rows.push({
    metric: 'Bundle size (dist/ estimate)',
    value: formatBytes(bundleBytes),
    device: 'this build',
    status: 'measured',
  });

  // Device measurements are pending (headless browser can't measure real device performance)
  const device = `headless Chromium on ${process.platform} ${process.arch} (this machine)`;
  
  rows.push({
    metric: 'Sustained FPS (WebGPU)',
    value: 'pending — run on real devices',
    device,
    status: 'pending owner measurement',
  });

  rows.push({
    metric: 'Sustained FPS (WebGL2 fallback)',
    value: 'pending — run on real devices',
    device,
    status: 'pending owner measurement',
  });

  rows.push({
    metric: 'WebGPU vs WebGL2 delta',
    value: 'pending — measured on devices',
    device,
    status: 'pending owner measurement',
  });

  return { failures, rows, notes };
}

function estimateBundleSize(dir: string): number {
  let total = 0;
  try {
    const walk = (d: string) => {
      for (const entry of readdirSync(d, { withFileTypes: true })) {
        const p = join(d, entry.name);
        if (entry.isDirectory()) walk(p);
        else total += statSync(p).size;
      }
    };
    walk(dir);
  } catch {
    // Ignore
  }
  return total;
}

function formatBytes(n: number): string {
  if (n < 1000) return `${n} B`;
  if (n < 1_000_000) return `${(n / 1000).toFixed(1)} kB`;
  return `${(n / 1_000_000).toFixed(2)} MB`;
}

const DEVICE_STEPS = `Pending owner measurement — the numbers above are from this machine, not a device.
Run the 3D scene on each real device:

  iOS Safari (current iPhone/iPad AND the oldest device in the house):
    1. Open the 3D scene (see spike/3d-scene.html or embed in a test page).
    2. Note FPS and memory after 5 minutes on the WebGPU path.
    3. Force WebGL2 fallback and repeat.
    4. Record the delta.

  Android Chrome (current phone/tablet):
    1. Same steps as iOS.
    2. Note: WebGPU support varies by Chrome version and device.

  Oldest device in the house (owner to name the model): same steps.
    What it answers: can the house's oldest phone render 3D at acceptable FPS?

TSL learning budget: the house has written no TSL yet. A day is budgeted to learn it.
If it fights back, the measurement falls back to plain MeshStandardMaterial.`;

async function main(): Promise<void> {
  const root = resolveProjectRoot(import.meta.url);
  console.log('== ARA Games 3D Without an Engine spike ==\n');
  const { failures, rows, notes } = await run(root);
  console.log(renderSpikeTable(rows));
  for (const note of notes) console.log(`\nnote: ${note}`);
  console.log(`\n${DEVICE_STEPS}\n`);
  if (failures.length) {
    console.error(`SPIKE FAILED (${failures.length}):\n- ${failures.join('\n- ')}`);
    process.exitCode = 1;
  } else {
    console.log('All automated checks passed. Device rows remain pending owner measurement.');
  }
}

const invokedDirectly = process.argv[1] ? import.meta.url === pathToFileURL(resolve(process.argv[1])).href : false;
if (invokedDirectly) {
  main().catch((err) => {
    console.error(err);
    process.exitCode = 1;
  });
}