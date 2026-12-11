// Dev-only Google Flow / Veo & Flow Music companion backend for the local Studio column.
// Never imported by production builds (dist/). Stores shots in git-ignored studio/flow-shots.json.
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { clean, parseJson } from './llm.ts';

export type FlowMode = 'frames' | 'ingredients' | 'text' | 'music';
export type FlowAspect = '9:16' | '16:9';
export type FlowShotStatus = 'draft' | 'in_flow' | 'exported';
export type FlowProvider = 'brain' | 'google';

export type FlowPromptParts = {
  mode: FlowMode;
  aspect: FlowAspect;
  camera: string;
  subject: string;
  style: string;
  motionAudio: string;
};

export type FlowPreset = FlowPromptParts & {
  gameId: string;
  title: string;
  musicPrompt?: string;
};

export type FlowShot = FlowPromptParts & {
  id: string;
  gameId: string;
  gameName: string;
  title: string;
  prompt: string;
  musicPrompt?: string;
  notes?: string;
  status: FlowShotStatus;
  provider?: FlowProvider;
  model?: string;
  createdAt: string;
  updatedAt: string;
};

export type FlowModelOption = {
  id: string;
  provider: FlowProvider;
  model: string;
  label: string;
  available: boolean;
  hint?: string;
};

export type FlowDraftRequest = {
  gameId: string;
  gameName: string;
  tagline?: string;
  mode: FlowMode;
  aspect: FlowAspect;
  idea?: string;
  modelId: string;
};

export type FlowDraftResult = {
  draft: {
    title: string;
    camera: string;
    subject: string;
    style: string;
    motionAudio: string;
    musicPrompt?: string;
    notes?: string;
  };
  prompt: string;
  provider: FlowProvider;
  model: string;
};

export const GOOGLE_FLOW_URL = 'https://labs.google/fx/tools/flow';

export const GAME_URLS: Record<string, string> = {
  particle_sandbox: 'https://aramakes.github.io/particle-sandbox/',
  ara_world: 'https://aramakes.github.io/ara-world/',
  ara_driving: 'https://aramakes.github.io/ara-driving/',
  cat_crates: 'https://aramakes.github.io/cat-crates/',
  nail_paint_diy: 'https://aramakes.github.io/nail-paint-diy-game/',
  armored_tactics: 'https://alprk1980.github.io/armored-tactics/',
};

export type FlowAssetKind = 'start' | 'end' | 'still' | 'clip';

export type FlowAsset = {
  id: string;
  gameId: string;
  kind: FlowAssetKind;
  filename: string;
  url: string;
  mimeType: string;
  kb: number;
  createdAt: string;
};

const DEFAULT_BRAIN_MODEL = 'unsloth/Qwen4-35B-A3B-GGUF:UD-Q8_K_XL';
const DEFAULT_VERTEX_BASE = 'https://aiplatform.googleapis.com/v1/publishers/google/models';
const DEFAULT_GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

const GOOGLE_MODELS: { model: string; label: string }[] = [
  { model: 'gemini-4-hydrogen', label: 'Google · Gemini 4 Hydrogen' },
  { model: 'gemini-3.1-pro-preview', label: 'Google · Gemini 3.1 Pro' },
  { model: 'gemini-3-flash-preview', label: 'Google · Gemini 3 Flash' },
  { model: 'gemini-3.1-flash-lite', label: 'Google · Gemini 3.1 Flash Lite' },
];

export const STARTER_PRESETS: FlowPreset[] = [
  {
    gameId: 'ara_world',
    title: 'Sunny Meadow Path',
    mode: 'frames',
    aspect: '9:16',
    camera: 'Smooth slow dolly-in toward the wooden cabin',
    subject: 'Sunlit stylized meadow with gentle wind swaying the grass, drifting clouds, and a glowing path marker',
    style: 'Warm golden-hour lighting, crisp 60fps cozy indie game feel',
    motionAudio: 'Soft breeze rustle, calm footsteps, cheerful chime',
    musicPrompt: 'Cozy acoustic marimba and soft Rhodes electric piano over warm lo-fi vinyl texture, 92 BPM, calm exploratory mood, instrumental only, seamless loop',
  },
  {
    gameId: 'ara_driving',
    title: 'Coastal Hairpin Drift',
    mode: 'frames',
    aspect: '9:16',
    camera: 'Dynamic low-angle chase camera behind the car',
    subject: 'Stylized sports car drifting smoothly around a coastal hairpin turn at dusk',
    style: 'Neon reflections on wet asphalt, sunset horizon glow, crisp arcade energy',
    motionAudio: 'Subtle tire smoke, punchy turbo whoosh, energetic synth pulse',
    musicPrompt: 'Upbeat synthwave bassline with crisp analog arpeggios and punchy snare, 124 BPM, energetic night-drive vibe, instrumental only, seamless loop',
  },
  {
    gameId: 'cat_crates',
    title: 'Tabby Crate Peek',
    mode: 'frames',
    aspect: '9:16',
    camera: 'Playful close-up at eye level with a gentle push-in',
    subject: 'Curious tabby cat peeking out of a wooden crate that gently wobbles and stacks onto another crate',
    style: 'Sunlit living room, soft shadows, charming handmade indie puzzle aesthetic',
    motionAudio: 'Soft wooden clack, happy purr chirp, bouncy cozy pacing',
    musicPrompt: 'Bouncy pizzicato strings, light kalimba, and brushed snare, 108 BPM, whimsical puzzle-solving mood, instrumental only, seamless loop',
  },
  {
    gameId: 'nail_paint_diy',
    title: 'Glitter Paw Reveal',
    mode: 'frames',
    aspect: '9:16',
    camera: 'Macro overhead close-up with a smooth sparkle tilt',
    subject: 'Pastel brush gliding glossy iridescent polish and a tiny star sticker onto a cute paw nail',
    style: 'Bright studio desk lighting, candy-colored cozy craft game look',
    motionAudio: 'Soft brush swish, crisp sparkle pop, joyful upbeat rhythm',
    musicPrompt: 'Cheerful marimba, light finger snaps, and warm pop synth chords, 114 BPM, bright DIY studio mood, instrumental only, seamless loop',
  },
  {
    gameId: 'particle_sandbox',
    title: 'Sand & Fire Cascade',
    mode: 'frames',
    aspect: '9:16',
    camera: 'Steady front-on macro frame with subtle zoom-in',
    subject: 'Glowing pixel grains of sand, water, and sparks pouring onto a stone wall and reacting together',
    style: 'High-contrast dark arcade canvas with luminous cyan and ember particle glow',
    motionAudio: 'Crisp granular fizz, gentle water splash, satisfying retro crackle',
    musicPrompt: 'Curious ambient chiptune arpeggios with soft analog bass, 105 BPM, playful science sandbox mood, instrumental only, seamless loop',
  },
  {
    gameId: 'case_studio',
    title: 'Custom Case Drop',
    mode: 'frames',
    aspect: '9:16',
    camera: 'Smooth 3/4 tabletop orbit around the phone case',
    subject: 'Colourful glossy phone cover rotating slowly as pastel charms and stickers snap neatly into place',
    style: 'Clean daylight craft table, soft rim light, tactile handmade pop finish',
    motionAudio: 'Crisp snap clicks, gentle shimmer, upbeat DIY satisfaction',
    musicPrompt: 'Light lo-fi pop plucks with warm electric piano and soft clap, 110 BPM, creative craft mood, instrumental only, seamless loop',
  },
  {
    gameId: 'armored_tactics',
    title: 'Hex Grid Plasma Volley',
    mode: 'frames',
    aspect: '9:16',
    camera: 'Overhead-to-isometric camera sweep over the hex-grid battlefield',
    subject: 'Heavy mech planting its stance and firing a bright cyan plasma volley across tactical cover',
    style: 'Clean dark-slate sci-fi diorama with glowing cyan tactical grid lines',
    motionAudio: 'Deep hydraulic thud, crisp plasma discharge, subtle dust shockwave',
    musicPrompt: 'Tense orchestral hybrid percussion with pulsing low synth ostinato and metallic hits, 110 BPM, tactical planning mood, instrumental only, seamless loop',
  },
];

function ensureSentence(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return '';
  return /[.!?]$/.test(trimmed) ? trimmed : `${trimmed}.`;
}

/** Compose the 4 structured fields into a clean prompt ready to paste into Google Flow or Flow Music. */
export function composeFlowPrompt(parts: FlowPromptParts): string {
  if (parts.mode === 'music') {
    const pieces = [parts.style, parts.motionAudio, parts.subject]
      .map((s) => s.trim())
      .filter(Boolean);
    const body = pieces.join(', ');
    if (!body) return '';
    return /loop/i.test(body) ? body : `${body}, instrumental only, seamless loop`;
  }

  const pieces = [parts.camera, parts.subject, parts.style, parts.motionAudio]
    .map(ensureSentence)
    .filter(Boolean);
  if (!pieces.length) return '';

  const joined = pieces.join(' ');
  const hasFormat = /\b(9:16|16:9|short|trailer)\b/i.test(joined);
  if (hasFormat) return joined;

  const formatTag = parts.aspect === '9:16'
    ? '9:16 vertical Short, 6-8s.'
    : '16:9 widescreen trailer, 6-8s.';
  return `${joined} ${formatTag}`;
}

function parseEnvFile(filePath: string): Record<string, string> {
  if (!existsSync(filePath)) return {};
  const out: Record<string, string> = {};
  const raw = readFileSync(filePath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (key) out[key] = val;
  }
  return out;
}

const GOOGLE_ENV_KEYS = ['VERTEX_API_KEY', 'GEMINI_API_KEY', 'VERTEX_BASE_URL', 'GEMINI_BASE_URL'] as const;

/** Resolve studio env from .env.llm, .env, process.env, and sibling ARAssistant/.env (for shared Google keys). */
export function loadStudioEnv(root: string): Record<string, string> {
  const fromLlm = parseEnvFile(join(root, '.env.llm'));
  const fromEnv = parseEnvFile(join(root, '.env'));
  const merged: Record<string, string> = { ...fromLlm, ...fromEnv };

  for (const [k, v] of Object.entries(process.env)) {
    if (typeof v === 'string' && v.length > 0) merged[k] = v;
  }

  if (!merged.VERTEX_API_KEY && !merged.GEMINI_API_KEY) {
    const candidates = [
      resolve(root, '../ARAssistant/.env'),
      '/Users/ara_server/ARA_ORG/ARAssistant/.env',
    ];
    for (const candidate of candidates) {
      if (!existsSync(candidate)) continue;
      const assistantEnv = parseEnvFile(candidate);
      for (const k of GOOGLE_ENV_KEYS) {
        if (!merged[k] && assistantEnv[k]) merged[k] = assistantEnv[k];
      }
      if (merged.VERTEX_API_KEY || merged.GEMINI_API_KEY) break;
    }
  }

  return merged;
}

/** Return available local Brain and Google model options without exposing secret keys. */
export function listFlowModels(root: string, envOverride?: Record<string, string>): FlowModelOption[] {
  const env = envOverride ?? loadStudioEnv(root);
  const brainUrl = (env.LLM_URL ?? '').trim();
  const brainModel = (env.LLM_MODEL ?? '').trim() || DEFAULT_BRAIN_MODEL;

  const hasVertex = Boolean((env.VERTEX_API_KEY ?? '').trim());
  const hasGemini = Boolean((env.GEMINI_API_KEY ?? '').trim());
  const googleAvailable = hasVertex || hasGemini;
  const googleHint = hasVertex
    ? 'Vertex AI Express'
    : hasGemini
      ? 'Gemini API'
      : 'Set VERTEX_API_KEY or GEMINI_API_KEY in .env.llm';

  return [
    {
      id: 'brain',
      provider: 'brain',
      model: brainModel,
      label: 'ARA Brain (Local Qwen4)',
      available: Boolean(brainUrl),
      hint: brainUrl || 'Set LLM_URL in .env.llm',
    },
    ...GOOGLE_MODELS.map((g) => ({
      id: `google:${g.model}`,
      provider: 'google' as const,
      model: g.model,
      label: g.label,
      available: googleAvailable,
      hint: googleHint,
    })),
  ];
}

function shotsPath(root: string): string {
  return join(root, 'studio', 'flow-shots.json');
}

export function readShots(root: string): FlowShot[] {
  const file = shotsPath(root);
  if (!existsSync(file)) return [];
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8')) as unknown;
    return Array.isArray(parsed) ? (parsed as FlowShot[]) : [];
  } catch {
    return [];
  }
}

function writeShots(root: string, shots: FlowShot[]): void {
  const dir = join(root, 'studio');
  mkdirSync(dir, { recursive: true });
  writeFileSync(shotsPath(root), `${JSON.stringify(shots, null, 2)}\n`, 'utf8');
}

function normalizeMode(v: unknown): FlowMode {
  return v === 'frames' || v === 'ingredients' || v === 'text' || v === 'music' ? v : 'frames';
}

function normalizeAspect(v: unknown): FlowAspect {
  return v === '16:9' ? '16:9' : '9:16';
}

function normalizeStatus(v: unknown): FlowShotStatus {
  return v === 'in_flow' || v === 'exported' ? v : 'draft';
}

export function saveShot(root: string, input: Partial<FlowShot>): FlowShot {
  const shots = readShots(root);
  const now = new Date().toISOString();
  const id = typeof input.id === 'string' && input.id.trim() ? input.id.trim() : randomUUID().slice(0, 8);
  const existingIdx = shots.findIndex((s) => s.id === id);
  const existing = existingIdx >= 0 ? shots[existingIdx] : undefined;

  const mode = normalizeMode(input.mode ?? existing?.mode);
  const aspect = normalizeAspect(input.aspect ?? existing?.aspect);
  const camera = String(input.camera ?? existing?.camera ?? '').trim();
  const subject = String(input.subject ?? existing?.subject ?? '').trim();
  const style = String(input.style ?? existing?.style ?? '').trim();
  const motionAudio = String(input.motionAudio ?? existing?.motionAudio ?? '').trim();
  const composed = composeFlowPrompt({ mode, aspect, camera, subject, style, motionAudio });

  const shot: FlowShot = {
    id,
    gameId: String(input.gameId ?? existing?.gameId ?? 'ara_world').trim() || 'ara_world',
    gameName: String(input.gameName ?? existing?.gameName ?? 'ARA Game').trim() || 'ARA Game',
    title: String(input.title ?? existing?.title ?? 'Untitled Shot').trim() || 'Untitled Shot',
    mode,
    aspect,
    camera,
    subject,
    style,
    motionAudio,
    prompt: composed || String(input.prompt ?? existing?.prompt ?? '').trim(),
    ...(input.musicPrompt || existing?.musicPrompt ? { musicPrompt: String(input.musicPrompt ?? existing?.musicPrompt).trim() } : {}),
    ...(input.notes || existing?.notes ? { notes: String(input.notes ?? existing?.notes).trim() } : {}),
    status: normalizeStatus(input.status ?? existing?.status),
    ...(input.provider || existing?.provider ? { provider: (input.provider ?? existing?.provider) as FlowProvider } : {}),
    ...(input.model || existing?.model ? { model: String(input.model ?? existing?.model).trim() } : {}),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };

  if (existingIdx >= 0) {
    shots[existingIdx] = shot;
  } else {
    shots.unshift(shot);
  }
  writeShots(root, shots);
  return shot;
}

export function deleteShot(root: string, id: string): boolean {
  const shots = readShots(root);
  const next = shots.filter((s) => s.id !== id);
  if (next.length === shots.length) return false;
  writeShots(root, next);
  return true;
}

function assetsDir(root: string): string {
  return join(root, 'studio', 'flow-frames');
}

export function isSafeFilename(name: string): boolean {
  return /^[a-zA-Z0-9._-]+$/.test(name) && !name.includes('..');
}

function normalizeAssetKind(v: unknown): FlowAssetKind {
  return v === 'start' || v === 'end' || v === 'clip' ? v : 'still';
}

function mimeForFilename(filename: string): string {
  return filename.toLowerCase().endsWith('.webm') ? 'video/webm' : 'image/png';
}

export function listAssets(root: string, gameId?: string): FlowAsset[] {
  const dir = assetsDir(root);
  if (!existsSync(dir)) return [];
  const entries = readdirSync(dir);
  const assets: FlowAsset[] = [];

  for (const filename of entries) {
    if (!isSafeFilename(filename)) continue;
    const m = /^([a-z0-9_-]+)--(start|end|still|clip)--([0-9TZ-]+)\.(png|webm)$/i.exec(filename);
    if (!m) continue;
    const [, parsedGameId, parsedKind] = m;
    if (gameId && parsedGameId !== gameId) continue;
    const st = statSync(join(dir, filename));
    assets.push({
      id: filename,
      gameId: parsedGameId,
      kind: normalizeAssetKind(parsedKind),
      filename,
      url: `__studio/flow/assets/${encodeURIComponent(filename)}`,
      mimeType: mimeForFilename(filename),
      kb: Math.max(1, Math.round(st.size / 1024)),
      createdAt: st.mtime.toISOString(),
    });
  }

  return assets.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.filename.localeCompare(a.filename));
}

export function saveAsset(
  root: string,
  input: { gameId: string; kind: FlowAssetKind; mimeType: string; base64: string },
): FlowAsset {
  const dir = assetsDir(root);
  mkdirSync(dir, { recursive: true });

  const safeGameId = String(input.gameId || 'game')
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '_') || 'game';
  const kind = normalizeAssetKind(input.kind);
  const isWebm = String(input.mimeType).toLowerCase().includes('webm');
  const ext = isWebm ? 'webm' : 'png';
  const mimeType = isWebm ? 'video/webm' : 'image/png';
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const filename = `${safeGameId}--${kind}--${stamp}.${ext}`;

  const rawBase64 = String(input.base64 ?? '').replace(/^data:[^;]+;base64,/, '');
  const buffer = Buffer.from(rawBase64, 'base64');
  if (!buffer.length) throw new Error('Captured asset is empty.');

  const filePath = join(dir, filename);
  writeFileSync(filePath, buffer);
  const st = statSync(filePath);
  return {
    id: filename,
    gameId: safeGameId,
    kind,
    filename,
    url: `__studio/flow/assets/${encodeURIComponent(filename)}`,
    mimeType,
    kb: Math.max(1, Math.round(st.size / 1024)),
    createdAt: st.mtime.toISOString(),
  };
}

export function readAssetFile(root: string, filename: string): { buffer: Buffer; mimeType: string } | null {
  if (!isSafeFilename(filename)) return null;
  const filePath = join(assetsDir(root), filename);
  if (!existsSync(filePath)) return null;
  return { buffer: readFileSync(filePath), mimeType: mimeForFilename(filename) };
}

export function deleteAsset(root: string, filename: string): boolean {
  if (!isSafeFilename(filename)) return false;
  const filePath = join(assetsDir(root), filename);
  if (!existsSync(filePath)) return false;
  unlinkSync(filePath);
  return true;
}

function buildDraftPrompts(req: FlowDraftRequest): { systemPrompt: string; userPrompt: string } {
  const systemPrompt = [
    'You are a concise creative director for ARA Makes, a kid-safe indie game studio.',
    'Generate a single focused Google Flow (Veo) or Flow Music shot prompt.',
    'Rules:',
    '- Return STRICT JSON ONLY (no markdown prose outside JSON) with keys: title, camera, subject, style, motionAudio, musicPrompt, notes.',
    '- Keep every video shot to ONE clear 6-8 second action.',
    '- Kid-friendly, bright, tactile indie game aesthetic; never include real people, full names, schools, or home addresses.',
    '- For music mode, set camera to "", put instrumentation/tempo/mood in style and motionAudio, and put loop feel in subject.',
  ].join('\n');

  const userPrompt = [
    `Game: ${req.gameName} (${req.gameId})`,
    req.tagline ? `Tagline: ${req.tagline}` : '',
    `Mode: ${req.mode}`,
    `Aspect: ${req.aspect}`,
    req.idea?.trim() ? `Idea / beat: ${req.idea.trim()}` : 'Idea / beat: Pick a fun, eye-catching gameplay hook.',
  ]
    .filter(Boolean)
    .join('\n');

  return { systemPrompt, userPrompt };
}

function parseDraftObject(rawText: string, req: FlowDraftRequest): FlowDraftResult['draft'] {
  const parsed = parseJson(rawText, 'object') as Record<string, unknown> | null;
  if (!parsed) {
    const cleaned = clean(rawText).trim();
    throw new Error(`Model did not return valid JSON (${cleaned.slice(0, 120) || 'empty response'})`);
  }

  return {
    title: String(parsed.title ?? req.idea ?? `${req.gameName} Shot`).trim() || `${req.gameName} Shot`,
    camera: String(parsed.camera ?? '').trim(),
    subject: String(parsed.subject ?? '').trim(),
    style: String(parsed.style ?? '').trim(),
    motionAudio: String(parsed.motionAudio ?? '').trim(),
    ...(parsed.musicPrompt ? { musicPrompt: String(parsed.musicPrompt).trim() } : {}),
    ...(parsed.notes ? { notes: String(parsed.notes).trim() } : {}),
  };
}

/** Ask Local ARA Brain or Google Gemini/Vertex to draft a 4-part Flow prompt. */
export async function draftFlowPrompt(
  root: string,
  req: FlowDraftRequest,
  fetchImpl: typeof fetch = fetch,
  envOverride?: Record<string, string>,
): Promise<FlowDraftResult> {
  const env = envOverride ?? loadStudioEnv(root);
  const { systemPrompt, userPrompt } = buildDraftPrompts(req);

  if (req.modelId === 'brain') {
    const baseUrl = (env.LLM_URL ?? '').trim().replace(/\/$/, '');
    if (!baseUrl) throw new Error('ARA Brain is not configured (set LLM_URL in .env.llm).');
    const model = (env.LLM_MODEL ?? '').trim() || DEFAULT_BRAIN_MODEL;

    const res = await fetchImpl(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(env.LLM_API_KEY ? { Authorization: `Bearer ${env.LLM_API_KEY}` } : {}),
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        temperature: 0.7,
        max_tokens: 4096,
      }),
    });
    if (!res.ok) throw new Error(`ARA Brain HTTP ${res.status}: ${(await res.text().catch(() => '')).slice(0, 180)}`);

    const body = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const content = String(body.choices?.[0]?.message?.content ?? '');
    const draft = parseDraftObject(content, req);
    return {
      draft,
      prompt: composeFlowPrompt({ mode: req.mode, aspect: req.aspect, ...draft }),
      provider: 'brain',
      model,
    };
  }

  if (req.modelId.startsWith('google:')) {
    const model = req.modelId.slice('google:'.length).trim();
    if (!model) throw new Error('Missing Google model name.');

    const vertexKey = (env.VERTEX_API_KEY ?? '').trim();
    const geminiKey = (env.GEMINI_API_KEY ?? '').trim();
    const apiKey = vertexKey || geminiKey;
    if (!apiKey) throw new Error('Google model requires VERTEX_API_KEY or GEMINI_API_KEY.');

    const baseUrl = vertexKey
      ? (env.VERTEX_BASE_URL ?? DEFAULT_VERTEX_BASE).trim().replace(/\/$/, '')
      : (env.GEMINI_BASE_URL ?? DEFAULT_GEMINI_BASE).trim().replace(/\/$/, '').replace(/\/openai$/, '/models');

    const url = `${baseUrl}/${encodeURIComponent(model)}:generateContent`;
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        generationConfig: { temperature: 0.7, maxOutputTokens: 2048 },
      }),
    });
    if (!res.ok) throw new Error(`Google HTTP ${res.status}: ${(await res.text().catch(() => '')).slice(0, 180)}`);

    const body = (await res.json()) as {
      candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[];
      promptFeedback?: { blockReason?: string };
    };
    if (body.promptFeedback?.blockReason) {
      throw new Error(`Google blocked the request (${body.promptFeedback.blockReason}).`);
    }
    const text = (body.candidates?.[0]?.content?.parts ?? [])
      .filter((p) => p.text && !p.thought)
      .map((p) => p.text)
      .join('')
      .trim();

    const draft = parseDraftObject(text, req);
    return {
      draft,
      prompt: composeFlowPrompt({ mode: req.mode, aspect: req.aspect, ...draft }),
      provider: 'google',
      model,
    };
  }

  throw new Error(`Unsupported model selection: ${req.modelId}`);
}
