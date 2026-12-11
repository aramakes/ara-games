// Headless Playwright auto-capture for ARA Makes games (dev-only, never bundled into dist/).
// Launches headless Chromium at 9:16 or 16:9, runs a gentle gameplay beat, and saves Start/End PNGs + WebM clip.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Page } from 'playwright';
import { GAME_URLS, saveAsset, type FlowAspect, type FlowAsset } from './flow.ts';

export type AutoCaptureRequest = {
  gameId: string;
  aspect: FlowAspect;
  durationSec?: number;
  recordVideo?: boolean;
};

export type AutoCaptureResult = {
  start: FlowAsset;
  end: FlowAsset;
  clip?: FlowAsset;
};

export function viewportForAspect(aspect: FlowAspect): { width: number; height: number } {
  return aspect === '16:9' ? { width: 960, height: 540 } : { width: 540, height: 960 };
}

async function dismissStartOverlay(page: Page): Promise<void> {
  const selectors = ['button:has-text("Play")', 'button:has-text("Start")'];
  for (const sel of selectors) {
    try {
      const btn = page.locator(sel).first();
      if (await btn.isVisible({ timeout: 500 })) {
        await btn.click({ timeout: 800 });
        await page.waitForTimeout(400);
        return;
      }
    } catch {
      /* best-effort overlay dismiss */
    }
  }
}

async function dragStroke(
  page: Page,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  steps = 18,
): Promise<void> {
  await page.mouse.move(x1, y1);
  await page.mouse.down();
  await page.mouse.move(x2, y2, { steps });
  await page.mouse.up();
}

async function runGameBeat(
  page: Page,
  gameId: string,
  vp: { width: number; height: number },
  durationMs: number,
): Promise<void> {
  const started = Date.now();
  const cx = Math.round(vp.width * 0.5);
  const cy = Math.round(vp.height * 0.5);

  if (gameId === 'particle_sandbox') {
    await dragStroke(page, Math.round(vp.width * 0.25), Math.round(vp.height * 0.58), Math.round(vp.width * 0.75), Math.round(vp.height * 0.58), 20);
    await page.waitForTimeout(500);
    await dragStroke(page, Math.round(vp.width * 0.35), Math.round(vp.height * 0.28), Math.round(vp.width * 0.65), Math.round(vp.height * 0.34), 16);
  } else if (gameId === 'nail_paint_diy') {
    await dragStroke(page, cx - 70, cy - 30, cx + 70, cy + 40, 22);
    await page.waitForTimeout(400);
    await dragStroke(page, cx - 50, cy + 20, cx + 50, cy - 20, 18);
  } else if (gameId === 'armored_tactics') {
    await page.mouse.click(cx, cy);
    await page.waitForTimeout(500);
    await page.mouse.click(cx + 60, cy - 40);
  } else {
    // ara_world, ara_driving, cat_crates
    await page.mouse.click(cx, cy);
    await page.keyboard.down('ArrowRight');
    await page.waitForTimeout(900);
    await page.keyboard.up('ArrowRight');
    await page.keyboard.down('ArrowUp');
    await page.waitForTimeout(900);
    await page.keyboard.up('ArrowUp');
  }

  const remaining = durationMs - (Date.now() - started);
  if (remaining > 0) await page.waitForTimeout(remaining);
}

/** Capture Start/End PNG frames and an optional WebM clip from a live ARA game in headless Chromium. */
export async function autoCaptureGame(root: string, req: AutoCaptureRequest): Promise<AutoCaptureResult> {
  const url = GAME_URLS[req.gameId];
  if (!url) throw new Error(`Unknown gameId "${req.gameId}" for auto-capture.`);

  const durationSec = Math.min(8, Math.max(3, Number(req.durationSec ?? 5) || 5));
  const durationMs = durationSec * 1000;
  const recordVideo = req.recordVideo !== false;
  const viewport = viewportForAspect(req.aspect);

  const { chromium } = await import('playwright');
  const tmpDir = mkdtempSync(join(tmpdir(), 'ara-capture-'));
  const browser = await chromium.launch({
    headless: true,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl'],
  });

  try {
    const context = await browser.newContext({
      viewport,
      ...(recordVideo ? { recordVideo: { dir: tmpDir, size: viewport } } : {}),
    });
    const page = await context.newPage();

    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 25_000 });
    await page.waitForTimeout(1800);
    await dismissStartOverlay(page);

    const startBuf = await page.screenshot({ type: 'png' });
    const start = saveAsset(root, {
      gameId: req.gameId,
      kind: 'start',
      mimeType: 'image/png',
      base64: startBuf.toString('base64'),
    });

    await runGameBeat(page, req.gameId, viewport, durationMs);

    const endBuf = await page.screenshot({ type: 'png' });
    const end = saveAsset(root, {
      gameId: req.gameId,
      kind: 'end',
      mimeType: 'image/png',
      base64: endBuf.toString('base64'),
    });

    const video = recordVideo ? page.video() : null;
    await page.close();
    await context.close();

    let clip: FlowAsset | undefined;
    if (video) {
      const videoPath = await video.path();
      const webmBuf = readFileSync(videoPath);
      clip = saveAsset(root, {
        gameId: req.gameId,
        kind: 'clip',
        mimeType: 'video/webm',
        base64: webmBuf.toString('base64'),
      });
    }

    return { start, end, ...(clip ? { clip } : {}) };
  } finally {
    await browser.close().catch(() => {});
    rmSync(tmpDir, { recursive: true, force: true });
  }
}
