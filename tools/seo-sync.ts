import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { GameCard } from '../schemas/game.ts';
import { isPlayable } from '../schemas/game.ts';
import { HUB_URL, buildLlmsTxt, buildRobotsTxt, buildSitemapXml, isComingSoon } from './seo.ts';

export type SyncProblem = {
  file: string;
  message: string;
};

export type SyncResult = {
  ok: boolean;
  problems: SyncProblem[];
};

export type SeoSyncFiles = {
  robotsTxt?: string;
  sitemapXml?: string;
  llmsTxt?: string;
  indexHtml?: string;
};

const SITEMAP_URL = `${HUB_URL}sitemap.xml`;
const LLMS_FULL_URL = `${HUB_URL}llms-full.txt`;
const FEED_URL = `${HUB_URL}feed.xml`;
const SITEMAP_NS = 'http://www.sitemaps.org/schemas/sitemap/0.9';
const DEFAULT_INDEX_HTML_PATH = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'index.html');

type ParsedTag = {
  name: string;
  attrs: Map<string, string>;
  selfClosing: boolean;
  end: number;
};

type ParsedMarkup = {
  tags: ParsedTag[];
  comments: string[];
  xmlDeclaration: Map<string, string> | null;
};

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizeWhitespace(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

function decodeEntities(value: string): string {
  return value.replace(/&(amp|lt|gt|quot|apos|#39);/gi, (match, entity: string) => {
    switch (entity.toLowerCase()) {
      case 'amp':
        return '&';
      case 'lt':
        return '<';
      case 'gt':
        return '>';
      case 'quot':
        return '"';
      case 'apos':
      case '#39':
        return "'";
      default:
        return match;
    }
  });
}

function parseAttributes(raw: string): Map<string, string> {
  const attrs = new Map<string, string>();
  let i = 0;
  while (i < raw.length) {
    while (i < raw.length && /[\s/]/.test(raw[i])) i++;
    if (i >= raw.length) break;
    const nameStart = i;
    while (i < raw.length && !/[\s=/>]/.test(raw[i])) i++;
    const name = raw.slice(nameStart, i).toLowerCase();
    if (!name) {
      i++;
      continue;
    }
    while (i < raw.length && /\s/.test(raw[i])) i++;
    let value = '';
    if (raw[i] === '=') {
      i++;
      while (i < raw.length && /\s/.test(raw[i])) i++;
      if (raw[i] === '"' || raw[i] === "'") {
        const quote = raw[i++];
        const valStart = i;
        while (i < raw.length && raw[i] !== quote) i++;
        value = raw.slice(valStart, i);
        if (raw[i] === quote) i++;
      } else {
        const valStart = i;
        while (i < raw.length && !/[\s>]/.test(raw[i])) i++;
        value = raw.slice(valStart, i);
      }
    }
    if (!attrs.has(name)) {
      attrs.set(name, decodeEntities(value));
    }
  }
  return attrs;
}

function findTagClose(markup: string, start: number): number {
  let quote: '"' | "'" | null = null;
  for (let i = start; i < markup.length; i++) {
    const ch = markup[i];
    if (quote) {
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '>') {
      return i;
    }
  }
  return -1;
}

function parseMarkup(markup: string): ParsedMarkup {
  const tags: ParsedTag[] = [];
  const comments: string[] = [];
  let xmlDeclaration: Map<string, string> | null = null;
  let i = 0;

  while (i < markup.length) {
    const lt = markup.indexOf('<', i);
    if (lt === -1) break;

    if (markup.startsWith('<!--', lt)) {
      const end = markup.indexOf('-->', lt + 4);
      if (end === -1) break;
      comments.push(markup.slice(lt + 4, end));
      i = end + 3;
      continue;
    }

    if (markup.startsWith('<?', lt)) {
      const end = markup.indexOf('?>', lt + 2);
      if (end === -1) break;
      const body = markup.slice(lt + 2, end).trim();
      const xmlMatch = /^xml(?:\s+([\s\S]*))?$/i.exec(body);
      if (xmlMatch && xmlDeclaration === null) {
        xmlDeclaration = parseAttributes(xmlMatch[1] ?? '');
      }
      i = end + 2;
      continue;
    }

    if (markup[lt + 1] === '/' || markup[lt + 1] === '!') {
      const end = findTagClose(markup, lt + 2);
      if (end === -1) break;
      i = end + 1;
      continue;
    }

    const nameMatch = /^([a-zA-Z][\w:-]*)/.exec(markup.slice(lt + 1));
    if (!nameMatch) {
      i = lt + 1;
      continue;
    }

    const name = nameMatch[1].toLowerCase();
    const attrStart = lt + 1 + name.length;
    const gt = findTagClose(markup, attrStart);
    if (gt === -1) break;

    let rawAttrs = markup.slice(attrStart, gt);
    const trimmed = rawAttrs.trimEnd();
    // Only strip a trailing `/` when it terminates the tag rather than an unquoted URL attribute value.
    const selfClosing = /(?:^|[\s"'])\/$/.test(trimmed);
    if (selfClosing) {
      rawAttrs = trimmed.slice(0, -1);
    }

    tags.push({
      name,
      attrs: parseAttributes(rawAttrs),
      selfClosing,
      end: gt + 1,
    });

    if ((name === 'script' || name === 'style') && !selfClosing) {
      const closeRe = new RegExp(`</${name}\\s*>`, 'gi');
      closeRe.lastIndex = gt + 1;
      const closeMatch = closeRe.exec(markup);
      i = closeMatch ? closeMatch.index + closeMatch[0].length : markup.length;
      continue;
    }

    i = gt + 1;
  }

  return { tags, comments, xmlDeclaration };
}

function extractElementTexts(markup: string, tagName: string): string[] {
  const lowerName = tagName.toLowerCase();
  const parsed = parseMarkup(markup);
  const closeRe = new RegExp(`</${escapeRegExp(lowerName)}\\s*>`, 'gi');
  const results: string[] = [];

  for (const tag of parsed.tags) {
    if (tag.name !== lowerName || tag.selfClosing) continue;
    closeRe.lastIndex = tag.end;
    const closeMatch = closeRe.exec(markup);
    if (!closeMatch) continue;
    results.push(decodeEntities(markup.slice(tag.end, closeMatch.index)).trim());
  }
  return results;
}

function hasClosingTag(markup: string, tagName: string, fromIndex: number): boolean {
  const withoutComments = markup.slice(fromIndex).replace(/<!--[\s\S]*?-->/g, '');
  return new RegExp(`</${escapeRegExp(tagName)}\\s*>`, 'i').test(withoutComments);
}

function hasRelToken(tag: ParsedTag, token: string): boolean {
  const rel = tag.attrs.get('rel');
  if (!rel) return false;
  return rel.toLowerCase().split(/\s+/).includes(token.toLowerCase());
}

function containsExactUrl(text: string, url: string): boolean {
  const pattern = new RegExp(
    `(?<![A-Za-z0-9._~:/-])${escapeRegExp(url)}(?!\\.[A-Za-z0-9]|[A-Za-z0-9_~/%?#&+=-])`,
  );
  return pattern.test(text);
}

function containsGameUrl(text: string, gameUrl: string): boolean {
  const suffix = gameUrl.endsWith('/') ? '' : '(?![A-Za-z0-9._~-])';
  const pattern = new RegExp(`(?<![A-Za-z0-9._~:/-])${escapeRegExp(gameUrl)}${suffix}`);
  return pattern.test(text);
}

function matchesGameUrl(candidate: string, gameUrl: string): boolean {
  if (candidate === gameUrl) return true;
  if (candidate.startsWith(gameUrl.endsWith('/') ? gameUrl : `${gameUrl}/`)) return true;
  return !gameUrl.endsWith('/') && (candidate.startsWith(`${gameUrl}?`) || candidate.startsWith(`${gameUrl}#`));
}

function containsMarkdownLink(text: string, label: string, url: string): boolean {
  const normalized = text.replace(/\r?\n/g, ' ');
  const labelPattern = escapeRegExp(normalizeWhitespace(label)).replace(/ /g, '\\s+');
  const pattern = new RegExp(`\\[\\s*${labelPattern}\\s*\\]\\(\\s*${escapeRegExp(url)}\\s*\\)`);
  return pattern.test(normalized);
}

function containsComingSoonEntry(text: string, name: string, tagline: string): boolean {
  const namePattern = escapeRegExp(normalizeWhitespace(name)).replace(/ /g, '\\s+');
  const taglinePattern = escapeRegExp(normalizeWhitespace(tagline)).replace(/ /g, '\\s+');
  const pattern = new RegExp(
    `${namePattern}\\s*:\\s*${taglinePattern}\\s*\\(\\s*[Cc][Oo][Mm][Ii][Nn][Gg]\\s+[Ss][Oo][Oo][Nn]\\s*\\)`,
  );
  return pattern.test(text);
}

export function validateRobotsTxt(robots: string): SyncProblem[] {
  const problems: SyncProblem[] = [];
  const directives = new Map<string, string[]>();

  for (const rawLine of robots.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, '').trim();
    const colon = line.indexOf(':');
    if (colon === -1) continue;
    const key = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();
    const values = directives.get(key) ?? [];
    values.push(value);
    directives.set(key, values);
  }

  if (!directives.get('sitemap')?.includes(SITEMAP_URL)) {
    problems.push({ file: 'robots.txt', message: `Missing or wrong Sitemap directive (expected "Sitemap: ${SITEMAP_URL}")` });
  }
  if (!directives.get('user-agent')?.includes('*')) {
    problems.push({ file: 'robots.txt', message: 'Missing "User-agent: *" stanza' });
  }
  if (!directives.get('allow')?.includes('/')) {
    problems.push({ file: 'robots.txt', message: 'Missing "Allow: /" directive' });
  }
  return problems;
}

export function validateSitemapXml(sitemap: string, games: GameCard[]): SyncProblem[] {
  const problems: SyncProblem[] = [];
  const parsed = parseMarkup(sitemap);
  const locs = new Set(extractElementTexts(sitemap, 'loc'));
  const playable = games.filter((g) => isPlayable(g, false));

  if (!locs.has(HUB_URL)) {
    problems.push({ file: 'sitemap.xml', message: `Missing hub URL <loc>${HUB_URL}</loc>` });
  }

  for (const game of playable) {
    if (!locs.has(game.url)) {
      problems.push({ file: 'sitemap.xml', message: `Missing playable game URL: ${game.url} (${game.name})` });
    }
  }

  const nonPlayable = games.filter((g) => !isPlayable(g, false));
  for (const game of nonPlayable) {
    if ([...locs].some((loc) => matchesGameUrl(loc, game.url))) {
      problems.push({ file: 'sitemap.xml', message: `Should NOT include non-playable game URL: ${game.url} (${game.name})` });
    }
  }

  const decl = parsed.xmlDeclaration;
  const hasValidDecl =
    decl !== null &&
    decl.get('version') === '1.0' &&
    decl.get('encoding')?.toLowerCase() === 'utf-8';
  if (!hasValidDecl) {
    problems.push({ file: 'sitemap.xml', message: 'Missing XML declaration' });
  }

  const hasValidUrlset = parsed.tags.some(
    (tag) => tag.name === 'urlset' && tag.attrs.get('xmlns') === SITEMAP_NS,
  );
  if (!hasValidUrlset) {
    problems.push({ file: 'sitemap.xml', message: 'Missing or wrong urlset namespace' });
  }

  return problems;
}

export function validateLlmsTxt(llms: string, games: GameCard[]): SyncProblem[] {
  const problems: SyncProblem[] = [];
  const playable = games.filter((g) => isPlayable(g, false));
  const nonPlayable = games.filter((g) => !isPlayable(g, false));
  const comingSoon = games.filter((g) => isComingSoon(g));
  const lines = new Set(llms.split(/\r?\n/).map(normalizeWhitespace));

  if (!lines.has('# ARA Games')) {
    problems.push({ file: 'llms.txt', message: 'Missing "# ARA Games" heading' });
  }

  for (const game of playable) {
    const linkPattern = `[${game.name}](${game.url})`;
    if (!containsMarkdownLink(llms, game.name, game.url)) {
      problems.push({ file: 'llms.txt', message: `Missing playable game link: ${linkPattern}` });
    }
  }

  for (const game of nonPlayable) {
    if (containsGameUrl(llms, game.url)) {
      problems.push({ file: 'llms.txt', message: `Should NOT include non-playable game URL: ${game.url} (${game.name})` });
    }
  }

  for (const game of comingSoon) {
    if (!containsComingSoonEntry(llms, game.name, game.tagline)) {
      problems.push({ file: 'llms.txt', message: `Missing coming-soon entry for: ${game.name}` });
    }
  }

  if (!lines.has('## Live Games')) {
    problems.push({ file: 'llms.txt', message: 'Missing "## Live Games" section' });
  }
  if (!lines.has('## Coming Soon')) {
    problems.push({ file: 'llms.txt', message: 'Missing "## Coming Soon" section' });
  }
  if (!lines.has('## Safety & Privacy')) {
    problems.push({ file: 'llms.txt', message: 'Missing "## Safety & Privacy" section' });
  }
  if (!containsExactUrl(llms, HUB_URL)) {
    problems.push({ file: 'llms.txt', message: `Missing hub URL: ${HUB_URL}` });
  }
  if (!containsExactUrl(llms, LLMS_FULL_URL)) {
    problems.push({ file: 'llms.txt', message: `Missing full reference link: ${LLMS_FULL_URL}` });
  }
  if (!containsExactUrl(llms, FEED_URL)) {
    problems.push({ file: 'llms.txt', message: `Missing RSS feed reference: ${FEED_URL}` });
  }

  return problems;
}

export function validateIndexHtml(html: string): SyncProblem[] {
  const problems: SyncProblem[] = [];
  const parsed = parseMarkup(html);

  const hasCanonical = parsed.tags.some(
    (tag) =>
      tag.name === 'link' &&
      hasRelToken(tag, 'canonical') &&
      tag.attrs.get('href')?.trim() === HUB_URL,
  );
  if (!hasCanonical) {
    problems.push({ file: 'index.html', message: `Missing or wrong canonical link (expected href="${HUB_URL}")` });
  }

  const hasOgUrl = parsed.tags.some(
    (tag) =>
      tag.name === 'meta' &&
      tag.attrs.get('property')?.trim().toLowerCase() === 'og:url' &&
      tag.attrs.get('content')?.trim() === HUB_URL,
  );
  if (!hasOgUrl) {
    problems.push({ file: 'index.html', message: `Missing or wrong og:url meta tag (expected content="${HUB_URL}")` });
  }

  const hasJsonLdPlaceholder = parsed.comments.some((comment) => comment.trim() === 'SEO_JSONLD');
  if (!hasJsonLdPlaceholder) {
    problems.push({ file: 'index.html', message: 'Missing SEO_JSONLD placeholder comment' });
  }

  const hasGrid = parsed.tags.some(
    (tag) =>
      tag.name === 'main' &&
      !tag.selfClosing &&
      tag.attrs.get('id')?.trim() === 'grid' &&
      hasClosingTag(html, 'main', tag.end),
  );
  if (!hasGrid) {
    problems.push({ file: 'index.html', message: 'Missing <main id="grid"></main> placeholder' });
  }

  const hasRssAlternate = parsed.tags.some(
    (tag) =>
      tag.name === 'link' &&
      hasRelToken(tag, 'alternate') &&
      tag.attrs.get('type')?.split(';')[0].trim().toLowerCase() === 'application/rss+xml',
  );
  if (!hasRssAlternate) {
    problems.push({ file: 'index.html', message: 'Missing RSS feed alternate link' });
  }

  return problems;
}

export function validateSeoSync(games: GameCard[], files: SeoSyncFiles = {}): SyncResult {
  const problems: SyncProblem[] = [];

  const robotsTxt = files.robotsTxt ?? buildRobotsTxt();
  const sitemapXml = files.sitemapXml ?? buildSitemapXml(games);
  const llmsTxt = files.llmsTxt ?? buildLlmsTxt(games);

  problems.push(...validateRobotsTxt(robotsTxt));
  problems.push(...validateSitemapXml(sitemapXml, games));
  problems.push(...validateLlmsTxt(llmsTxt, games));

  let indexHtml = files.indexHtml;
  if (indexHtml === undefined) {
    try {
      indexHtml = readFileSync(DEFAULT_INDEX_HTML_PATH, 'utf8');
    } catch (err) {
      problems.push({
        file: 'index.html',
        message: `Failed to read index.html: ${(err as Error).message}`,
      });
    }
  }
  if (indexHtml !== undefined) {
    problems.push(...validateIndexHtml(indexHtml));
  }

  return {
    ok: problems.length === 0,
    problems,
  };
}
