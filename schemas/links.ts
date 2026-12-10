// The hub's optional links for parents, in public/links.json: where grown-ups can see which games are coming
// next ("New game drops") and how to support the channel ("Supporter pack"). Both start blank, and the footer
// banner in src/main.ts stays hidden until the owner fills them in. Only http(s) links are ever shown, so a
// half-filled or broken file hides the banner instead of publishing a dead or unsafe link.

export type ParentLinkField = 'dropListUrl' | 'supporterUrl';

export type HubLinks = {
  dropListUrl?: string; // a page listing upcoming game drops; blank or left out hides that link
  supporterUrl?: string; // a supporter pack page; blank or left out hides that link
};

export type ParentLink = { field: ParentLinkField; url: string };

const FIELDS: readonly ParentLinkField[] = ['dropListUrl', 'supporterUrl'];
const HTTP = /^https?:\/\/\S+$/i;

/** Filled in and safe to show: a string that starts with http:// or https:// (spaces around it are ignored). */
function isFilled(v: unknown): v is string {
  return typeof v === 'string' && HTTP.test(v.trim());
}

/** Problems with the config file. Blank is fine — it means "not filled in yet", so the link stays hidden — but a
 * filled value must be a link. Like the game cards, this runs in `npm run check` through the tests. */
export function linksErrors(l: HubLinks): string[] {
  if (!l || typeof l !== 'object') return ['links.json should hold a JSON object'];
  const out: string[] = [];
  for (const field of FIELDS) {
    const v = l[field];
    if (v === undefined) continue;
    if (typeof v === 'string' && v.trim() === '') continue;
    if (typeof v !== 'string' || !HTTP.test(v.trim())) out.push(`${field} should be a link starting with http:// or https://, or left blank`);
  }
  return out;
}

/** The links the footer shows: only the filled-in ones, trimmed. Blank, missing or broken ones are skipped, so
 * the banner hides whatever isn't ready and never shows a link that isn't http(s). */
export function bannerLinks(l: HubLinks): ParentLink[] {
  const out: ParentLink[] = [];
  if (!l || typeof l !== 'object') return out;
  for (const field of FIELDS) {
    const v = l[field];
    if (isFilled(v)) out.push({ field, url: v.trim() });
  }
  return out;
}