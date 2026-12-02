import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { isHttpsUrl, isLocalIcon } from '../site/urls.js';

describe('isHttpsUrl', () => {
  it('allows only https URLs without credentials, so the page can set img.src or href safely', () => {
    expect(isHttpsUrl('https://cdn.example.com/icon.png')).toBe(true);
    expect(isHttpsUrl('http://cdn.example.com/icon.png')).toBe(false);
    expect(isHttpsUrl('https://user:pass@cdn.example.com/icon.png')).toBe(false);
    expect(isHttpsUrl('https://user@cdn.example.com/icon.png')).toBe(false);
    expect(isHttpsUrl('javascript:alert(1)')).toBe(false);
    expect(isHttpsUrl('not a url')).toBe(false);
    expect(isHttpsUrl(undefined)).toBe(false);
    expect(isHttpsUrl(null)).toBe(false);
    expect(isHttpsUrl('')).toBe(false);
  });
});

describe('isLocalIcon', () => {
  it('accepts only icons/<16 hex>.png|jpg|webp: nothing remote and no way out of the folder', () => {
    for (const ok of ['icons/0123456789abcdef.png', 'icons/0123456789abcdef.jpg', 'icons/0123456789abcdef.webp']) expect(isLocalIcon(ok), ok).toBe(true);
    for (const bad of ['https://cdn.example.com/a.png', 'icons/0123456789abcdef.svg', 'icons/0123456789abcde.png', 'icons/../0123456789abcdef.png', '/icons/0123456789abcdef.png', 'icons/0123456789ABCDEF.png', 'icons/0123456789abcdef.png?x', 'icons/sub/0123456789abcdef.png', 'data:image/png;base64,AA', undefined, null, 5, '']) {
      expect(isLocalIcon(bad), String(bad)).toBe(false);
    }
  });
});

describe('how the page loads icons', () => {
  const csp = (JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8')) as { headers: Array<{ headers: Array<{ key: string; value: string }> }> }).headers[0].headers.find((h) => h.key === 'Content-Security-Policy')!.value;
  const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');

  it('loads images only from its own origin, with no remote host and no data: URL', () => {
    expect(csp).toMatch(/(^|; )img-src 'self'(;|$)/);
    expect(csp).not.toMatch(/img-src[^;]*(https:|data:|\*)/);
  });

  it('shows an icon only when it is a local one from the ranking, otherwise the initials', () => {
    expect(app).toMatch(/isLocalIcon\(m\.iconUrl\)/);
    expect(app).not.toMatch(/isHttpsUrl\(m\.iconUrl\)/);
  });
});
