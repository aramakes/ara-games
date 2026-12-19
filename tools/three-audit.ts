// Audit module for the 3D Without an Engine spike (docs/3d-without-engine-report.md).
// This scans the house's shipping projects to find Three.js versions and render paths.
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

export type ProjectAudit = {
  name: string;
  path: string;
  threeVersion?: string;
  hasWebGPU: boolean;
  renderPath: 'webgl' | 'webgpu' | 'unknown';
};

/**
 * Scans a project directory for Three.js dependencies and render path clues.
 * Returns undefined if the directory doesn't exist or has no package.json.
 */
export function auditProject(projectPath: string, name: string): ProjectAudit | undefined {
  const pkgPath = join(projectPath, 'package.json');
  if (!existsSync(pkgPath)) return undefined;

  try {
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf-8'));
    const deps = { ...pkg.dependencies, ...pkg.devDependencies };
    const threeVersion = deps['three'];

    // Look for WebGPU clues in the project
    let hasWebGPU = false;
    let renderPath: 'webgl' | 'webgpu' | 'unknown' = 'unknown';

    // Check if WebGPURenderer is mentioned in source files
    const srcPath = join(projectPath, 'src');
    if (existsSync(srcPath)) {
      try {
        const { readdirSync } = require('node:fs');
        const files = readdirSync(srcPath, { recursive: true }) as string[];
        for (const file of files) {
          if (typeof file === 'string' && (file.endsWith('.ts') || file.endsWith('.js'))) {
            const content = readFileSync(join(srcPath, file), 'utf-8');
            if (content.includes('WebGPURenderer') || content.includes('webgpu')) {
              hasWebGPU = true;
              break;
            }
          }
        }
      } catch {
        // Ignore scan errors
      }
    }

    renderPath = hasWebGPU ? 'webgpu' : 'webgl';

    return {
      name,
      path: projectPath,
      threeVersion,
      hasWebGPU,
      renderPath,
    };
  } catch {
    return undefined;
  }
}

/**
 * Audits all house projects that might use Three.js.
 */
export function auditHouse(baseDir: string): ProjectAudit[] {
  const projects = ['ara-driving', 'cat-crates', 'particle-sandbox', 'ara-world'];
  const audits: ProjectAudit[] = [];

  for (const name of projects) {
    const projectPath = join(baseDir, name);
    const audit = auditProject(projectPath, name);
    if (audit) {
      audits.push(audit);
    }
  }

  return audits;
}

/**
 * Formats audit results as a markdown table.
 */
export function formatAuditTable(audits: ProjectAudit[]): string {
  if (audits.length === 0) {
    return '_No projects with package.json found._';
  }

  const lines = ['| Project | Three.js Version | Render Path |', '|---|---|---|'];
  for (const a of audits) {
    lines.push(`| ${a.name} | ${a.threeVersion || '_not found_'} | ${a.renderPath} |`);
  }
  return lines.join('\n');
}