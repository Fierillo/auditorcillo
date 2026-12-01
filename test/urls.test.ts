import { describe, expect, it } from 'vitest';
import { isHttpsUrl } from '../site/urls.js';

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
