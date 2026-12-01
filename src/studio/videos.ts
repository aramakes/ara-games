// The finished videos and Shorts, straight from studio/recordings/final (and its shorts folder), via the dev server.
import { readOpen, studioBox, studioLink, subhead } from './box.ts';

export type StudioVideo = { kind: 'video' | 'short'; name: string; path: string; mb: number; made: string };

// "particle-sandbox-lava.mp4" → "Particle sandbox lava"
const videoLabel = (name: string) => {
  const t = name.replace(/\.mp4$/i, '').replace(/[-_]+/g, ' ');
  return t.charAt(0).toUpperCase() + t.slice(1);
};

export function videosBox(videos: StudioVideo[], openNames = readOpen()): HTMLDetailsElement {
  const shorts = videos.filter((v) => v.kind === 'short').length;
  const long = videos.length - shorts;
  const box = studioBox({ name: 'Finished videos', icon: 'icon.svg',
    note: `${long} video${long === 1 ? '' : 's'} and ${shorts} Short${shorts === 1 ? '' : 's'}, ready to upload` }, openNames);
  for (const [kind, label] of [['video', 'Videos'], ['short', 'Shorts']] as const) {
    const list = videos.filter((v) => v.kind === kind);
    if (!list.length) continue;
    box.appendChild(subhead(label));
    for (const v of list) {
      const made = new Date(v.made).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
      box.appendChild(studioLink({ label: videoLabel(v.name), path: v.path, note: `${v.mb} MB · made ${made}` }));
    }
  }
  return box;
}
