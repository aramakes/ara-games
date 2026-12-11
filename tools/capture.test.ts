import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { autoCaptureGame, viewportForAspect } from './capture.ts';

const tempDirs: string[] = [];
const makeTempRoot = () => {
  const dir = mkdtempSync(join(tmpdir(), 'ara-capture-test-'));
  tempDirs.push(dir);
  return dir;
};

afterEach(() => {
  while (tempDirs.length) rmSync(tempDirs.pop()!, { recursive: true, force: true });
});

describe('viewportForAspect', () => {
  it('returns portrait 9:16 and landscape 16:9 dimensions', () => {
    expect(viewportForAspect('9:16')).toEqual({ width: 540, height: 960 });
    expect(viewportForAspect('16:9')).toEqual({ width: 960, height: 540 });
  });
});

describe('autoCaptureGame', () => {
  it('throws a clear error on an unknown gameId', async () => {
    const root = makeTempRoot();
    await expect(
      autoCaptureGame(root, { gameId: 'nonexistent_game', aspect: '9:16' }),
    ).rejects.toThrow(/Unknown gameId/);
  });
});
