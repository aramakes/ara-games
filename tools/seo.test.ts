import { describe, expect, it } from 'vitest';
import type { GameCard } from '../schemas/game.ts';
import {
  HUB_URL,
  buildJsonLd,
  buildLlmsTxt,
  buildRobotsTxt,
  buildSitemapXml,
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
    expect(llms).toContain('no ads, no in-app purchases, and no accounts');
  });
});

describe('injectSeoIntoHtml', () => {
  it('injects escaped JSON-LD and prerendered cards into index.html', () => {
    const template = '<html><head><!-- SEO_JSONLD --></head><body><main id="grid"></main></body></html>';
    const out = injectSeoIntoHtml(template, SAMPLE_GAMES);
    expect(out).toContain('<script type="application/ld+json">');
    expect(out).toContain('\\u003cstars>');
    expect(out).not.toContain('<!-- SEO_JSONLD -->');
    expect(out).toContain('<main id="grid">\n<a class="card"');
  });
});
