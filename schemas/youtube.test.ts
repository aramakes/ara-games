import { describe, expect, it } from 'vitest';
import { addVideoAnalytics, clock, isoSeconds, normaliseYtConfig, parseChannel, parseRetention, parseTraffic, parseUploads, parseVideos, ytConfigErrors } from './youtube.ts';

// Sample answers in the shapes the YouTube Data API v3 and YouTube Analytics API v2 send.
const channel = { items: [{ id: 'UCx', snippet: { title: 'ARA Makes', publishedAt: '2026-11-20T10:00:00Z' },
  statistics: { viewCount: '412', subscriberCount: '9', hiddenSubscriberCount: false, videoCount: '2' },
  contentDetails: { relatedPlaylists: { uploads: 'UUx' } } }] };
const uploads = { items: [{ contentDetails: { videoId: 'w5TX0Nu4XVQ' } }, { contentDetails: { videoId: 'abcdefghijk' } }, { contentDetails: {} }] };
const videos = { items: [
  { id: 'w5TX0Nu4XVQ', snippet: { title: 'Particle Sandbox: Notebook vs Game', publishedAt: '2026-11-22T09:00:00Z' },
    contentDetails: { duration: 'PT3M53S' }, statistics: { viewCount: '400', likeCount: '12' } },
  { id: 'abcdefghijk', snippet: { title: 'Lava!', publishedAt: '2026-11-22T12:00:00Z' },
    contentDetails: { duration: 'PT45S' }, statistics: { viewCount: '12' } },
] };
const perVideo = {
  columnHeaders: [{ name: 'video' }, { name: 'views' }, { name: 'estimatedMinutesWatched' }, { name: 'averageViewDuration' }, { name: 'averageViewPercentage' }, { name: 'subscribersGained' }],
  rows: [['w5TX0Nu4XVQ', 380, 610, 96, 41.2, 7]],
};

describe('youtube settings file', () => {
  const ok = { handle: '@ARA_Makes', apiKey: 'AIza' + 'a'.repeat(35), clientId: '123-abc.apps.googleusercontent.com', clientSecret: 'GOCSPX-secretsecret' };
  it('accepts a good one', () => expect(ytConfigErrors(ok)).toEqual([]));
  it('reads the client file Google downloads, with apiKey added', () => {
    const google = { apiKey: ok.apiKey, web: { client_id: ok.clientId, client_secret: ok.clientSecret, project_id: 'p', redirect_uris: [] } };
    expect(normaliseYtConfig(google)).toEqual(ok);
    expect(ytConfigErrors(normaliseYtConfig({ web: google.web })).join()).toMatch(/apiKey/);
    expect(ytConfigErrors(normaliseYtConfig({ web: google.web }))).toHaveLength(1);
  });
  it('names each bad field', () => {
    const e = ytConfigErrors({ ...ok, handle: 'ARA', apiKey: 'nope', clientId: 'x', clientSecret: '' }).join();
    for (const f of ['handle', 'apiKey', 'clientId', 'clientSecret']) expect(e).toMatch(f);
    expect(ytConfigErrors(null)).toHaveLength(1);
  });
});

describe('youtube answers', () => {
  it('reads the channel', () => {
    expect(parseChannel(channel)).toEqual({ title: 'ARA Makes', uploads: 'UUx', started: '2026-11-20', subscribers: 9, views: 412, videoCount: 2 });
    expect(parseChannel({ items: [] })).toBeUndefined();
    expect(parseChannel({ items: [{ ...channel.items[0], statistics: { viewCount: '1', hiddenSubscriberCount: true } }] })?.subscribers).toBeUndefined();
  });
  it('reads the upload ids, skipping broken items', () => expect(parseUploads(uploads)).toEqual(['w5TX0Nu4XVQ', 'abcdefghijk']));
  it('reads videos newest first, with counts that may be missing', () => {
    const v = parseVideos(videos);
    expect(v.map((x) => x.id)).toEqual(['abcdefghijk', 'w5TX0Nu4XVQ']);
    expect(v[1]).toMatchObject({ seconds: 233, views: 400, likes: 12, comments: undefined });
    expect(v[0].likes).toBeUndefined();
  });
  it('adds analytics to the videos it has rows for', () => {
    const v = addVideoAnalytics(parseVideos(videos), perVideo);
    expect(v[1]).toMatchObject({ minutesWatched: 610, avgViewSeconds: 96, avgViewPercent: 41.2, subsGained: 7 });
    expect(v[0].minutesWatched).toBeUndefined();
    expect(addVideoAnalytics(parseVideos(videos), {})).toEqual(parseVideos(videos));
  });
  it('orders the retention curve by time', () => {
    const r = { columnHeaders: [{ name: 'elapsedVideoTimeRatio' }, { name: 'audienceWatchRatio' }], rows: [[0.02, 0.8], [0.01, 1.1], [0.03, 'x']] };
    expect(parseRetention(r)).toEqual([1.1, 0.8]);
    expect(parseRetention({ columnHeaders: [], rows: undefined })).toEqual([]);
  });
  it('names traffic sources in plain words, biggest first', () => {
    const r = { columnHeaders: [{ name: 'insightTrafficSourceType' }, { name: 'views' }], rows: [['EXT_URL', 20], ['YT_SEARCH', 50], ['SOMETHING_NEW', 3], ['PLAYLIST', 0]] };
    expect(parseTraffic(r)).toEqual([{ source: 'YouTube search', views: 50 }, { source: 'Other websites', views: 20 }, { source: 'something new', views: 3 }]);
  });
  it('reads durations and prints clocks', () => {
    expect(isoSeconds('PT1H2M3S')).toBe(3723);
    expect(isoSeconds('PT45S')).toBe(45);
    expect(isoSeconds('P0D')).toBe(0);
    expect(isoSeconds('junk')).toBe(0);
    expect(clock(96)).toBe('1:36');
    expect(clock(5)).toBe('0:05');
  });
});
