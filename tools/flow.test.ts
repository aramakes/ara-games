import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  composeFlowPrompt,
  deleteShot,
  draftFlowPrompt,
  listFlowModels,
  readShots,
  saveShot,
} from './flow.ts';

const tempDirs: string[] = [];
const makeTempRoot = () => {
  const dir = mkdtempSync(join(tmpdir(), 'ara-flow-test-'));
  tempDirs.push(dir);
  return dir;
};

afterEach(() => {
  while (tempDirs.length) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('composeFlowPrompt', () => {
  it('composes 4-part video prompt with aspect format tag', () => {
    const prompt = composeFlowPrompt({
      mode: 'frames',
      aspect: '9:16',
      camera: 'Smooth slow dolly-in',
      subject: 'Tabby cat peeks out of a wooden crate',
      style: 'Warm sunlit indie puzzle aesthetic',
      motionAudio: 'Soft wood clack and happy purr',
    });

    expect(prompt).toBe(
      'Smooth slow dolly-in. Tabby cat peeks out of a wooden crate. Warm sunlit indie puzzle aesthetic. Soft wood clack and happy purr. 9:16 vertical Short, 6-8s.',
    );
  });

  it('composes Flow Music loop prompt', () => {
    const prompt = composeFlowPrompt({
      mode: 'music',
      aspect: '16:9',
      camera: '',
      subject: 'calm island exploration',
      style: 'Cozy acoustic marimba and Rhodes piano',
      motionAudio: '92 BPM, warm lo-fi texture',
    });

    expect(prompt).toBe(
      'Cozy acoustic marimba and Rhodes piano, 92 BPM, warm lo-fi texture, calm island exploration, instrumental only, seamless loop',
    );
  });
});

describe('shot storage', () => {
  it('reads, saves, updates, and deletes shots in studio/flow-shots.json', () => {
    const root = makeTempRoot();
    expect(readShots(root)).toEqual([]);

    const created = saveShot(root, {
      gameId: 'cat_crates',
      gameName: 'Cat Crates',
      title: 'Crate Peek',
      mode: 'frames',
      aspect: '9:16',
      camera: 'Close-up push-in',
      subject: 'Tabby peeks out of crate',
      style: 'Sunlit room',
      motionAudio: 'Soft wood clack',
    });

    expect(created.id).toBeTruthy();
    expect(created.status).toBe('draft');
    expect(readShots(root)).toHaveLength(1);

    const updated = saveShot(root, { id: created.id, status: 'in_flow' });
    expect(updated.status).toBe('in_flow');
    expect(updated.title).toBe('Crate Peek');

    expect(deleteShot(root, created.id)).toBe(true);
    expect(readShots(root)).toEqual([]);
    expect(deleteShot(root, 'missing-id')).toBe(false);
  });
});

describe('listFlowModels', () => {
  it('marks brain available and google unavailable without leaking secrets', () => {
    const root = makeTempRoot();
    const models = listFlowModels(root, { LLM_URL: 'http://100.119.49.62:8080/v1', LLM_API_KEY: 'secret-brain-key' });

    const brain = models.find((m) => m.id === 'brain');
    const google = models.find((m) => m.id.startsWith('google:'));
    expect(brain?.available).toBe(true);
    expect(google?.available).toBe(false);
    expect(JSON.stringify(models)).not.toContain('secret-brain-key');
  });

  it('marks google models available when VERTEX_API_KEY is set without leaking key', () => {
    const root = makeTempRoot();
    const models = listFlowModels(root, { VERTEX_API_KEY: 'super-secret-vertex-key' });

    const google = models.filter((m) => m.provider === 'google');
    expect(google.length).toBeGreaterThan(0);
    expect(google.every((m) => m.available)).toBe(true);
    expect(JSON.stringify(models)).not.toContain('super-secret-vertex-key');
  });
});

describe('draftFlowPrompt', () => {
  it('parses Local ARA Brain response after stripping <think> block', async () => {
    const root = makeTempRoot();
    let capturedUrl = '';
    const fakeFetch: typeof fetch = async (input) => {
      capturedUrl = String(input);
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content:
                  '<think>Let me craft a punchy 6-8s shot.</think>\n```json\n{"title":"Drift Spark","camera":"Low-angle chase cam","subject":"Sports car drifts past neon palms","style":"Wet dusk asphalt, arcade glow","motionAudio":"Tire smoke and synth pulse","musicPrompt":"124 BPM synthwave loop"}\n```',
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    };

    const result = await draftFlowPrompt(
      root,
      {
        gameId: 'ara_driving',
        gameName: 'ARA Driving',
        mode: 'frames',
        aspect: '9:16',
        idea: 'Neon coastal drift',
        modelId: 'brain',
      },
      fakeFetch,
      { LLM_URL: 'http://100.119.49.62:8080/v1', LLM_MODEL: 'qwen4' },
    );

    expect(capturedUrl).toBe('http://100.119.49.62:8080/v1/chat/completions');
    expect(result.provider).toBe('brain');
    expect(result.draft.title).toBe('Drift Spark');
    expect(result.prompt).toContain('Low-angle chase cam.');
    expect(result.prompt).toContain('9:16 vertical Short, 6-8s.');
  });

  it('parses Google generateContent response and skips thought parts', async () => {
    const root = makeTempRoot();
    let capturedUrl = '';
    let capturedKey = '';
    const fakeFetch: typeof fetch = async (input, init) => {
      capturedUrl = String(input);
      capturedKey = (init?.headers as Record<string, string>)['x-goog-api-key'] ?? '';
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  { thought: true, text: 'Internal reasoning should be ignored' },
                  {
                    text: JSON.stringify({
                      title: 'Meadow Glow',
                      camera: 'Slow dolly-in',
                      subject: 'Grass sways beside a glowing path marker',
                      style: 'Golden-hour cozy voxel meadow',
                      motionAudio: 'Soft breeze and chime',
                      musicPrompt: '92 BPM marimba loop',
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    };

    const result = await draftFlowPrompt(
      root,
      {
        gameId: 'ara_world',
        gameName: 'ARA World',
        mode: 'text',
        aspect: '16:9',
        modelId: 'google:gemini-4-hydrogen',
      },
      fakeFetch,
      { VERTEX_API_KEY: 'test-vertex-key' },
    );

    expect(capturedUrl).toBe(
      'https://aiplatform.googleapis.com/v1/publishers/google/models/gemini-4-hydrogen:generateContent',
    );
    expect(capturedKey).toBe('test-vertex-key');
    expect(result.provider).toBe('google');
    expect(result.model).toBe('gemini-4-hydrogen');
    expect(result.draft.title).toBe('Meadow Glow');
    expect(result.prompt).toContain('16:9 widescreen trailer, 6-8s.');
  });
});
