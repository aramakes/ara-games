import type { GameCard } from '../schemas/game.ts';
import { isPlayable } from '../schemas/game.ts';
import { HUB_URL, buildLlmsTxt, buildRobotsTxt, buildSitemapXml } from './seo.ts';

export type SyncProblem = {
  file: string;
  message: string;
};

export type SyncResult = {
  ok: boolean;
  problems: SyncProblem[];
};

const SITEMAP_URL = `${HUB_URL}sitemap.xml`;
const LLMS_FULL_URL = `${HUB_URL}llms-full.txt`;
const FEED_URL = `${HUB_URL}feed.xml`;

export function validateRobotsTxt(robots: string): SyncProblem[] {
  const problems: SyncProblem[] = [];
  if (!robots.includes(`Sitemap: ${SITEMAP_URL}`)) {
    problems.push({ file: 'robots.txt', message: `Missing or wrong Sitemap directive (expected "Sitemap: ${SITEMAP_URL}")` });
  }
  if (!robots.includes('User-agent: *')) {
    problems.push({ file: 'robots.txt', message: 'Missing "User-agent: *" stanza' });
  }
  if (!robots.includes('Allow: /')) {
    problems.push({ file: 'robots.txt', message: 'Missing "Allow: /" directive' });
  }
  return problems;
}

export function validateSitemapXml(sitemap: string, games: GameCard[]): SyncProblem[] {
  const problems: SyncProblem[] = [];
  const playable = games.filter((g) => isPlayable(g, false));

  if (!sitemap.includes(`<loc>${HUB_URL}</loc>`)) {
    problems.push({ file: 'sitemap.xml', message: `Missing hub URL <loc>${HUB_URL}</loc>` });
  }

  for (const game of playable) {
    if (!sitemap.includes(`<loc>${game.url}</loc>`)) {
      problems.push({ file: 'sitemap.xml', message: `Missing playable game URL: ${game.url} (${game.name})` });
    }
  }

  const nonPlayable = games.filter((g) => !isPlayable(g, false));
  for (const game of nonPlayable) {
    if (sitemap.includes(game.url)) {
      problems.push({ file: 'sitemap.xml', message: `Should NOT include non-playable game URL: ${game.url} (${game.name})` });
    }
  }

  if (!sitemap.includes('<?xml version="1.0" encoding="UTF-8"?>')) {
    problems.push({ file: 'sitemap.xml', message: 'Missing XML declaration' });
  }
  if (!sitemap.includes('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">')) {
    problems.push({ file: 'sitemap.xml', message: 'Missing or wrong urlset namespace' });
  }

  return problems;
}

export function validateLlmsTxt(llms: string, games: GameCard[]): SyncProblem[] {
  const problems: SyncProblem[] = [];
  const playable = games.filter((g) => isPlayable(g, false));
  const nonPlayable = games.filter((g) => !isPlayable(g, false));

  if (!llms.includes('# ARA Games')) {
    problems.push({ file: 'llms.txt', message: 'Missing "# ARA Games" heading' });
  }

  for (const game of playable) {
    const linkPattern = `[${game.name}](${game.url})`;
    if (!llms.includes(linkPattern)) {
      problems.push({ file: 'llms.txt', message: `Missing playable game link: ${linkPattern}` });
    }
  }

  for (const game of nonPlayable) {
    if (llms.includes(game.url)) {
      problems.push({ file: 'llms.txt', message: `Should NOT include non-playable game URL: ${game.url} (${game.name})` });
    }
    if (!llms.includes(`${game.name}: ${game.tagline} (Coming soon)`)) {
      problems.push({ file: 'llms.txt', message: `Missing coming-soon entry for: ${game.name}` });
    }
  }

  if (!llms.includes('## Live Games')) {
    problems.push({ file: 'llms.txt', message: 'Missing "## Live Games" section' });
  }
  if (!llms.includes('## Coming Soon')) {
    problems.push({ file: 'llms.txt', message: 'Missing "## Coming Soon" section' });
  }
  if (!llms.includes('## Safety & Privacy')) {
    problems.push({ file: 'llms.txt', message: 'Missing "## Safety & Privacy" section' });
  }
  if (!llms.includes(HUB_URL)) {
    problems.push({ file: 'llms.txt', message: `Missing hub URL: ${HUB_URL}` });
  }
  if (!llms.includes(LLMS_FULL_URL)) {
    problems.push({ file: 'llms.txt', message: `Missing full reference link: ${LLMS_FULL_URL}` });
  }
  if (!llms.includes(FEED_URL)) {
    problems.push({ file: 'llms.txt', message: `Missing RSS feed reference: ${FEED_URL}` });
  }

  return problems;
}

export function validateIndexHtml(html: string): SyncProblem[] {
  const problems: SyncProblem[] = [];

  if (!html.includes(`<link rel="canonical" href="${HUB_URL}" />`)) {
    problems.push({ file: 'index.html', message: `Missing or wrong canonical link (expected href="${HUB_URL}")` });
  }

  if (!html.includes(`<meta property="og:url" content="${HUB_URL}" />`)) {
    problems.push({ file: 'index.html', message: `Missing or wrong og:url meta tag (expected content="${HUB_URL}")` });
  }

  if (!html.includes('<!-- SEO_JSONLD -->')) {
    problems.push({ file: 'index.html', message: 'Missing SEO_JSONLD placeholder comment' });
  }

  if (!html.includes('<main id="grid"></main>')) {
    problems.push({ file: 'index.html', message: 'Missing <main id="grid"></main> placeholder' });
  }

  if (!html.includes('rel="alternate" type="application/rss+xml"')) {
    problems.push({ file: 'index.html', message: 'Missing RSS feed alternate link' });
  }

  return problems;
}

export function validateSeoSync(games: GameCard[]): SyncResult {
  const problems: SyncProblem[] = [];

  problems.push(...validateRobotsTxt(buildRobotsTxt()));
  problems.push(...validateSitemapXml(buildSitemapXml(games), games));
  problems.push(...validateLlmsTxt(buildLlmsTxt(games), games));

  return {
    ok: problems.length === 0,
    problems,
  };
}
