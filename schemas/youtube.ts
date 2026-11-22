// YouTube numbers for the hub's studio column (this PC only, npm run dev). Pure functions: they check the settings
// file and turn the YouTube API answers into the small shape the hub shows. The fetching is in tools/youtube.ts.

// studio/.youtube.json, made by hand once (see studio/YOUTUBE.md). studio/ is git-ignored, so the keys stay here.
export type YtConfig = {
  handle: string; // the channel, e.g. "@ARA_Makes"
  apiKey: string; // YouTube Data API key: public counts, never expires
  clientId: string; // OAuth client (Web application) for YouTube Analytics: watch time, retention, traffic
  clientSecret: string;
};

export type YtVideo = {
  id: string;
  title: string;
  published: string; // ISO date
  seconds: number; // length
  views: number;
  likes?: number; // hidden if the video hides them
  comments?: number; // off on made-for-kids videos
  // From YouTube Analytics (owner only, 2-3 days behind). Missing until signed in, or while YouTube has too little data.
  minutesWatched?: number;
  avgViewSeconds?: number;
  avgViewPercent?: number;
  subsGained?: number;
  retention?: number[]; // share of viewers still watching at each 1% of the video (0..1+), 100 points
};

export type YtStats = {
  configured: boolean; // the settings file is there and valid
  connected: boolean; // signed in for Analytics
  problems: string[]; // shown in the box, in plain words
  channel?: { title: string; subscribers?: number; views: number; videoCount: number };
  videos: YtVideo[];
  traffic?: { source: string; views: number }[]; // where views came from, whole channel
  asOf: string;
};

// The file can also be the client file Google downloads ({"web": {client_id, client_secret, ...}}) with "apiKey" added
// next to "web"; the handle defaults to the channel's own.
export function normaliseYtConfig(c: unknown): unknown {
  if (!c || typeof c !== 'object') return c;
  const o = c as Record<string, any>;
  const web = o.web ?? o.installed;
  return {
    handle: o.handle ?? '@ARA_Makes',
    apiKey: o.apiKey,
    clientId: o.clientId ?? web?.client_id,
    clientSecret: o.clientSecret ?? web?.client_secret,
  };
}

export function ytConfigErrors(c: unknown): string[] {
  if (!c || typeof c !== 'object') return ['studio/.youtube.json is not a JSON object'];
  const o = c as Record<string, unknown>;
  const out: string[] = [];
  if (typeof o.handle !== 'string' || !/^@[A-Za-z0-9._-]{3,30}$/.test(o.handle)) out.push('handle should look like "@ARA_Makes"');
  if (typeof o.apiKey !== 'string' || !/^AIza[0-9A-Za-z_-]{35}$/.test(o.apiKey)) out.push('apiKey should be a Google API key (starts with AIza, 39 characters)');
  if (typeof o.clientId !== 'string' || !/^[0-9]+-[0-9a-z]+\.apps\.googleusercontent\.com$/.test(o.clientId)) out.push('clientId should end in .apps.googleusercontent.com');
  if (typeof o.clientSecret !== 'string' || o.clientSecret.length < 10) out.push('clientSecret is missing');
  return out;
}

// "PT3M53S" → 233
export function isoSeconds(d: string): number {
  const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(d ?? '');
  if (!m) return 0;
  return (+(m[1] ?? 0)) * 86400 + (+(m[2] ?? 0)) * 3600 + (+(m[3] ?? 0)) * 60 + (+(m[4] ?? 0));
}

const num = (v: unknown) => (v === undefined || v === null || v === '' ? undefined : Number(v));

// channels.list (part=snippet,statistics,contentDetails)
export function parseChannel(r: any): { title: string; uploads: string; started: string; subscribers?: number; views: number; videoCount: number } | undefined {
  const c = r?.items?.[0];
  if (!c) return undefined;
  return {
    title: String(c.snippet?.title ?? ''),
    uploads: String(c.contentDetails?.relatedPlaylists?.uploads ?? ''),
    started: String(c.snippet?.publishedAt ?? '').slice(0, 10),
    subscribers: c.statistics?.hiddenSubscriberCount ? undefined : num(c.statistics?.subscriberCount),
    views: num(c.statistics?.viewCount) ?? 0,
    videoCount: num(c.statistics?.videoCount) ?? 0,
  };
}

// playlistItems.list (part=contentDetails) → video ids
export const parseUploads = (r: any): string[] =>
  (r?.items ?? []).map((i: any) => i?.contentDetails?.videoId).filter((id: unknown): id is string => typeof id === 'string');

// videos.list (part=snippet,statistics,contentDetails), newest first
export function parseVideos(r: any): YtVideo[] {
  return (r?.items ?? [])
    .map((v: any): YtVideo => ({
      id: String(v.id),
      title: String(v.snippet?.title ?? ''),
      published: String(v.snippet?.publishedAt ?? ''),
      seconds: isoSeconds(v.contentDetails?.duration),
      views: num(v.statistics?.viewCount) ?? 0,
      likes: num(v.statistics?.likeCount),
      comments: num(v.statistics?.commentCount),
    }))
    .sort((a: YtVideo, b: YtVideo) => b.published.localeCompare(a.published));
}

// A YouTube Analytics report (columnHeaders + rows) → one object per row, keyed by column name.
export function reportRows(r: any): Record<string, string | number>[] {
  const names: string[] = (r?.columnHeaders ?? []).map((h: any) => String(h.name));
  return (r?.rows ?? []).map((row: unknown[]) => Object.fromEntries(names.map((n, i) => [n, row[i] as string | number])));
}

// Report with dimensions=video and the per-video metrics → added onto the videos.
export function addVideoAnalytics(videos: YtVideo[], report: any): YtVideo[] {
  const byId = new Map(reportRows(report).map((r) => [String(r.video), r]));
  return videos.map((v) => {
    const r = byId.get(v.id);
    if (!r) return v;
    return { ...v, minutesWatched: num(r.estimatedMinutesWatched), avgViewSeconds: num(r.averageViewDuration),
      avgViewPercent: num(r.averageViewPercentage), subsGained: num(r.subscribersGained) };
  });
}

// Report with dimensions=elapsedVideoTimeRatio, metrics=audienceWatchRatio → 100 points in order (empty if no data).
export function parseRetention(report: any): number[] {
  return reportRows(report)
    .map((r) => [Number(r.elapsedVideoTimeRatio), Number(r.audienceWatchRatio)] as const)
    .filter(([t, w]) => Number.isFinite(t) && Number.isFinite(w))
    .sort((a, b) => a[0] - b[0])
    .map(([, w]) => w);
}

// insightTrafficSourceType codes in plain words.
const SOURCES: Record<string, string> = {
  YT_SEARCH: 'YouTube search', SUGGESTED: 'Suggested videos', BROWSE: 'Home and browse', EXT_URL: 'Other websites',
  NO_LINK_OTHER: 'Direct or unknown', PLAYLIST: 'Playlists', SHORTS: 'Shorts feed', YT_CHANNEL: 'Channel page',
  SUBSCRIBER: 'Subscriptions', NOTIFICATION: 'Notifications', YT_OTHER_PAGE: 'Other YouTube pages',
  END_SCREEN: 'End screens', ANNOTATION: 'Cards', HASHTAGS: 'Hashtags', RELATED_VIDEO: 'Related videos',
};
export function parseTraffic(report: any): { source: string; views: number }[] {
  return reportRows(report)
    .map((r) => ({ source: SOURCES[String(r.insightTrafficSourceType)] ?? String(r.insightTrafficSourceType).toLowerCase().replace(/_/g, ' '), views: Number(r.views) || 0 }))
    .filter((t) => t.views > 0)
    .sort((a, b) => b.views - a.views);
}

// 233 → "3:53"
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
