// Flow & Veo Studio UI for the local-only Studio column.
// Lets you compose 4-part Google Flow / Flow Music prompts with Local ARA Brain or Google Gemini/Vertex,
// copy & jump straight into Google Flow, and track saved shots in studio/flow-shots.json.
import { el, readOpen, studioBox, subhead } from './box.ts';

export type FlowMode = 'frames' | 'ingredients' | 'text' | 'music';
export type FlowAspect = '9:16' | '16:9';
export type FlowShotStatus = 'draft' | 'in_flow' | 'exported';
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

export type FlowModelOption = {
  id: string;
  provider: 'brain' | 'google';
  model: string;
  label: string;
  available: boolean;
  hint?: string;
};

export type FlowPreset = {
  gameId: string;
  title: string;
  mode: FlowMode;
  aspect: FlowAspect;
  camera: string;
  subject: string;
  style: string;
  motionAudio: string;
  musicPrompt?: string;
};

export type FlowShot = {
  id: string;
  gameId: string;
  gameName: string;
  title: string;
  mode: FlowMode;
  aspect: FlowAspect;
  camera: string;
  subject: string;
  style: string;
  motionAudio: string;
  prompt: string;
  musicPrompt?: string;
  notes?: string;
  status: FlowShotStatus;
  provider?: 'brain' | 'google';
  model?: string;
  createdAt: string;
  updatedAt: string;
};

export type FlowInit = {
  models: FlowModelOption[];
  presets: FlowPreset[];
  shots: FlowShot[];
};

export type HubGame = {
  id: string;
  name: string;
  tagline?: string;
};

const GOOGLE_FLOW_URL = 'https://labs.google/fx/tools/flow';

const MODE_LABELS: Record<FlowMode, string> = {
  frames: 'Frames to Video',
  ingredients: 'Ingredients to Video',
  text: 'Text to Video',
  music: 'Flow Music',
};

const STATUS_LABELS: Record<FlowShotStatus, string> = {
  draft: 'Draft',
  in_flow: 'In Flow',
  exported: 'Exported',
};

const NEXT_STATUS: Record<FlowShotStatus, FlowShotStatus> = {
  draft: 'in_flow',
  in_flow: 'exported',
  exported: 'draft',
};

export const fetchFlowInit = (): Promise<FlowInit> =>
  fetch('__studio/flow/init', { cache: 'no-store' }).then((r) => {
    if (!r.ok) throw new Error('flow studio unavailable');
    return r.json() as Promise<FlowInit>;
  });

function ensureSentence(text: string): string {
  const t = text.trim();
  if (!t) return '';
  return /[.!?]$/.test(t) ? t : `${t}.`;
}

function composePrompt(mode: FlowMode, aspect: FlowAspect, camera: string, subject: string, style: string, motionAudio: string): string {
  if (mode === 'music') {
    const body = [style, motionAudio, subject].map((s) => s.trim()).filter(Boolean).join(', ');
    if (!body) return '';
    return /loop/i.test(body) ? body : `${body}, instrumental only, seamless loop`;
  }
  const joined = [camera, subject, style, motionAudio].map(ensureSentence).filter(Boolean).join(' ');
  if (!joined) return '';
  if (/\b(9:16|16:9|short|trailer)\b/i.test(joined)) return joined;
  return `${joined} ${aspect === '9:16' ? '9:16 vertical Short, 6-8s.' : '16:9 widescreen trailer, 6-8s.'}`;
}

function buildGameChoices(games: HubGame[]): HubGame[] {
  const list = [...games];
  if (!list.some((g) => g.id === 'armored_tactics')) {
    list.push({ id: 'armored_tactics', name: 'Armored Tactics', tagline: 'Tactical hex-grid mech combat.' });
  }
  return list;
}

async function copyText(text: string, btn?: HTMLButtonElement): Promise<void> {
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    if (btn) {
      const prev = btn.textContent ?? '';
      btn.textContent = 'Copied ✓';
      setTimeout(() => { btn.textContent = prev; }, 1400);
    }
  } catch {
    /* clipboard may be blocked in non-HTTPS contexts */
  }
}

const CAPTURABLE_GAMES = new Set([
  'particle_sandbox',
  'ara_world',
  'ara_driving',
  'cat_crates',
  'nail_paint_diy',
  'armored_tactics',
]);

function findLargestCanvas(iframe: HTMLIFrameElement): HTMLCanvasElement | null {
  const doc = iframe.contentDocument;
  if (!doc) return null;
  const canvases = Array.from(doc.querySelectorAll('canvas'));
  if (!canvases.length) return null;
  return canvases.sort((a, b) => (b.clientWidth * b.clientHeight) - (a.clientWidth * a.clientHeight))[0] ?? null;
}

function isBlankPng(dataUrl: string): boolean {
  return !dataUrl || dataUrl === 'data:,' || dataUrl.length < 200;
}

async function captureCanvasPng(iframe: HTMLIFrameElement): Promise<string> {
  const canvas = findLargestCanvas(iframe);
  if (!canvas) throw new Error('No <canvas> found inside the game yet — let it finish loading.');

  await new Promise<void>((r) => requestAnimationFrame(() => r()));
  const direct = canvas.toDataURL('image/png');
  if (!isBlankPng(direct)) return direct;

  // Fallback for WebGL canvases with preserveDrawingBuffer: false
  const stream = canvas.captureStream(30);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.srcObject = stream;
  await video.play();
  await new Promise<void>((r) => requestAnimationFrame(() => r()));

  const offscreen = document.createElement('canvas');
  offscreen.width = video.videoWidth || canvas.width || 720;
  offscreen.height = video.videoHeight || canvas.height || 1280;
  const ctx = offscreen.getContext('2d');
  if (ctx) ctx.drawImage(video, 0, 0, offscreen.width, offscreen.height);
  stream.getTracks().forEach((t) => t.stop());
  video.srcObject = null;

  const fallback = offscreen.toDataURL('image/png');
  if (isBlankPng(fallback)) throw new Error('Captured frame was empty.');
  return fallback;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('Failed to encode clip'));
    reader.readAsDataURL(blob);
  });
}

export function flowBox(init: FlowInit, games: HubGame[], openNames = readOpen()): HTMLDetailsElement {
  const box = studioBox(
    { name: 'Flow & Veo Studio', note: 'Google Flow prompts · ARA Brain + Gemini', accent: '#00f0ff' },
    openNames,
  );
  box.classList.add('flow-studio');

  const gameList = buildGameChoices(games);
  let shots = [...init.shots];
  let activeShotId: string | undefined;

  const form = el('div', 'flow-form');

  // Row 1: Game, Mode, Aspect
  const rowTop = el('div', 'flow-grid');

  const gameSel = el('select', 'flow-input');
  gameSel.setAttribute('aria-label', 'Game');
  for (const g of gameList) {
    const opt = el('option', '', g.name);
    opt.value = g.id;
    gameSel.appendChild(opt);
  }

  const modeSel = el('select', 'flow-input');
  modeSel.setAttribute('aria-label', 'Flow mode');
  for (const [val, label] of Object.entries(MODE_LABELS)) {
    const opt = el('option', '', label);
    opt.value = val;
    modeSel.appendChild(opt);
  }

  const aspectSel = el('select', 'flow-input');
  aspectSel.setAttribute('aria-label', 'Aspect ratio');
  for (const [val, label] of [['9:16', '9:16 Short'], ['16:9', '16:9 Trailer']] as const) {
    const opt = el('option', '', label);
    opt.value = val;
    aspectSel.appendChild(opt);
  }

  rowTop.append(gameSel, modeSel, aspectSel);
  form.appendChild(rowTop);

  // Row 2: Model selector + Idea input + Draft / Preset buttons
  const modelSel = el('select', 'flow-input');
  modelSel.setAttribute('aria-label', 'AI model');
  for (const m of init.models) {
    const opt = el('option', '', m.available ? m.label : `${m.label} (no key)`);
    opt.value = m.id;
    opt.disabled = !m.available;
    if (m.hint) opt.title = m.hint;
    modelSel.appendChild(opt);
  }
  const firstAvailable = init.models.find((m) => m.available);
  if (firstAvailable) modelSel.value = firstAvailable.id;

  const ideaInput = el('input', 'flow-input');
  ideaInput.type = 'text';
  ideaInput.placeholder = 'Optional beat / idea (e.g. "Cat peeks out of wobbling crate")';

  const aiRow = el('div', 'flow-actions');
  const draftBtn = el('button', 'flow-btn primary', 'Draft with AI');
  draftBtn.type = 'button';
  draftBtn.disabled = !firstAvailable;
  const presetBtn = el('button', 'flow-btn', 'Load Preset');
  presetBtn.type = 'button';
  aiRow.append(draftBtn, presetBtn);

  form.append(modelSel, ideaInput, aiRow);

  const statusLine = el('p', 'flow-status');
  statusLine.hidden = true;
  form.appendChild(statusLine);

  // 4-part prompt fields
  const makeField = (label: string, placeholder: string, rows = 2) => {
    const wrap = el('label', 'flow-field');
    wrap.appendChild(el('span', 'flow-label', label));
    const ta = el('textarea', 'flow-textarea');
    ta.rows = rows;
    ta.placeholder = placeholder;
    wrap.appendChild(ta);
    return { wrap, ta };
  };

  const titleInput = el('input', 'flow-input');
  titleInput.type = 'text';
  titleInput.placeholder = 'Shot title (e.g. "Tabby Crate Peek")';
  form.appendChild(titleInput);

  const fCamera = makeField('Camera move', 'e.g. Smooth slow dolly-in at eye level');
  const fSubject = makeField('Subject & single action', 'e.g. Curious tabby cat peeks out of a wobbling wooden crate');
  const fStyle = makeField('Style & lighting', 'e.g. Sunlit living room, warm cozy indie puzzle look');
  const fMotion = makeField('Motion & audio feel', 'e.g. Soft wooden clack, happy purr, bouncy 60fps');
  form.append(fCamera.wrap, fSubject.wrap, fStyle.wrap, fMotion.wrap);

  // Live preview
  const previewWrap = el('div', 'flow-field');
  previewWrap.appendChild(el('span', 'flow-label', 'Composed Flow Prompt'));
  const previewBox = el('pre', 'flow-preview', 'Fill in the fields above or click Load Preset / Draft with AI.');
  previewWrap.appendChild(previewBox);
  form.appendChild(previewWrap);

  const syncPreview = () => {
    const mode = modeSel.value as FlowMode;
    const aspect = aspectSel.value as FlowAspect;
    const text = composePrompt(mode, aspect, fCamera.ta.value, fSubject.ta.value, fStyle.ta.value, fMotion.ta.value);
    previewBox.textContent = text || 'Fill in the fields above or click Load Preset / Draft with AI.';
    return text;
  };

  for (const input of [modeSel, aspectSel, fCamera.ta, fSubject.ta, fStyle.ta, fMotion.ta]) {
    input.addEventListener('input', syncPreview);
    input.addEventListener('change', syncPreview);
  }

  // Action row
  const actRow = el('div', 'flow-actions');
  const copyBtn = el('button', 'flow-btn', 'Copy Prompt');
  copyBtn.type = 'button';
  const openBtn = el('button', 'flow-btn primary', 'Copy + Open Flow ↗');
  openBtn.type = 'button';
  const saveBtn = el('button', 'flow-btn', 'Save Shot');
  saveBtn.type = 'button';
  actRow.append(copyBtn, openBtn, saveBtn);
  form.appendChild(actRow);

  box.appendChild(form);

  // Game Capture Stage section
  const stageToggleRow = el('div', 'flow-actions');
  const toggleStageBtn = el('button', 'flow-btn', '📸 Capture from Game');
  toggleStageBtn.type = 'button';
  const autoCaptureBtn = el('button', 'flow-btn primary', '🤖 Auto-Capture');
  autoCaptureBtn.type = 'button';
  stageToggleRow.append(toggleStageBtn, autoCaptureBtn);
  box.appendChild(stageToggleRow);

  const stageWrap = el('div', 'flow-stage-wrap');
  stageWrap.hidden = true;

  const stageFrameBox = el('div', 'flow-stage is-portrait');
  const stageIframe = el('iframe', 'flow-iframe');
  stageIframe.title = 'ARA Game Capture Stage';
  stageFrameBox.appendChild(stageIframe);

  const stageControls = el('div', 'flow-actions');
  const grabStartBtn = el('button', 'flow-btn', '📸 Grab Start');
  grabStartBtn.type = 'button';
  const grabEndBtn = el('button', 'flow-btn', '📸 Grab End');
  grabEndBtn.type = 'button';
  const recordBtn = el('button', 'flow-btn primary', '⏺️ Record 7s');
  recordBtn.type = 'button';
  const reloadBtn = el('button', 'flow-btn', '↻ Reload');
  reloadBtn.type = 'button';
  stageControls.append(grabStartBtn, grabEndBtn, recordBtn, reloadBtn);

  const stageNote = el('p', 'flow-status');
  stageNote.hidden = true;

  stageWrap.append(stageFrameBox, stageControls, stageNote);
  box.appendChild(stageWrap);

  const assetsHead = subhead('Captured frames & clips');
  const assetsTray = el('div', 'flow-assets');
  box.append(assetsHead, assetsTray);

  // Saved shots section
  const shotsHead = subhead('Saved shots');
  const shotsList = el('div', 'flow-shots');
  box.append(shotsHead, shotsList);

  const setStatus = (msg: string, isError = false) => {
    statusLine.textContent = msg;
    statusLine.classList.toggle('error', isError);
    statusLine.hidden = !msg;
  };

  const setStageStatus = (msg: string, isError = false) => {
    stageNote.textContent = msg;
    stageNote.classList.toggle('error', isError);
    stageNote.hidden = !msg;
  };

  let assets: FlowAsset[] = [];

  const renderAssets = () => {
    assetsTray.replaceChildren();
    if (!assets.length) {
      assetsTray.appendChild(el('p', 'line', 'No captured frames or clips yet. Open Capture from Game to grab stills.'));
      return;
    }
    for (const a of assets) {
      const card = el('div', 'flow-asset');
      if (a.mimeType.startsWith('video/')) {
        const vid = el('video', 'flow-asset-media');
        vid.src = a.url;
        vid.controls = true;
        vid.muted = true;
        vid.loop = true;
        vid.playsInline = true;
        card.appendChild(vid);
      } else {
        const img = el('img', 'flow-asset-media');
        img.src = a.url;
        img.alt = a.filename;
        card.appendChild(img);
      }
      const meta = el('div', 'flow-asset-meta');
      const badgeLabel = a.kind === 'start' ? 'START' : a.kind === 'end' ? 'END' : a.kind === 'clip' ? 'CLIP' : 'STILL';
      meta.append(
        el('span', `flow-pill kind-${a.kind}`, badgeLabel),
        el('span', 'flow-pill', `${a.gameId} · ${a.kb} KB`),
      );
      const row = el('div', 'flow-shot-btns');
      const dl = el('a', 'flow-mini', 'Download');
      dl.href = a.url;
      dl.download = a.filename;
      const del = el('button', 'flow-mini danger', '×');
      del.type = 'button';
      del.title = 'Delete asset';
      del.addEventListener('click', async () => {
        const res = await fetch(`__studio/flow/assets?filename=${encodeURIComponent(a.filename)}`, { method: 'DELETE' });
        const data = (await res.json()) as { ok?: boolean; assets?: FlowAsset[] };
        if (data.ok && data.assets) { assets = data.assets; renderAssets(); }
      });
      row.append(dl, del);
      card.append(meta, row);
      assetsTray.appendChild(card);
    }
  };

  const refreshAssets = async () => {
    try {
      const res = await fetch('__studio/flow/assets', { cache: 'no-store' });
      const data = (await res.json()) as { ok?: boolean; assets?: FlowAsset[] };
      if (data.ok && data.assets) { assets = data.assets; renderAssets(); }
    } catch {
      /* ignore */
    }
  };

  const syncStageFrame = (forceReload = false) => {
    stageFrameBox.classList.toggle('is-portrait', aspectSel.value === '9:16');
    stageFrameBox.classList.toggle('is-landscape', aspectSel.value === '16:9');
    if (stageWrap.hidden) return;
    const gid = gameSel.value;
    if (!CAPTURABLE_GAMES.has(gid)) {
      stageIframe.removeAttribute('src');
      setStageStatus(`"${gid}" is not hosted on GitHub Pages for capture yet.`, true);
      return;
    }
    const target = `__studio/game/${encodeURIComponent(gid)}/`;
    if (forceReload || stageIframe.dataset.gameId !== gid) {
      stageIframe.dataset.gameId = gid;
      stageIframe.src = target;
      setStageStatus(`Loading ${gid}…`);
    }
  };

  stageIframe.addEventListener('load', () => {
    if (!stageWrap.hidden && stageIframe.dataset.gameId) {
      setStageStatus(`Playing ${stageIframe.dataset.gameId} live — frame your shot, then grab Start/End or Record 7s.`);
    }
  });

  toggleStageBtn.addEventListener('click', () => {
    stageWrap.hidden = !stageWrap.hidden;
    toggleStageBtn.textContent = stageWrap.hidden ? '📸 Capture from Game' : 'Hide Game Stage';
    if (!stageWrap.hidden) syncStageFrame(false);
  });

  autoCaptureBtn.addEventListener('click', async () => {
    autoCaptureBtn.disabled = true;
    const prev = autoCaptureBtn.textContent ?? '🤖 Auto-Capture';
    autoCaptureBtn.textContent = 'Auto-capturing…';
    setStageStatus(`Launching headless browser for ${gameSel.value}…`);
    stageNote.hidden = false;
    stageWrap.hidden = false;
    toggleStageBtn.textContent = 'Hide Game Stage';
    syncStageFrame(false);
    try {
      const res = await fetch('__studio/flow/capture', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          gameId: gameSel.value,
          aspect: aspectSel.value,
          durationSec: 5,
          recordVideo: true,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; assets?: FlowAsset[]; error?: string };
      if (!res.ok || !data.ok || !data.assets) throw new Error(data.error ?? `HTTP ${res.status}`);
      assets = data.assets;
      renderAssets();
      setStageStatus('Auto-captured Start, End & 5s Clip.');
    } catch (e) {
      setStageStatus((e as Error).message, true);
    } finally {
      autoCaptureBtn.disabled = false;
      autoCaptureBtn.textContent = prev;
    }
  });

  reloadBtn.addEventListener('click', () => syncStageFrame(true));
  gameSel.addEventListener('change', () => syncStageFrame(false));
  aspectSel.addEventListener('change', () => syncStageFrame(false));

  const uploadGrab = async (kind: 'start' | 'end', btn: HTMLButtonElement) => {
    btn.disabled = true;
    const prev = btn.textContent ?? '';
    btn.textContent = 'Grabbing…';
    try {
      const dataUrl = await captureCanvasPng(stageIframe);
      const res = await fetch('__studio/flow/assets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ gameId: gameSel.value, kind, mimeType: 'image/png', base64: dataUrl }),
      });
      const data = (await res.json()) as { ok?: boolean; assets?: FlowAsset[]; error?: string };
      if (!res.ok || !data.ok || !data.assets) throw new Error(data.error ?? `HTTP ${res.status}`);
      assets = data.assets;
      renderAssets();
      setStageStatus(`Saved ${kind.toUpperCase()} frame to studio/flow-frames/.`);
    } catch (e) {
      setStageStatus((e as Error).message, true);
    } finally {
      btn.disabled = false;
      btn.textContent = prev;
    }
  };

  grabStartBtn.addEventListener('click', () => void uploadGrab('start', grabStartBtn));
  grabEndBtn.addEventListener('click', () => void uploadGrab('end', grabEndBtn));

  let activeRecorder: { stop: () => void } | null = null;
  recordBtn.addEventListener('click', () => {
    if (activeRecorder) {
      activeRecorder.stop();
      return;
    }
    const canvas = findLargestCanvas(stageIframe);
    if (!canvas) {
      setStageStatus('No <canvas> found inside the game yet — let it finish loading.', true);
      return;
    }
    if (typeof MediaRecorder === 'undefined') {
      setStageStatus('MediaRecorder is not supported in this browser.', true);
      return;
    }

    const stream = canvas.captureStream(30);
    const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
      ? 'video/webm;codecs=vp9'
      : 'video/webm';
    const recorder = new MediaRecorder(stream, { mimeType });
    const chunks: BlobPart[] = [];
    let left = 7;
    recordBtn.textContent = `⏹️ Stop (${left}s)`;
    setStageStatus('Recording 7s gameplay clip…');

    const tick = setInterval(() => {
      left -= 1;
      if (left > 0) recordBtn.textContent = `⏹️ Stop (${left}s)`;
    }, 1000);

    const stopAll = () => {
      clearInterval(tick);
      clearTimeout(autoStop);
      if (recorder.state !== 'inactive') recorder.stop();
      stream.getTracks().forEach((t) => t.stop());
      activeRecorder = null;
    };

    const autoStop = setTimeout(stopAll, 7000);
    activeRecorder = { stop: stopAll };

    recorder.ondataavailable = (ev) => { if (ev.data.size > 0) chunks.push(ev.data); };
    recorder.onstop = () => {
      recordBtn.disabled = true;
      recordBtn.textContent = 'Saving…';
      void (async () => {
        try {
          const blob = new Blob(chunks, { type: 'video/webm' });
          const base64 = await blobToBase64(blob);
          const res = await fetch('__studio/flow/assets', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ gameId: gameSel.value, kind: 'clip', mimeType: 'video/webm', base64 }),
          });
          const data = (await res.json()) as { ok?: boolean; assets?: FlowAsset[]; error?: string };
          if (!res.ok || !data.ok || !data.assets) throw new Error(data.error ?? `HTTP ${res.status}`);
          assets = data.assets;
          renderAssets();
          setStageStatus('Saved 7s gameplay clip to studio/flow-frames/.');
        } catch (e) {
          setStageStatus((e as Error).message, true);
        } finally {
          recordBtn.disabled = false;
          recordBtn.textContent = '⏺️ Record 7s';
        }
      })();
    };

    recorder.start(250);
  });

  const loadPreset = () => {
    const gid = gameSel.value;
    const preset = init.presets.find((p) => p.gameId === gid) ?? init.presets[0];
    if (!preset) return;
    activeShotId = undefined;
    titleInput.value = preset.title;
    if (modeSel.value === 'music' && preset.musicPrompt) {
      fCamera.ta.value = '';
      fSubject.ta.value = preset.musicPrompt;
      fStyle.ta.value = '';
      fMotion.ta.value = '';
    } else {
      modeSel.value = preset.mode;
      aspectSel.value = preset.aspect;
      fCamera.ta.value = preset.camera;
      fSubject.ta.value = preset.subject;
      fStyle.ta.value = preset.style;
      fMotion.ta.value = preset.motionAudio;
    }
    setStatus('');
    syncPreview();
  };

  presetBtn.addEventListener('click', loadPreset);

  draftBtn.addEventListener('click', async () => {
    const game = gameList.find((g) => g.id === gameSel.value);
    draftBtn.disabled = true;
    const prevLabel = draftBtn.textContent ?? 'Draft with AI';
    draftBtn.textContent = 'Drafting…';
    setStatus('');
    try {
      const res = await fetch('__studio/flow/draft', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          gameId: gameSel.value,
          gameName: game?.name ?? gameSel.value,
          tagline: game?.tagline,
          mode: modeSel.value,
          aspect: aspectSel.value,
          idea: ideaInput.value,
          modelId: modelSel.value,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        draft?: { title: string; camera: string; subject: string; style: string; motionAudio: string };
      };
      if (!res.ok || !data.ok || !data.draft) throw new Error(data.error ?? `HTTP ${res.status}`);
      activeShotId = undefined;
      titleInput.value = data.draft.title;
      fCamera.ta.value = data.draft.camera;
      fSubject.ta.value = data.draft.subject;
      fStyle.ta.value = data.draft.style;
      fMotion.ta.value = data.draft.motionAudio;
      syncPreview();
      setStatus(`Draft ready (${modelSel.selectedOptions[0]?.textContent ?? modelSel.value}).`);
    } catch (e) {
      setStatus((e as Error).message, true);
    } finally {
      draftBtn.disabled = false;
      draftBtn.textContent = prevLabel;
    }
  });

  copyBtn.addEventListener('click', () => void copyText(syncPreview(), copyBtn));
  openBtn.addEventListener('click', async () => {
    await copyText(syncPreview(), openBtn);
    window.open(GOOGLE_FLOW_URL, '_blank', 'noopener');
  });

  const renderShots = () => {
    shotsList.replaceChildren();
    if (!shots.length) {
      shotsList.appendChild(el('p', 'line', 'No saved shots yet. Draft or load a preset, then click Save Shot.'));
      return;
    }
    for (const s of shots) {
      const card = el('div', 'flow-shot');
      const top = el('div', 'flow-shot-top');
      top.append(
        el('b', 'flow-shot-title', s.title),
        el('span', 'flow-pill', `${s.gameName} · ${s.aspect}`),
      );

      const statusBtn = el('button', `flow-pill status-${s.status}`, STATUS_LABELS[s.status]);
      statusBtn.type = 'button';
      statusBtn.title = 'Click to advance status';
      statusBtn.addEventListener('click', async () => {
        const res = await fetch('__studio/flow/shots', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: s.id, status: NEXT_STATUS[s.status] }),
        });
        const data = (await res.json()) as { ok?: boolean; shots?: FlowShot[] };
        if (data.ok && data.shots) { shots = data.shots; renderShots(); }
      });

      const loadBtn = el('button', 'flow-mini', 'Load');
      loadBtn.type = 'button';
      loadBtn.addEventListener('click', () => {
        activeShotId = s.id;
        gameSel.value = s.gameId;
        modeSel.value = s.mode;
        aspectSel.value = s.aspect;
        titleInput.value = s.title;
        fCamera.ta.value = s.camera;
        fSubject.ta.value = s.subject;
        fStyle.ta.value = s.style;
        fMotion.ta.value = s.motionAudio;
        syncPreview();
      });

      const cpyBtn = el('button', 'flow-mini', 'Copy');
      cpyBtn.type = 'button';
      cpyBtn.addEventListener('click', () => void copyText(s.prompt, cpyBtn));

      const delBtn = el('button', 'flow-mini danger', '×');
      delBtn.type = 'button';
      delBtn.title = 'Delete shot';
      delBtn.addEventListener('click', async () => {
        const res = await fetch(`__studio/flow/shots?id=${encodeURIComponent(s.id)}`, { method: 'DELETE' });
        const data = (await res.json()) as { ok?: boolean; shots?: FlowShot[] };
        if (data.ok && data.shots) { shots = data.shots; renderShots(); }
      });

      const btns = el('div', 'flow-shot-btns');
      btns.append(statusBtn, loadBtn, cpyBtn, delBtn);

      card.append(top, el('p', 'flow-shot-prompt', s.prompt), btns);
      shotsList.appendChild(card);
    }
  };

  saveBtn.addEventListener('click', async () => {
    const prompt = syncPreview();
    if (!prompt) { setStatus('Add prompt details before saving.', true); return; }
    const game = gameList.find((g) => g.id === gameSel.value);
    const chosen = init.models.find((m) => m.id === modelSel.value);
    saveBtn.disabled = true;
    try {
      const res = await fetch('__studio/flow/shots', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(activeShotId ? { id: activeShotId } : {}),
          gameId: gameSel.value,
          gameName: game?.name ?? gameSel.value,
          title: titleInput.value.trim() || `${game?.name ?? 'Game'} Shot`,
          mode: modeSel.value,
          aspect: aspectSel.value,
          camera: fCamera.ta.value,
          subject: fSubject.ta.value,
          style: fStyle.ta.value,
          motionAudio: fMotion.ta.value,
          provider: chosen?.provider,
          model: chosen?.model,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; shot?: FlowShot; shots?: FlowShot[]; error?: string };
      if (!res.ok || !data.ok || !data.shots) throw new Error(data.error ?? `HTTP ${res.status}`);
      shots = data.shots;
      activeShotId = data.shot?.id;
      renderShots();
      setStatus('Shot saved to studio/flow-shots.json.');
    } catch (e) {
      setStatus((e as Error).message, true);
    } finally {
      saveBtn.disabled = false;
    }
  });

  // Load initial preset for the first game if fields are empty, then render shots and captured assets
  loadPreset();
  renderShots();
  void refreshAssets();
  return box;
}
