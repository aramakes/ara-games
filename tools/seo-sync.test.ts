import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { GameCard, GameStatus } from '../schemas/game.ts';
import {
  HUB_URL,
  buildLlmsTxt,
  buildRobotsTxt,
  buildSitemapXml,
} from './seo.ts';
import {
  validateIndexHtml,
  validateLlmsTxt,
  validateRobotsTxt,
  validateSeoSync,
  validateSitemapXml,
} from './seo-sync.ts';

const SAMPLE_GAMES: GameCard[] = [
  {
    id: 'particle_sandbox',
    name: 'Particle Sandbox',
    tagline: 'Paint sand, water, fire, and walls to play.',
    url: 'https://aramakes.github.io/particle-sandbox/',
    icon: 'particle-sandbox.svg',
    status: 'live',
    accent: '#5ef2ff',
    video: 'https://youtu.be/w5TX0Nu4XVQ',
  },
  {
    id: 'ara_world',
    name: 'ARA World',
    tagline: 'Walk around a town, dress up and feed pets.',
    url: 'https://aramakes.github.io/ara-world/',
    icon: 'world.svg',
    status: 'live',
    accent: '#ff8fb8',
  },
  {
    id: 'shape_shot',
    name: 'Shape Shot',
    tagline: 'Tap the glowing shapes before they fade away.',
    url: 'https://aramakes.github.io/shape-shot/',
    icon: 'shape-shot.svg',
    status: 'soon',
    accent: '#39e75f',
  },
];

describe('validateRobotsTxt', () => {
  it('passes for a valid robots.txt', () => {
    const problems = validateRobotsTxt(buildRobotsTxt());
    expect(problems).toEqual([]);
  });

  it('fails when Sitemap directive is missing', () => {
    const problems = validateRobotsTxt('User-agent: *\nAllow: /\n');
    expect(problems).toHaveLength(1);
    expect(problems[0].file).toBe('robots.txt');
    expect(problems[0].message).toContain('Sitemap');
  });

  it('fails when Sitemap URL is wrong', () => {
    const problems = validateRobotsTxt(`User-agent: *\nAllow: /\nSitemap: https://wrong.com/sitemap.xml\n`);
    expect(problems).toHaveLength(1);
    expect(problems[0].message).toContain('Sitemap');
  });

  it('fails when User-agent stanza is missing', () => {
    const problems = validateRobotsTxt(`Sitemap: ${HUB_URL}sitemap.xml\n`);
    expect(problems.some((p) => p.message.includes('User-agent'))).toBe(true);
  });

  it('fails when Allow directive is missing', () => {
    const problems = validateRobotsTxt(`User-agent: *\nSitemap: ${HUB_URL}sitemap.xml\n`);
    expect(problems.some((p) => p.message.includes('Allow'))).toBe(true);
  });

  it('accepts harmless whitespace, CRLF, and directive casing changes', () => {
    const robots = `user-agent:  *  \r\nallow:  /  \r\nsitemap:   ${HUB_URL}sitemap.xml  \r\n`;
    expect(validateRobotsTxt(robots)).toEqual([]);
  });

  it('ignores commented-out directives and rejects suffix-only sitemap matches', () => {
    const robots = `# User-agent: *\n# Allow: /\nSitemap: ${HUB_URL}sitemap.xml.bak\n`;
    const problems = validateRobotsTxt(robots);
    expect(problems).toHaveLength(3);
  });
});

describe('validateSitemapXml', () => {
  it('passes for a valid sitemap.xml', () => {
    const problems = validateSitemapXml(buildSitemapXml(SAMPLE_GAMES), SAMPLE_GAMES);
    expect(problems).toEqual([]);
  });

  it('fails when hub URL is missing', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n</urlset>\n`;
    const problems = validateSitemapXml(xml, SAMPLE_GAMES);
    expect(problems.some((p) => p.message.includes('hub URL'))).toBe(true);
  });

  it('fails when a playable game URL is missing', () => {
    const xml = buildSitemapXml(SAMPLE_GAMES).replace(
      '<loc>https://aramakes.github.io/particle-sandbox/</loc>',
      '',
    );
    const problems = validateSitemapXml(xml, SAMPLE_GAMES);
    expect(problems.some((p) => p.message.includes('particle-sandbox'))).toBe(true);
  });

  it('fails when a non-playable game URL is present', () => {
    const xml = buildSitemapXml(SAMPLE_GAMES).replace(
      '</urlset>',
      '  <url>\n    <loc>https://aramakes.github.io/shape-shot/</loc>\n  </url>\n</urlset>',
    );
    const problems = validateSitemapXml(xml, SAMPLE_GAMES);
    expect(problems.some((p) => p.message.includes('Should NOT include'))).toBe(true);
  });

  it('fails when XML declaration is missing', () => {
    const xml = buildSitemapXml(SAMPLE_GAMES).replace('<?xml version="1.0" encoding="UTF-8"?>\n', '');
    const problems = validateSitemapXml(xml, SAMPLE_GAMES);
    expect(problems.some((p) => p.message.includes('XML declaration'))).toBe(true);
  });

  it('fails when urlset namespace is wrong', () => {
    const xml = buildSitemapXml(SAMPLE_GAMES).replace(
      'http://www.sitemaps.org/schemas/sitemap/0.9',
      'http://wrong.namespace/',
    );
    const problems = validateSitemapXml(xml, SAMPLE_GAMES);
    expect(problems.some((p) => p.message.includes('urlset'))).toBe(true);
  });

  it('accepts harmless XML formatting changes (single quotes, attribute order, whitespace)', () => {
    const xml = `<?xml  encoding='utf-8'  version='1.0' ?>\n<urlset\n  xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"\n  xmlns='http://www.sitemaps.org/schemas/sitemap/0.9'\n>\n  <url><loc>  ${HUB_URL}  </loc></url>\n  <url><loc>\n    https://aramakes.github.io/particle-sandbox/\n  </loc></url>\n</urlset>\n`;
    expect(validateSitemapXml(xml, SAMPLE_GAMES)).toEqual([]);
  });

  it('ignores commented-out non-playable URLs in sitemap.xml', () => {
    const xml = buildSitemapXml(SAMPLE_GAMES).replace(
      '</urlset>',
      '  <!-- <url><loc>https://aramakes.github.io/shape-shot/</loc></url> -->\n</urlset>',
    );
    expect(validateSitemapXml(xml, SAMPLE_GAMES)).toEqual([]);
  });
});

describe('validateLlmsTxt', () => {
  it('passes for a valid llms.txt', () => {
    const problems = validateLlmsTxt(buildLlmsTxt(SAMPLE_GAMES), SAMPLE_GAMES);
    expect(problems).toEqual([]);
  });

  it('fails when heading is missing', () => {
    const llms = buildLlmsTxt(SAMPLE_GAMES).replace('# ARA Games\n', '');
    const problems = validateLlmsTxt(llms, SAMPLE_GAMES);
    expect(problems.some((p) => p.message.includes('# ARA Games'))).toBe(true);
  });

  it('fails when a playable game link is missing', () => {
    const llms = buildLlmsTxt(SAMPLE_GAMES).replace(
      '[Particle Sandbox](https://aramakes.github.io/particle-sandbox/)',
      'Particle Sandbox',
    );
    const problems = validateLlmsTxt(llms, SAMPLE_GAMES);
    expect(problems.some((p) => p.message.includes('playable game link'))).toBe(true);
  });

  it('fails when a non-playable game URL is present', () => {
    const llms = buildLlmsTxt(SAMPLE_GAMES) + '\nhttps://aramakes.github.io/shape-shot/\n';
    const problems = validateLlmsTxt(llms, SAMPLE_GAMES);
    expect(problems.some((p) => p.message.includes('Should NOT include'))).toBe(true);
  });

  it('fails when coming-soon entry is missing', () => {
    const llms = buildLlmsTxt(SAMPLE_GAMES).replace(
      'Shape Shot: Tap the glowing shapes before they fade away. (Coming soon)',
      'Shape Shot',
    );
    const problems = validateLlmsTxt(llms, SAMPLE_GAMES);
    expect(problems.some((p) => p.message.includes('coming-soon entry'))).toBe(true);
  });

  it('fails when Live Games section is missing', () => {
    const llms = buildLlmsTxt(SAMPLE_GAMES).replace('## Live Games\n', '');
    const problems = validateLlmsTxt(llms, SAMPLE_GAMES);
    expect(problems.some((p) => p.message.includes('## Live Games'))).toBe(true);
  });

  it('fails when Coming Soon section is missing', () => {
    const llms = buildLlmsTxt(SAMPLE_GAMES).replace('## Coming Soon\n', '');
    const problems = validateLlmsTxt(llms, SAMPLE_GAMES);
    expect(problems.some((p) => p.message.includes('## Coming Soon'))).toBe(true);
  });

  it('fails when Safety & Privacy section is missing', () => {
    const llms = buildLlmsTxt(SAMPLE_GAMES).replace('## Safety & Privacy\n', '');
    const problems = validateLlmsTxt(llms, SAMPLE_GAMES);
    expect(problems.some((p) => p.message.includes('## Safety & Privacy'))).toBe(true);
  });

  it('fails when hub URL is missing', () => {
    const llms = buildLlmsTxt(SAMPLE_GAMES).replaceAll(HUB_URL, 'https://wrong.com/');
    const problems = validateLlmsTxt(llms, SAMPLE_GAMES);
    expect(problems.some((p) => p.message.includes('hub URL'))).toBe(true);
  });

  it('fails when full reference link is missing', () => {
    const llms = buildLlmsTxt(SAMPLE_GAMES).replace(`${HUB_URL}llms-full.txt`, 'https://wrong.com/llms-full.txt');
    const problems = validateLlmsTxt(llms, SAMPLE_GAMES);
    expect(problems.some((p) => p.message.includes('full reference'))).toBe(true);
  });

  it('fails when RSS feed reference is missing', () => {
    const llms = buildLlmsTxt(SAMPLE_GAMES).replace(`${HUB_URL}feed.xml`, 'https://wrong.com/feed.xml');
    const problems = validateLlmsTxt(llms, SAMPLE_GAMES);
    expect(problems.some((p) => p.message.includes('RSS feed'))).toBe(true);
  });

  it('fails when hub URL line is removed even if sub-URLs still contain the prefix', () => {
    const llms = buildLlmsTxt(SAMPLE_GAMES).replace(`- Hub: ${HUB_URL}\n`, '');
    const problems = validateLlmsTxt(llms, SAMPLE_GAMES);
    expect(problems.some((p) => p.message.includes('hub URL'))).toBe(true);
  });

  it('accepts harmless whitespace and casing variations in llms.txt entries', () => {
    const llms = buildLlmsTxt(SAMPLE_GAMES)
      .replace('# ARA Games', '#   ARA   Games  ')
      .replace('[Particle Sandbox](https://aramakes.github.io/particle-sandbox/)', '[ Particle  Sandbox ]( https://aramakes.github.io/particle-sandbox/ )')
      .replace('Shape Shot: Tap the glowing shapes before they fade away. (Coming soon)', 'Shape Shot:   Tap the glowing shapes before they fade away.  (coming  soon)');
    expect(validateLlmsTxt(llms, SAMPLE_GAMES)).toEqual([]);
  });

  it('does not require coming-soon entries for other non-playable statuses like archived or retired', () => {
    const games: GameCard[] = [
      ...SAMPLE_GAMES,
      {
        id: 'old_game',
        name: 'Old Game',
        tagline: 'Retired puzzle prototype.',
        url: 'https://aramakes.github.io/old-game/',
        icon: 'old-game.svg',
        status: 'archived' as GameStatus,
        accent: '#888888',
      },
      {
        id: 'legacy_game',
        name: 'Legacy Game',
        tagline: 'No longer maintained.',
        url: 'https://aramakes.github.io/legacy-game/',
        icon: 'legacy-game.svg',
        status: 'retired' as GameStatus,
        accent: '#666666',
      },
    ];
    expect(validateLlmsTxt(buildLlmsTxt(games), games)).toEqual([]);

    const withArchivedNote = `${buildLlmsTxt(games)}\n- Old Game: Retired puzzle prototype. (Archived)\n`;
    expect(validateLlmsTxt(withArchivedNote, games)).toEqual([]);

    const leaked = buildLlmsTxt(games) + '\nhttps://aramakes.github.io/old-game/?ref=1\n';
    const problems = validateLlmsTxt(leaked, games);
    expect(problems.some((p) => p.message.includes('Should NOT include') && p.message.includes('Old Game'))).toBe(true);
  });
});

describe('validateIndexHtml', () => {
  const VALID_HTML = `<!doctype html>
<html lang="en">
  <head>
    <link rel="canonical" href="${HUB_URL}" />
    <link rel="alternate" type="application/rss+xml" title="ARA Games" href="feed.xml" />
    <meta property="og:url" content="${HUB_URL}" />
    <!-- SEO_JSONLD -->
  </head>
  <body>
    <main id="grid"></main>
  </body>
</html>`;

  it('passes for valid index.html', () => {
    const problems = validateIndexHtml(VALID_HTML);
    expect(problems).toEqual([]);
  });

  it('fails when canonical link is missing', () => {
    const html = VALID_HTML.replace(`<link rel="canonical" href="${HUB_URL}" />`, '');
    const problems = validateIndexHtml(html);
    expect(problems.some((p) => p.message.includes('canonical'))).toBe(true);
  });

  it('fails when canonical URL is wrong', () => {
    const html = VALID_HTML.replace(HUB_URL, 'https://wrong.com/');
    const problems = validateIndexHtml(html);
    expect(problems.some((p) => p.message.includes('canonical'))).toBe(true);
  });

  it('fails when og:url is missing', () => {
    const html = VALID_HTML.replace(`<meta property="og:url" content="${HUB_URL}" />`, '');
    const problems = validateIndexHtml(html);
    expect(problems.some((p) => p.message.includes('og:url'))).toBe(true);
  });

  it('fails when SEO_JSONLD placeholder is missing', () => {
    const html = VALID_HTML.replace('<!-- SEO_JSONLD -->', '');
    const problems = validateIndexHtml(html);
    expect(problems.some((p) => p.message.includes('SEO_JSONLD'))).toBe(true);
  });

  it('fails when grid placeholder is missing', () => {
    const html = VALID_HTML.replace('<main id="grid"></main>', '<main></main>');
    const problems = validateIndexHtml(html);
    expect(problems.some((p) => p.message.includes('grid'))).toBe(true);
  });

  it('fails when RSS alternate link is missing', () => {
    const html = VALID_HTML.replace(/<link rel="alternate"[^>]*>/, '');
    const problems = validateIndexHtml(html);
    expect(problems.some((p) => p.message.includes('RSS'))).toBe(true);
  });

  it('accepts harmless HTML formatting changes (attribute order, quotes, whitespace, casing)', () => {
    const html = `<!doctype html>
<html>
  <head>
    <LINK
      href='${HUB_URL}'
      rel="canonical"
    >
    <link href='feed.xml' title='ARA Games' type='APPLICATION/RSS+XML; charset=utf-8' rel='alternate feed'/>
    <META content='${HUB_URL}' property='og:url'>
    <!--   SEO_JSONLD   -->
  </head>
  <body>
    <main class="hub" id=grid>
    </main>
  </body>
</html>`;
    expect(validateIndexHtml(html)).toEqual([]);
  });

  it('ignores tags inside HTML comments, script, and style blocks', () => {
    const html = `<!doctype html>
<html>
  <head>
    <!-- <link rel="canonical" href="${HUB_URL}" /> -->
    <!-- <meta property="og:url" content="${HUB_URL}" /> -->
    <style>/* <link rel="alternate" type="application/rss+xml" href="feed.xml" /> */</style>
    <script>const x = '<main id="grid"></main>';</script>
  </head>
  <body></body>
</html>`;
    const problems = validateIndexHtml(html);
    expect(problems).toHaveLength(5);
  });
});

describe('validateSeoSync', () => {
  it('passes when generated files and real index.html are in sync', () => {
    const realGames = JSON.parse(
      readFileSync(new URL('../public/games.json', import.meta.url), 'utf8'),
    ) as GameCard[];
    const result = validateSeoSync(realGames);
    expect(result.ok).toBe(true);
    expect(result.problems).toEqual([]);
  });

  it('returns ok when games list is empty and real index.html is valid', () => {
    const result = validateSeoSync([]);
    expect(result.ok).toBe(true);
    expect(result.problems).toEqual([]);
  });

  it('catches index.html drift in validateSeoSync', () => {
    const result = validateSeoSync(SAMPLE_GAMES, {
      indexHtml: '<!doctype html><html><head></head><body><main></main></body></html>',
    });
    expect(result.ok).toBe(false);
    expect(result.problems.some((p) => p.file === 'index.html' && p.message.includes('canonical'))).toBe(true);
    expect(result.problems.some((p) => p.file === 'index.html' && p.message.includes('SEO_JSONLD'))).toBe(true);
  });

  it('catches drift when explicit robots, sitemap, or llms contents are provided', () => {
    const result = validateSeoSync(SAMPLE_GAMES, {
      robotsTxt: 'User-agent: *\nAllow: /\n',
      sitemapXml: '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>',
      llmsTxt: '# ARA Games\n',
    });
    expect(result.ok).toBe(false);
    expect(result.problems.some((p) => p.file === 'robots.txt')).toBe(true);
    expect(result.problems.some((p) => p.file === 'sitemap.xml')).toBe(true);
    expect(result.problems.some((p) => p.file === 'llms.txt')).toBe(true);
  });
});
