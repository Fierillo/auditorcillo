import { describe, expect, it } from 'vitest';
import { limitRange } from '../site/limits.js';

describe('limitRange', () => {
  it('keeps the valid min and max, and only those', () => {
    expect(limitRange(1, 500_000)).toEqual({ min: 1, max: 500_000 });
    expect(limitRange(10, undefined)).toEqual({ min: 10 });
    expect(limitRange(undefined, 100)).toEqual({ max: 100 });
    expect(limitRange(5, 5)).toEqual({ min: 5, max: 5 });
    expect(limitRange(-1, 100)).toEqual({ max: 100 });
    expect(limitRange(1, 'x')).toEqual({ min: 1 });
    expect(limitRange(0, 0)).toEqual({});
    expect(limitRange(undefined, undefined)).toEqual({});
    for (const bad of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 60, '100', null, {}]) expect(limitRange(bad, bad), String(bad)).toEqual({});
    expect(limitRange(1, Number.MAX_SAFE_INTEGER)).toEqual({ min: 1, max: Number.MAX_SAFE_INTEGER });
  });

  it('drops the incoherent pair when the min is above the max', () => {
    expect(limitRange(100, 10)).toEqual({});
  });
});
