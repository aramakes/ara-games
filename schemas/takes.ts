// Takes readiness: for each game, which voice-recording takes exist, what format they are, and what is still missing.
// The dev server gathers the facts (tools/takes.ts reads studio/recordings/takes/*.json); buildTakesReadiness turns
// them into the list the studio column shows. Dev only: studio/ is git-ignored and the public site never shows this.
//
// Two takes formats exist on this PC:
// - "quick-takes": { kind: "quick-takes", ep, takes: { open: { audio, label, text, mime, at }, ... } }
//   (the ARA Voice Studio #/studio recorder)
// - "episode-takes": { kind: "episode-takes", verdicts, score, lines: { ... per-line audio keys ... } }
//   (what the old Python assembler assemble_episode.py expects)

export type TakesFormat = 'quick-takes' | 'episode-takes' | 'unknown';

export type TakeLine = {
  key: string;
  label?: string;
  text?: string;
  hasAudio: boolean;
  mime?: string;
  at?: string;
};

export type TakesFileFacts = {
  path: string; // path relative to the hub root, e.g. "studio/recordings/takes/ara-world-takes.json"
  format: TakesFormat;
  ep: string; // the episode/game slug
  part: string | null;
  recorded?: string;
  lines: TakeLine[]; // one per take key found
  audioCount: number; // how many lines have audio data
  textCount: number; // how many lines have text
};

/** What /__studio/takes answers. */
export type TakesReadiness = {
  asOf: string;
  problems: string[];
  games: TakesGameReadiness[];
};

export type TakesGameReadiness = {
  id: string; // game id (snake_case, from games.json or the takes file's ep)
  name: string;
  files: TakesFileFacts[]; // every takes file found for this game
  hasQuickTakes: boolean;
  hasEpisodeTakes: boolean;
  readyForAssembly: boolean; // true only when an episode-takes file with verdicts/score/lines is present
  missing: string[]; // human-readable gaps
};

const ID = /^[a-z][a-z0-9_]*$/;

/** Parse a takes JSON object into facts, or null when it is not a takes file at all. */
export function parseTakesFile(path: string, data: unknown): TakesFileFacts | null {
  if (!data || typeof data !== 'object') return null;
  const d = data as Record<string, unknown>;
  const kind = d.kind;
  if (kind !== 'quick-takes' && kind !== 'episode-takes') return null;
  const format: TakesFormat = kind;
  const ep = typeof d.ep === 'string' && ID.test(d.ep) ? d.ep : path.replace(/^.*\//, '').replace(/-takes\.json$/, '').replace(/-/g, '_');
  const part = typeof d.part === 'string' ? d.part : null;
  const recorded = typeof d.recorded === 'string' ? d.recorded : undefined;

  const lines: TakeLine[] = [];
  let audioCount = 0;
  let textCount = 0;

  if (format === 'quick-takes') {
    const takes = d.takes;
    if (takes && typeof takes === 'object' && !Array.isArray(takes)) {
      for (const [key, val] of Object.entries(takes as Record<string, unknown>)) {
        const t = val && typeof val === 'object' ? (val as Record<string, unknown>) : {};
        const hasAudio = typeof t.audio === 'string' && t.audio.length > 0;
        const hasText = typeof t.text === 'string' && t.text.trim().length > 0;
        if (hasAudio) audioCount++;
        if (hasText) textCount++;
        lines.push({
          key,
          label: typeof t.label === 'string' ? t.label : undefined,
          text: hasText ? (t.text as string) : undefined,
          hasAudio,
          mime: typeof t.mime === 'string' ? t.mime : undefined,
          at: typeof t.at === 'string' ? t.at : undefined,
        });
      }
    }
  } else {
    // episode-takes: verdicts + score + per-line audio keys
    const linesObj = d.lines;
    if (linesObj && typeof linesObj === 'object' && !Array.isArray(linesObj)) {
      for (const [key, val] of Object.entries(linesObj as Record<string, unknown>)) {
        const t = val && typeof val === 'object' ? (val as Record<string, unknown>) : {};
        const hasAudio = typeof t.audio === 'string' && t.audio.length > 0;
        if (hasAudio) audioCount++;
        lines.push({ key, hasAudio, label: typeof t.label === 'string' ? t.label : undefined });
      }
    }
  }

  return { path, format, ep, part, recorded, lines, audioCount, textCount };
}

/** Turn the gathered facts into the per-game readiness list the studio column draws. */
export function buildTakesReadiness(
  asOf: string,
  games: { id: string; name: string }[],
  files: TakesFileFacts[],
  problems: string[] = [],
): TakesReadiness {
  const byEp = new Map<string, TakesFileFacts[]>();
  for (const f of files) {
    const list = byEp.get(f.ep) ?? [];
    list.push(f);
    byEp.set(f.ep, list);
  }

  const out: TakesGameReadiness[] = games.map((g) => {
    const gameFiles = byEp.get(g.id) ?? [];
    const hasQuickTakes = gameFiles.some((f) => f.format === 'quick-takes');
    const hasEpisodeTakes = gameFiles.some((f) => f.format === 'episode-takes');
    const readyForAssembly = gameFiles.some((f) => {
      if (f.format !== 'episode-takes') return false;
      // episode-takes is ready when it has lines with audio and the file declares verdicts/score
      return f.lines.length > 0 && f.audioCount > 0;
    });
    const missing: string[] = [];
    if (!gameFiles.length) missing.push('No takes file yet');
    else {
      if (!hasQuickTakes && !hasEpisodeTakes) missing.push('No recognised takes format');
      if (hasQuickTakes && !hasEpisodeTakes) missing.push('quick-takes only — needs conversion to episode-takes for the assembler');
      if (hasEpisodeTakes) {
        const et = gameFiles.find((f) => f.format === 'episode-takes')!;
        if (!et.audioCount) missing.push('episode-takes has no audio');
        if (!et.lines.length) missing.push('episode-takes has no lines');
      }
    }
    return {
      id: g.id,
      name: g.name,
      files: gameFiles,
      hasQuickTakes,
      hasEpisodeTakes,
      readyForAssembly,
      missing,
    };
  });

  // Any takes file whose ep is not in games.json gets its own row so nothing is silently hidden.
  const knownIds = new Set(games.map((g) => g.id));
  for (const [ep, epFiles] of byEp) {
    if (knownIds.has(ep)) continue;
    const hasQuickTakes = epFiles.some((f) => f.format === 'quick-takes');
    const hasEpisodeTakes = epFiles.some((f) => f.format === 'episode-takes');
    out.push({
      id: ep,
      name: ep.replace(/_/g, ' '),
      files: epFiles,
      hasQuickTakes,
      hasEpisodeTakes,
      readyForAssembly: hasEpisodeTakes && epFiles.some((f) => f.format === 'episode-takes' && f.audioCount > 0 && f.lines.length > 0),
      missing: ['Not in public/games.json'],
    });
  }

  return { asOf, problems, games: out };
}
