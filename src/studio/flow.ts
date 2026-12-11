// Flow & Veo Studio UI for the local-only Studio column.
// Lets you compose 4-part Google Flow / Flow Music prompts with Local ARA Brain or Google Gemini/Vertex,
// copy & jump straight into Google Flow, and track saved shots in studio/flow-shots.json.
import { el, readOpen, studioBox, subhead } from './box.ts';

export type FlowMode = 'frames' | 'ingredients' | 'text' | 'music';
export type FlowAspect = '9:16' | '16:9';
export type FlowShotStatus = 'draft' | 'in_flow' | 'exported';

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

  // Saved shots section
  const shotsHead = subhead('Saved shots');
  const shotsList = el('div', 'flow-shots');
  box.append(shotsHead, shotsList);

  const setStatus = (msg: string, isError = false) => {
    statusLine.textContent = msg;
    statusLine.classList.toggle('error', isError);
    statusLine.hidden = !msg;
  };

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

  // Load initial preset for the first game if fields are empty, then render shots
  loadPreset();
  renderShots();
  return box;
}
