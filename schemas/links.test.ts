import { describe, expect, it } from 'vitest';
import onDisk from '../public/links.json';
import { bannerLinks, linksErrors, type HubLinks } from './links.ts';

describe('parent links config', () => {
  it('accepts the file as it is on disk', () => {
    expect(linksErrors(onDisk as HubLinks)).toEqual([]);
  });

  // The placeholders ship blank, so the published site shows no footer until the owner fills them in.
  it('starts blank, so the footer banner is hidden', () => {
    expect(bannerLinks(onDisk as HubLinks)).toEqual([]);
    expect(bannerLinks({})).toEqual([]);
    expect(bannerLinks({ dropListUrl: '', supporterUrl: '' })).toEqual([]);
    expect(bannerLinks({ dropListUrl: '   ' })).toEqual([]);
  });

  it('shows only the links that are filled in', () => {
    expect(bannerLinks({ dropListUrl: 'https://example.com/drops' })).toEqual([{ field: 'dropListUrl', url: 'https://example.com/drops' }]);
    expect(bannerLinks({ supporterUrl: 'https://example.com/support' })).toEqual([{ field: 'supporterUrl', url: 'https://example.com/support' }]);
    expect(bannerLinks({ dropListUrl: 'https://a.example/drops', supporterUrl: 'https://b.example/support' })).toEqual([
      { field: 'dropListUrl', url: 'https://a.example/drops' },
      { field: 'supporterUrl', url: 'https://b.example/support' },
    ]);
  });

  it('trims spaces around a filled-in link', () => {
    expect(bannerLinks({ dropListUrl: '  https://example.com/drops  ' })).toEqual([{ field: 'dropListUrl', url: 'https://example.com/drops' }]);
  });

  // A children's site never shows a link that isn't http(s): a broken entry hides instead of linking nowhere.
  it('hides links that are not http(s), and says why', () => {
    expect(bannerLinks({ dropListUrl: 'javascript:alert(1)' })).toEqual([]);
    expect(bannerLinks({ supporterUrl: 'www.example.com' })).toEqual([]);
    expect(bannerLinks({ dropListUrl: 42 as unknown as string })).toEqual([]);
    expect(linksErrors({ dropListUrl: 'javascript:alert(1)' }).join()).toMatch(/dropListUrl/);
    expect(linksErrors({ supporterUrl: 'www.example.com' }).join()).toMatch(/supporterUrl/);
    expect(linksErrors({ dropListUrl: 42 as unknown as string }).join()).toMatch(/http/);
  });

  it('survives a broken file', () => {
    expect(linksErrors(null as unknown as HubLinks)).toHaveLength(1);
    expect(linksErrors('nonsense' as unknown as HubLinks)).toHaveLength(1);
    expect(bannerLinks(null as unknown as HubLinks)).toEqual([]);
    expect(bannerLinks('nonsense' as unknown as HubLinks)).toEqual([]);
  });
});