// YouTube numbers for the hub's studio column, fetched by the dev server (vite.config.ts) on this PC only.
// Public counts use the API key; watch time, retention and traffic need a one-time Google sign-in as the channel owner.
// Both files sit in studio/, which git ignores (and the ara-tools allow list leaves out): nothing here is published.
import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  addVideoAnalytics, normaliseYtConfig, parseChannel, parseRetention, parseTraffic, parseUploads, parseVideos, ytConfigErrors,
  type YtConfig, type YtStats,
} from '../schemas/youtube.ts';

const DATA = 'https://www.googleapis.com/youtube/v3';
const ANALYTICS = 'https://youtubeanalytics.googleapis.com/v2/reports';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SCOPE = 'https://www.googleapis.com/auth/yt-analytics.readonly';

export const CALLBACK = '/__studio/yt/callback';

const readJson = (p: string): unknown => { try { return JSON.parse(readFileSync(p, 'utf8').replace(/^\uFEFF/, '')); } catch { return undefined; } };

export function youtube(root: string) {
  const configPath = join(root, 'studio/.youtube.json');
  const tokenPath = join(root, 'studio/.youtube-token.json');
  let access: { token: string; until: number } | undefined;
  let cache: { at: number; stats: YtStats } | undefined;
  const states = new Set<string>();

  const config = (): { cfg?: YtConfig; problems: string[] } => {
    const raw = normaliseYtConfig(readJson(configPath));
    if (raw === undefined) return { problems: ['Not set up yet: studio/.youtube.json is missing (see studio/YOUTUBE.md)'] };
    const problems = ytConfigErrors(raw).map((e) => `studio/.youtube.json: ${e}`);
    return problems.length ? { problems } : { cfg: raw as YtConfig, problems: [] };
  };

  const get = async (url: string, headers: Record<string, string> = {}) => {
    const r = await fetch(url, { headers });
    const body: any = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(body?.error?.message ?? `${r.status} ${r.statusText}`);
    return body;
  };

  // A fresh access token from the saved sign-in, or undefined if there is none (or Google has let it lapse).
  async function accessToken(cfg: YtConfig): Promise<string | undefined> {
    if (access && access.until > Date.now() + 60_000) return access.token;
    const saved = readJson(tokenPath) as { refresh_token?: string } | undefined;
    if (!saved?.refresh_token) return undefined;
    const r = await fetch(TOKEN_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: saved.refresh_token, client_id: cfg.clientId, client_secret: cfg.clientSecret }) });
    const t: any = await r.json().catch(() => ({}));
    if (!r.ok || !t.access_token) { access = undefined; return undefined; }
    access = { token: t.access_token, until: Date.now() + (t.expires_in ?? 3600) * 1000 };
    return access.token;
  }

  async function stats(fresh: boolean): Promise<YtStats> {
    if (!fresh && cache && Date.now() - cache.at < 10 * 60_000) return cache.stats;
    const asOf = new Date().toISOString();
    const { cfg, problems } = config();
    if (!cfg) return { configured: false, connected: false, problems, videos: [], asOf };
    const out: YtStats = { configured: true, connected: false, problems: [], videos: [], asOf };
    const key = encodeURIComponent(cfg.apiKey);

    let started = '2026-01-01';
    try {
      const ch = parseChannel(await get(`${DATA}/channels?part=snippet,statistics,contentDetails&forHandle=${encodeURIComponent(cfg.handle)}&key=${key}`));
      if (!ch) throw new Error(`no channel called ${cfg.handle}`);
      started = ch.started || started;
      out.channel = { title: ch.title, subscribers: ch.subscribers, views: ch.views, videoCount: ch.videoCount };
      const ids = parseUploads(await get(`${DATA}/playlistItems?part=contentDetails&maxResults=50&playlistId=${encodeURIComponent(ch.uploads)}&key=${key}`));
      if (ids.length) out.videos = parseVideos(await get(`${DATA}/videos?part=snippet,statistics,contentDetails&id=${ids.join(',')}&key=${key}`));
    } catch (e) {
      out.problems.push(`Public numbers: ${(e as Error).message}`);
    }

    const token = await accessToken(cfg);
    if (token) {
      out.connected = true;
      const auth = { Authorization: `Bearer ${token}` };
      const today = asOf.slice(0, 10);
      const q = (p: Record<string, string>) => `${ANALYTICS}?${new URLSearchParams({ ids: 'channel==MINE', startDate: started, endDate: today, ...p })}`;
      try {
        out.videos = addVideoAnalytics(out.videos, await get(q({ dimensions: 'video', sort: '-views', maxResults: '200',
          metrics: 'views,estimatedMinutesWatched,averageViewDuration,averageViewPercentage,subscribersGained' }), auth));
        out.traffic = parseTraffic(await get(q({ dimensions: 'insightTrafficSourceType', metrics: 'views', sort: '-views' }), auth));
        for (const v of out.videos) {
          const curve = parseRetention(await get(q({ dimensions: 'elapsedVideoTimeRatio', metrics: 'audienceWatchRatio', filters: `video==${v.id}` }), auth));
          if (curve.length) v.retention = curve;
        }
      } catch (e) {
        out.problems.push(`Analytics: ${(e as Error).message}`);
      }
    }
    cache = { at: Date.now(), stats: out };
    return out;
  }

  // The Google sign-in page. YouTube only lets the owner see Analytics, so sign in with the channel's account.
  function connectUrl(redirect: string): string | undefined {
    const { cfg } = config();
    if (!cfg) return undefined;
    const state = randomBytes(16).toString('hex');
    states.add(state);
    return `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
      client_id: cfg.clientId, redirect_uri: redirect, response_type: 'code', scope: SCOPE,
      access_type: 'offline', prompt: 'consent', state })}`;
  }

  // Google sends the browser back here with a code; swap it for a refresh token and keep that in studio/.
  async function finish(redirect: string, code: string, state: string): Promise<string | undefined> {
    const { cfg } = config();
    if (!cfg) return 'studio/.youtube.json is missing';
    if (!states.delete(state)) return 'that sign-in link is old: try Connect again';
    const r = await fetch(TOKEN_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: redirect, client_id: cfg.clientId, client_secret: cfg.clientSecret }) });
    const t: any = await r.json().catch(() => ({}));
    if (!r.ok || !t.refresh_token) return t.error_description ?? t.error ?? 'Google did not send a sign-in token';
    writeFileSync(tokenPath, JSON.stringify({ refresh_token: t.refresh_token, saved: new Date().toISOString() }, null, 2));
    access = { token: t.access_token, until: Date.now() + (t.expires_in ?? 3600) * 1000 };
    cache = undefined;
    return undefined;
  }

  return { stats, connectUrl, finish };
}
