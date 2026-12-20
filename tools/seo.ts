import { isPlayable, type GameCard } from '../schemas/game.ts';

export const HUB_URL = 'https://aramakes.github.io/ara-games/';
export const YOUTUBE_URL = 'https://www.youtube.com/@ARA_Makes';
export const GITHUB_ORG_URL = 'https://github.com/aramakes';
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
      'Yes. Every game is free to play with no ads, no in-app purchases, no accounts, and no personal data collected.',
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

export function buildLlmsTxt(games: GameCard[]): string {
  const live = games.filter((g) => isPlayable(g, false));
  const soon = games.filter((g) => !isPlayable(g, false));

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
    '- Free to play with no ads, no in-app purchases, and no accounts.',
    '- No personal data or tracking is collected ("Ara" only; no full names, school, or home details).',
    '',
    '## Technical Overview',
    '- Static web hub and games hosted on GitHub Pages (`aramakes.github.io`).',
    '- Shared coins and progress are stored locally in browser IndexedDB (`ara-games`) with zero backend.',
    '- Offline-capable PWA hub with service worker and web app manifest.',
    '',
    '## Official Links',
    `- Hub: ${HUB_URL}`,
    `- YouTube: ${YOUTUBE_URL}`,
    `- GitHub: ${GITHUB_ORG_URL}`,
    '',
  ].join('\n');
}

export function injectSeoIntoHtml(html: string, games: GameCard[]): string {
  const jsonLdScript = `<script type="application/ld+json">\n${buildJsonLd(games).replace(/</g, '\\u003c')}\n</script>`;
  const cardsHtml = renderStaticCards(games);
  return html
    .replace('<!-- SEO_JSONLD -->', jsonLdScript)
    .replace('<main id="grid"></main>', `<main id="grid">\n${cardsHtml}\n</main>`);
}
