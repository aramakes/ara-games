import { isPlayable, type GameCard } from '../schemas/game.ts';

export const HUB_URL = 'https://aramakes.github.io/ara-games/';
export const ROOT_URL = 'https://aramakes.github.io/';
export const YOUTUBE_URL = 'https://www.youtube.com/@ARA_Makes';
export const GITHUB_ORG_URL = 'https://github.com/aramakes';
export const INDEXNOW_KEY = 'a4a9a3e51f0b4c8d9e2f7a1c6b3d8e50';
export const CLOUDFLARE_BEACON_TOKEN = '504e2c02cff5484c8492e10f00df7e23';
export const CLOUDFLARE_BEACON_SCRIPT =
  `<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token": "${CLOUDFLARE_BEACON_TOKEN}"}'></script>`;
export const HUB_TITLE = 'ARA Games — Free, Ad-Free Browser Games for Kids';
export const HUB_DESCRIPTION =
  "Play free, ad-free browser games for kids made from Ara's notebook ideas. No accounts, no downloads, and no in-app purchases — works on phones, tablets, and computers.";

export type FaqItem = {
  question: string;
  answer: string;
};

export const FAQ_ITEMS: readonly FaqItem[] = [
  {
    question: 'What is ARA Games?',
    answer:
      "ARA Games is a hub of free browser games turned from Ara's notebook sketches into playable web games, featured on the ARA Makes YouTube channel.",
  },
  {
    question: 'Are ARA Games free and safe for kids?',
    answer:
      'Yes. Every game is free to play with no ads, no in-app purchases, no user accounts, and no cookies. The games do not store personal information; the site uses third-party, cookie-free Cloudflare Web Analytics (static.cloudflareinsights.com) only for anonymous, aggregate traffic metrics.',
  },
  {
    question: 'What devices do ARA Games work on?',
    answer:
      'The games run directly in any modern web browser on phones, tablets, Chromebooks, laptops, and desktops with no downloads required.',
  },
  {
    question: 'How do coins work across games?',
    answer:
      'Coins and progress are saved locally in your browser using IndexedDB so they carry between games without creating an account.',
  },
];

export const GAME_GENRES: Readonly<Record<string, string>> = {
  particle_sandbox: 'Sandbox',
  ara_world: 'Life Simulation',
  case_studio: 'Creative DIY',
  ara_driving: 'Driving',
  cat_crates: 'Adventure',
  nail_paint_diy: 'Creative DIY',
  shape_shot: 'Arcade',
};

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function genreFor(id: string): string {
  return GAME_GENRES[id] ?? 'Browser Game';
}

export function extractYouTubeId(url?: string): string | null {
  if (!url) return null;
  const m =
    /^https:\/\/(?:www\.youtube\.com\/(?:watch\?v=|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]+)/.exec(
      url.trim(),
    );
  return m ? m[1] : null;
}

export function renderStaticCards(games: GameCard[]): string {
  return games
    .map((g) => {
      const open = isPlayable(g, false);
      const accent = escapeHtml(g.accent);
      const icon = escapeHtml(g.icon);
      const name = escapeHtml(g.name);
      const tagline = escapeHtml(g.tagline);

      if (!open) {
        return (
          `<a class="card soon" style="--accent: ${accent}" href="#coming-soon">` +
          `<img src="${icon}" alt="" />` +
          `<h2>${name}</h2>` +
          `<p>${tagline}</p>` +
          `<span class="meta">coming soon</span>` +
          `</a>`
        );
      }

      const watchBtn = g.video ? `<span class="btn watch">▶ Watch the video</span>` : '';
      return (
        `<a class="card" style="--accent: ${accent}" href="${escapeHtml(g.url)}">` +
        `<img src="${icon}" alt="" />` +
        `<h2>${name}</h2>` +
        `<p>${tagline}</p>` +
        `<span class="meta">new</span>` +
        `<div class="actions"><span class="btn play-game">🎮 Play</span>${watchBtn}</div>` +
        `</a>`
      );
    })
    .join('\n');
}

export function buildJsonLd(games: GameCard[]): string {
  const playable = games.filter((g) => isPlayable(g, false));
  const videos = playable.flatMap((g) => {
    const id = extractYouTubeId(g.video);
    if (!id) return [];
    return [
      {
        '@type': 'VideoObject',
        name: `${g.name} — ARA Makes`,
        description: g.tagline,
        thumbnailUrl: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
        contentUrl: g.video,
        embedUrl: `https://www.youtube.com/embed/${id}`,
        isFamilyFriendly: true,
        publisher: {
          '@type': 'Organization',
          name: 'ARA Makes',
          url: YOUTUBE_URL,
        },
      },
    ];
  });

  const graph = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        '@id': HUB_URL,
        url: HUB_URL,
        name: 'ARA Games',
        description: HUB_DESCRIPTION,
        inLanguage: 'en',
        isAccessibleForFree: true,
        sameAs: [YOUTUBE_URL, GITHUB_ORG_URL],
        mainEntity: {
          '@type': 'ItemList',
          itemListElement: playable.map((g, index) => ({
            '@type': 'ListItem',
            position: index + 1,
            item: {
              '@type': 'VideoGame',
              name: g.name,
              description: g.tagline,
              url: g.url,
              image: `${HUB_URL}${g.icon}`,
              genre: genreFor(g.id),
              applicationCategory: 'Game',
              operatingSystem: 'Web Browser',
              playMode: 'SinglePlayer',
              isAccessibleForFree: true,
              offers: {
                '@type': 'Offer',
                price: '0',
                priceCurrency: 'USD',
              },
            },
          })),
        },
      },
      {
        '@type': 'FAQPage',
        mainEntity: FAQ_ITEMS.map((item) => ({
          '@type': 'Question',
          name: item.question,
          acceptedAnswer: {
            '@type': 'Answer',
            text: item.answer,
          },
        })),
      },
      ...videos,
    ],
  };
  return JSON.stringify(graph, null, 2);
}

const AI_AND_SEARCH_BOTS = [
  'Googlebot',
  'Bingbot',
  'OAI-SearchBot',
  'ChatGPT-User',
  'PerplexityBot',
  'ClaudeBot',
  'Claude-SearchBot',
  'GPTBot',
  'Google-Extended',
] as const;

export function buildRobotsTxt(): string {
  const stanzas = [
    'User-agent: *\nAllow: /',
    ...AI_AND_SEARCH_BOTS.map((bot) => `User-agent: ${bot}\nAllow: /`),
  ];
  return `${stanzas.join('\n\n')}\n\nSitemap: ${HUB_URL}sitemap.xml\n`;
}

export function buildSitemapXml(games: GameCard[]): string {
  const urls = [
    HUB_URL,
    ...games.filter((g) => isPlayable(g, false)).map((g) => g.url),
  ];
  const entries = urls.map((u) => `  <url>\n    <loc>${escapeHtml(u)}</loc>\n  </url>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries}\n</urlset>\n`;
}

export function buildRootSitemapXml(games: GameCard[]): string {
  const live = games.filter((g) => g.status === 'live');
  const urls = [ROOT_URL, HUB_URL, ...live.map((g) => g.url)];
  const entries = urls.map((u) => `  <url>\n    <loc>${escapeHtml(u)}</loc>\n  </url>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries}\n</urlset>\n`;
}

export function isComingSoon(g: GameCard): boolean {
  return !isPlayable(g, false) && (g.status === 'live' || g.status === 'soon');
}

export function buildLlmsTxt(games: GameCard[]): string {
  const live = games.filter((g) => isPlayable(g, false));
  const soon = games.filter((g) => isComingSoon(g));

  const liveLines = live.map((g) => {
    const videoPart = g.video ? ` (Video: ${g.video})` : '';
    return `- [${g.name}](${g.url}): ${g.tagline} Genre: ${genreFor(g.id)}.${videoPart}`;
  });

  const soonLines = soon.map((g) => `- ${g.name}: ${g.tagline} (Coming soon)`);

  return [
    '# ARA Games',
    '',
    `> ${HUB_DESCRIPTION}`,
    '',
    '## Live Games',
    ...(liveLines.length ? liveLines : ['- No live games yet.']),
    '',
    '## Coming Soon',
    ...(soonLines.length ? soonLines : ['- None right now.']),
    '',
    '## Safety & Privacy',
    '- Free to play with no ads, no in-app purchases, no accounts, no cookies, no cross-site tracking, and no personal data collected.',
    '- Third-party analytics: production builds load the cookie-free Cloudflare Web Analytics beacon (`static.cloudflareinsights.com`) strictly for anonymous, aggregate traffic and performance metrics (page views, referrers, and Core Web Vitals); IP addresses are discarded at the edge with no fingerprinting or user profiles.',
    '',
    '## Technical Overview',
    '- Static web hub and games hosted on GitHub Pages (`aramakes.github.io`).',
    '- Shared coins and progress are stored locally in browser IndexedDB (`ara-games`) with zero backend.',
    '- Offline-capable PWA hub with service worker and web app manifest.',
    '',
    '## Official Links',
    `- Hub: ${HUB_URL}`,
    `- Full reference: ${HUB_URL}llms-full.txt`,
    `- RSS feed: ${HUB_URL}feed.xml`,
    `- YouTube: ${YOUTUBE_URL}`,
    `- GitHub: ${GITHUB_ORG_URL}`,
    '',
  ].join('\n');
}

export function buildRootLlmsTxt(games: GameCard[]): string {
  const live = games.filter((g) => g.status === 'live');
  const soon = games.filter((g) => g.status === 'soon');

  const liveLines = live.map((g) => {
    const videoPart = g.video ? ` (Video: ${g.video})` : '';
    return `- [${g.name}](${g.url}): ${g.tagline} Genre: ${genreFor(g.id)}.${videoPart}`;
  });

  const soonLines = soon.map((g) => `- ${g.name}: ${g.tagline} (Coming soon)`);

  return [
    '# ARA Makes Games',
    '',
    `> Free, ad-free browser games for kids made from Ara's notebook ideas. No accounts, no downloads, and no in-app purchases.`,
    '',
    '## Live Games',
    ...(liveLines.length ? liveLines : ['- No live games yet.']),
    '',
    '## Coming Soon',
    ...(soonLines.length ? soonLines : ['- None right now.']),
    '',
    '## Safety & Privacy',
    '- Free to play with no ads, no in-app purchases, no accounts, no cookies, no cross-site tracking, and no personal data collected.',
    '- Third-party analytics: production builds load the cookie-free Cloudflare Web Analytics beacon (`static.cloudflareinsights.com`) strictly for anonymous, aggregate traffic and performance metrics (page views, referrers, and Core Web Vitals); IP addresses are discarded at the edge with no fingerprinting or user profiles.',
    '',
    '## Technical Overview',
    '- Static web games hosted on GitHub Pages (`aramakes.github.io`).',
    '- Shared coins and progress are stored locally in browser IndexedDB with zero backend.',
    '',
    '## Official Links',
    `- Hub: ${HUB_URL}`,
    `- YouTube: ${YOUTUBE_URL}`,
    `- GitHub: ${GITHUB_ORG_URL}`,
    '',
  ].join('\n');
}

export function buildLlmsFullTxt(games: GameCard[]): string {
  const live = games.filter((g) => isPlayable(g, false));
  const soon = games.filter((g) => isComingSoon(g));

  const liveSections = live.map((g) => {
    const lines = [
      `### ${g.name}`,
      `- Play URL: ${g.url}`,
      `- Genre: ${genreFor(g.id)}`,
      `- Summary: ${g.tagline}`,
      `- Platform: Any modern desktop or mobile web browser (no download or account required)`,
    ];
    if (g.video) lines.push(`- ARA Makes Video: ${g.video}`);
    return lines.join('\n');
  });

  const soonLines = soon.map(
    (g) => `- **${g.name}** (${genreFor(g.id)}): ${g.tagline} — coming soon.`,
  );

  return [
    '# ARA Games — Full Reference',
    '',
    `> ${HUB_DESCRIPTION}`,
    '',
    'ARA Games is the central web hub for free, kid-safe browser games created from Ara’s notebook ideas and featured on the ARA Makes YouTube channel.',
    '',
    '## Live Playable Games',
    ...(liveSections.length ? liveSections : ['No live games yet.']),
    '',
    '## Upcoming Games',
    ...(soonLines.length ? soonLines : ['- None right now.']),
    '',
    '## Safety, Privacy & Kid-Friendliness',
    '- 100% free to play: no ads, no in-app purchases, no accounts, no cookies, no cross-site tracking, and no personal data collected.',
    '- Zero accounts or login walls: players start playing immediately.',
    '- Third-party analytics: production builds load the cookie-free Cloudflare Web Analytics beacon (`static.cloudflareinsights.com`) strictly for anonymous, aggregate traffic and performance metrics (page views, referrers, and Core Web Vitals); IP addresses are discarded at the edge with no fingerprinting or user profiles.',
    '',
    '## Technical Architecture',
    '- Hosted statically on GitHub Pages (`aramakes.github.io/ara-games/`).',
    '- Zero backend: shared coins and game progress are stored locally in browser IndexedDB (`ara-games`).',
    '- Offline-capable PWA hub with service worker (`sw.js`) and web app manifest (`manifest.webmanifest`).',
    '',
    '## Discovery & Feeds',
    `- Hub: ${HUB_URL}`,
    `- Sitemap: ${HUB_URL}sitemap.xml`,
    `- RSS Feed: ${HUB_URL}feed.xml`,
    `- Summary llms.txt: ${HUB_URL}llms.txt`,
    `- YouTube: ${YOUTUBE_URL}`,
    `- GitHub: ${GITHUB_ORG_URL}`,
    '',
  ].join('\n');
}

export function buildRssFeed(games: GameCard[]): string {
  const live = games.filter((g) => isPlayable(g, false));
  const items = live
    .map(
      (g) =>
        `  <item>\n` +
        `    <title>${escapeHtml(g.name)}</title>\n` +
        `    <link>${escapeHtml(g.url)}</link>\n` +
        `    <guid isPermaLink="true">${escapeHtml(g.url)}</guid>\n` +
        `    <description>${escapeHtml(g.tagline)}</description>\n` +
        `    <category>${escapeHtml(genreFor(g.id))}</category>\n` +
        `  </item>`,
    )
    .join('\n');

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    '<channel>',
    `  <title>${escapeHtml(HUB_TITLE)}</title>`,
    `  <link>${escapeHtml(HUB_URL)}</link>`,
    `  <atom:link href="${escapeHtml(`${HUB_URL}feed.xml`)}" rel="self" type="application/rss+xml" />`,
    `  <description>${escapeHtml(HUB_DESCRIPTION)}</description>`,
    '  <language>en</language>',
    ...(items ? [items] : []),
    '</channel>',
    '</rss>',
    '',
  ].join('\n');
}

export function injectSeoIntoHtml(html: string, games: GameCard[]): string {
  const jsonLdScript = `<script type="application/ld+json">\n${buildJsonLd(games).replace(/</g, '\\u003c')}\n</script>`;
  const cardsHtml = renderStaticCards(games);
  return html
    .replace(/<!--\s*SEO_JSONLD\s*-->/, () => jsonLdScript)
    .replace(
      /(<main\b[^>]*\bid=(?:"grid"|'grid'|grid)(?=[\s>/])[^>]*>)\s*(<\/main>)/i,
      (_, open: string, close: string) => `${open}\n${cardsHtml}\n${close}`,
    )
    .replace(/<\/body>/i, () => `  ${CLOUDFLARE_BEACON_SCRIPT}\n  </body>`);
}
