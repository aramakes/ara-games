import { describe, expect, it } from 'vitest';
import type { GameCard } from '../schemas/game.ts';
import {
  CLOUDFLARE_BEACON_TOKEN,
  FAQ_ITEMS,
  HUB_URL,
  INDEXNOW_KEY,
  ROOT_URL,
  buildJsonLd,
  buildLlmsFullTxt,
  buildLlmsTxt,
  buildRobotsTxt,
  buildRootLlmsTxt,
  buildRootSitemapXml,
  buildRssFeed,
  buildSitemapXml,
  extractYouTubeId,
  injectSeoIntoHtml,
  renderStaticCards,
} from './seo.ts';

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
  {
    id: 'early_gem',
    name: 'Early & <Safe>',
    tagline: 'Collect "gems" & <stars>.',
    url: 'https://aramakes.github.io/early-gem/',
    icon: 'early-gem.svg',
    status: 'live',
    accent: '#c77dff',
    openEarly: true,
  },
];

describe('renderStaticCards', () => {
  it('renders playable games with direct links and Play buttons, and hides non-playable URLs', () => {
    const html = renderStaticCards(SAMPLE_GAMES);
    expect(html).toContain('href="https://aramakes.github.io/particle-sandbox/"');
    expect(html).toContain('🎮 Play');
    expect(html).toContain('▶ Watch the video');
    expect(html).toContain('class="card soon"');
    expect(html).toContain('href="#coming-soon"');
    expect(html).not.toContain('https://aramakes.github.io/ara-world/');
    expect(html).not.toContain('https://aramakes.github.io/shape-shot/');
    expect(html).toContain('href="https://aramakes.github.io/early-gem/"');
  });

  it('escapes HTML special characters in names and taglines', () => {
    const html = renderStaticCards(SAMPLE_GAMES);
    expect(html).toContain('Early &amp; &lt;Safe&gt;');
    expect(html).toContain('Collect &quot;gems&quot; &amp; &lt;stars&gt;.');
  });
});

describe('buildJsonLd', () => {
  it('produces valid JSON-LD with CollectionPage, playable VideoGames, and FAQPage', () => {
    const parsed = JSON.parse(buildJsonLd(SAMPLE_GAMES)) as {
      '@context': string;
      '@graph': Array<Record<string, unknown>>;
    };
    expect(parsed['@context']).toBe('https://schema.org');
    const collection = parsed['@graph'][0];
    expect(collection['@type']).toBe('CollectionPage');
    expect(collection.isAccessibleForFree).toBe(true);
    expect(collection.sameAs).toEqual([
      'https://www.youtube.com/@ARA_Makes',
      'https://github.com/aramakes',
    ]);

    const mainEntity = collection.mainEntity as {
      '@type': string;
      itemListElement: Array<{ item: Record<string, unknown> }>;
    };
    expect(mainEntity['@type']).toBe('ItemList');
    expect(mainEntity.itemListElement).toHaveLength(2);
    expect(mainEntity.itemListElement[0].item.name).toBe('Particle Sandbox');
    expect(mainEntity.itemListElement[0].item.isAccessibleForFree).toBe(true);

    const faq = parsed['@graph'][1];
    expect(faq['@type']).toBe('FAQPage');
    expect(Array.isArray(faq.mainEntity)).toBe(true);
    expect((faq.mainEntity as unknown[]).length).toBe(4);

    const video = parsed['@graph'][2];
    expect(video['@type']).toBe('VideoObject');
    expect(video.name).toBe('Particle Sandbox — ARA Makes');
    expect(video.embedUrl).toBe('https://www.youtube.com/embed/w5TX0Nu4XVQ');
    expect(video.thumbnailUrl).toBe('https://i.ytimg.com/vi/w5TX0Nu4XVQ/hqdefault.jpg');
    expect(video.isFamilyFriendly).toBe(true);
    expect(parsed['@graph']).toHaveLength(3);
  });
});

describe('buildRobotsTxt', () => {
  it('allows major search and AI search bots and points to sitemap.xml', () => {
    const robots = buildRobotsTxt();
    for (const token of [
      'User-agent: *',
      'Googlebot',
      'Bingbot',
      'OAI-SearchBot',
      'ChatGPT-User',
      'PerplexityBot',
      'Claude-SearchBot',
      `Sitemap: ${HUB_URL}sitemap.xml`,
    ]) {
      expect(robots).toContain(token);
    }
  });
});

describe('buildSitemapXml', () => {
  it('includes hub URL and playable game URLs while excluding non-playable games', () => {
    const xml = buildSitemapXml(SAMPLE_GAMES);
    expect(xml).toContain(`<loc>${HUB_URL}</loc>`);
    expect(xml).toContain('<loc>https://aramakes.github.io/particle-sandbox/</loc>');
    expect(xml).toContain('<loc>https://aramakes.github.io/early-gem/</loc>');
    expect(xml).not.toContain('https://aramakes.github.io/ara-world/');
    expect(xml).not.toContain('https://aramakes.github.io/shape-shot/');
  });
});

describe('buildLlmsTxt', () => {
  it('lists live games with links, coming-soon games without URLs, and safety facts', () => {
    const llms = buildLlmsTxt(SAMPLE_GAMES);
    expect(llms).toContain('# ARA Games');
    expect(llms).toContain('[Particle Sandbox](https://aramakes.github.io/particle-sandbox/)');
    expect(llms).toContain('ARA World: Walk around a town, dress up and feed pets. (Coming soon)');
    expect(llms).not.toContain('https://aramakes.github.io/ara-world/');
    expect(llms).not.toContain('https://aramakes.github.io/shape-shot/');
    expect(llms).toContain('no ads, no in-app purchases, no accounts, no cookies, no cross-site tracking, and no personal data collected');
    expect(llms).toContain('Cloudflare Web Analytics');
    expect(llms).toContain('cookie-free');
    expect(llms).toContain('static.cloudflareinsights.com');
    expect(llms).toContain('Third-party analytics');
  });
});

describe('injectSeoIntoHtml', () => {
  it('injects escaped JSON-LD, prerendered cards, and Cloudflare beacon into index.html', () => {
    const template = '<html><head><!-- SEO_JSONLD --></head><body><main id="grid"></main></body></html>';
    const out = injectSeoIntoHtml(template, SAMPLE_GAMES);
    expect(out).toContain('<script type="application/ld+json">');
    expect(out).toContain('\\u003cstars>');
    expect(out).not.toContain('<!-- SEO_JSONLD -->');
    expect(out).toContain('<main id="grid">\n<a class="card"');
    expect(out).toContain(`data-cf-beacon='{"token": "${CLOUDFLARE_BEACON_TOKEN}"}'`);
  });

  it('handles formatted placeholder comments and main tags without dropping attributes or corrupting $ tokens', () => {
    const template = `<html><head><!--  SEO_JSONLD  --></head><body><main class='hub' id='grid'>\n</main></body></html>`;
    const dollarGames: GameCard[] = [
      {
        ...SAMPLE_GAMES[0],
        tagline: 'Win $& coins fast.',
      },
    ];
    const out = injectSeoIntoHtml(template, dollarGames);
    expect(out).toContain('Win $& coins fast.');
    expect(out).not.toContain('SEO_JSONLD');
    expect(out).toContain(`<main class='hub' id='grid'>\n<a class="card"`);
  });
});

describe('extractYouTubeId', () => {
  it('extracts IDs from youtu.be, watch?v=, and shorts URLs', () => {
    expect(extractYouTubeId('https://youtu.be/w5TX0Nu4XVQ')).toBe('w5TX0Nu4XVQ');
    expect(extractYouTubeId('https://www.youtube.com/watch?v=abc_123-XYZ')).toBe('abc_123-XYZ');
    expect(extractYouTubeId('https://www.youtube.com/shorts/short99')).toBe('short99');
    expect(extractYouTubeId(undefined)).toBeNull();
  });
});

describe('buildRssFeed', () => {
  it('emits valid RSS 2.0 items only for playable games', () => {
    const rss = buildRssFeed(SAMPLE_GAMES);
    expect(rss).toContain('<rss version="2.0"');
    expect(rss).toContain(`${HUB_URL}feed.xml`);
    expect(rss).toContain('<title>Particle Sandbox</title>');
    expect(rss).toContain('<title>Early &amp; &lt;Safe&gt;</title>');
    expect(rss).not.toContain('ARA World');
    expect(rss).not.toContain('Shape Shot');
  });
});

describe('buildRootSitemapXml', () => {
  it('includes root URL, hub URL, and all live game URLs regardless of playability', () => {
    const xml = buildRootSitemapXml(SAMPLE_GAMES);
    expect(xml).toContain(`<loc>${ROOT_URL}</loc>`);
    expect(xml).toContain(`<loc>${HUB_URL}</loc>`);
    expect(xml).toContain('<loc>https://aramakes.github.io/particle-sandbox/</loc>');
    expect(xml).toContain('<loc>https://aramakes.github.io/ara-world/</loc>');
    expect(xml).toContain('<loc>https://aramakes.github.io/early-gem/</loc>');
    expect(xml).not.toContain('https://aramakes.github.io/shape-shot/');
  });

  it('excludes non-live games (soon, archived, retired)', () => {
    const games: GameCard[] = [
      ...SAMPLE_GAMES,
      {
        id: 'old_game',
        name: 'Old Game',
        tagline: 'Retired puzzle prototype.',
        url: 'https://aramakes.github.io/old-game/',
        icon: 'old-game.svg',
        status: 'archived' as GameCard['status'],
        accent: '#888888',
      },
    ];
    const xml = buildRootSitemapXml(games);
    expect(xml).not.toContain('https://aramakes.github.io/old-game/');
    expect(xml).not.toContain('https://aramakes.github.io/shape-shot/');
  });
});

describe('buildRootLlmsTxt', () => {
  it('lists all live games with links, including non-playable ones without videos', () => {
    const llms = buildRootLlmsTxt(SAMPLE_GAMES);
    expect(llms).toContain('# ARA Makes Games');
    expect(llms).toContain('[Particle Sandbox](https://aramakes.github.io/particle-sandbox/)');
    expect(llms).toContain('[ARA World](https://aramakes.github.io/ara-world/)');
    expect(llms).toContain('[Early & <Safe>](https://aramakes.github.io/early-gem/)');
    expect(llms).not.toContain('https://aramakes.github.io/shape-shot/');
    expect(llms).toContain('Shape Shot: Tap the glowing shapes before they fade away. (Coming soon)');
  });

  it('includes safety and privacy section', () => {
    const llms = buildRootLlmsTxt(SAMPLE_GAMES);
    expect(llms).toContain('## Safety & Privacy');
    expect(llms).toContain('no ads, no in-app purchases, no accounts, no cookies, no cross-site tracking, and no personal data collected');
    expect(llms).toContain('Cloudflare Web Analytics');
    expect(llms).toContain('static.cloudflareinsights.com');
    expect(llms).toContain('Third-party analytics');
  });

  it('excludes archived and retired games', () => {
    const games: GameCard[] = [
      ...SAMPLE_GAMES,
      {
        id: 'old_game',
        name: 'Old Game',
        tagline: 'Retired puzzle prototype.',
        url: 'https://aramakes.github.io/old-game/',
        icon: 'old-game.svg',
        status: 'archived' as GameCard['status'],
        accent: '#888888',
      },
    ];
    const llms = buildRootLlmsTxt(games);
    expect(llms).not.toContain('Old Game');
  });
});

describe('buildLlmsFullTxt', () => {
  it('includes expanded game details, safety rules, and discovery links', () => {
    const full = buildLlmsFullTxt(SAMPLE_GAMES);
    expect(full).toContain('# ARA Games — Full Reference');
    expect(full).toContain('### Particle Sandbox');
    expect(full).toContain('ARA Makes Video: https://youtu.be/w5TX0Nu4XVQ');
    expect(full).toContain('Cloudflare Web Analytics');
    expect(full).toContain('cookie-free');
    expect(full).toContain('static.cloudflareinsights.com');
    expect(full).toContain('Third-party analytics');
    expect(full).toContain('no ads, no in-app purchases, no accounts, no cookies, no cross-site tracking, and no personal data collected');
    expect(full).toContain(`${HUB_URL}feed.xml`);
    expect(INDEXNOW_KEY).toMatch(/^[a-f0-9]{32}$/);
  });

  it('keeps FAQ_ITEMS aligned with Cloudflare Web Analytics disclosure', () => {
    const safetyFaq = FAQ_ITEMS.find((item) => item.question.includes('safe for kids'));
    expect(safetyFaq).toBeDefined();
    expect(safetyFaq?.answer).toContain('Cloudflare Web Analytics');
    expect(safetyFaq?.answer).toContain('static.cloudflareinsights.com');
    expect(safetyFaq?.answer).toContain('third-party');
    expect(safetyFaq?.answer).toContain('no cookies');
  });

  it('does not list archived/retired games as coming soon', () => {
    const archived = {
      ...SAMPLE_GAMES[2],
      id: 'old_game',
      name: 'Old Game',
      status: 'archived' as unknown as GameCard['status'],
    };
    const full = buildLlmsFullTxt([...SAMPLE_GAMES, archived]);
    expect(full).not.toContain('Old Game');
    expect(buildLlmsTxt([...SAMPLE_GAMES, archived])).not.toContain('Old Game');
  });
});
