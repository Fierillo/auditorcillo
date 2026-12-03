import { describe, expect, it, vi } from 'vitest';
import { parseRankArgs, walletForRun } from '../src/args.ts';

describe('parseRankArgs', () => {
  it('reads the two paths and defaults to a public run', () => {
    expect(parseRankArgs(['mints.json', 'site/ranking.json'])).toEqual({
      listPath: 'mints.json',
      outPath: 'site/ranking.json',
      paid: false,
    });
  });

  it('accepts --paid before, between or after the paths', () => {
    for (const argv of [['--paid', 'a.json', 'b.json'], ['a.json', '--paid', 'b.json'], ['a.json', 'b.json', '--paid']]) {
      expect(parseRankArgs(argv), argv.join(' ')).toEqual({ listPath: 'a.json', outPath: 'b.json', paid: true });
    }
  });

  it('rejects missing paths, extra paths or unknown flags', () => {
    for (const argv of [[], ['a.json'], ['--paid'], ['--paid', 'a.json'], ['a.json', 'b.json', 'c.json'], ['a.json', 'b.json', '--other']]) {
      expect(() => parseRankArgs(argv), argv.join(' ')).toThrow(/^usage: node src\/cli\.ts <mints\.json> <ranking\.json> \[--paid\]$/);
    }
  });
});

describe('walletForRun', () => {
  const url = 'nostr+walletconnect://secret';

  it('does not open a wallet without --paid, even when NWC_URL is set', () => {
    const connect = vi.fn();
    expect(walletForRun(false, url, connect)).toBeUndefined();
    expect(connect).not.toHaveBeenCalled();
  });

  it('opens a wallet when --paid is set and NWC_URL is present', () => {
    const wallet = { payInvoice: async () => {}, makeInvoice: async () => 'ln' };
    const connect = vi.fn(() => wallet);
    expect(walletForRun(true, url, connect)).toBe(wallet);
    expect(connect).toHaveBeenCalledOnce();
    expect(connect).toHaveBeenCalledWith(url);
  });

  it('does not open a wallet when --paid is set but NWC_URL is missing', () => {
    const connect = vi.fn();
    expect(walletForRun(true, undefined, connect)).toBeUndefined();
    expect(walletForRun(true, '', connect)).toBeUndefined();
    expect(connect).not.toHaveBeenCalled();
  });
});
