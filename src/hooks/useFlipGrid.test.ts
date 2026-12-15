import { describe, expect, it, vi } from 'vitest';
import {
  computeFlipMoves,
  computeStaggerDelay,
  FLIP_DURATION_MS,
  FLIP_EASING,
  FLIP_MAX_STAGGER_MS,
  isStaleCapture,
  prefersReducedMotion,
  REDUCED_MOTION_QUERY,
  type FlipRect,
} from './useFlipGrid';

function rects(entries: Array<[string, number, number]>): Map<string, FlipRect> {
  return new Map(entries.map(([key, left, top]) => [key, { left, top }]));
}

describe('useFlipGrid FLIP math', () => {
  it('uses the springy 360ms ease and a <=160ms stagger cap', () => {
    expect(FLIP_DURATION_MS).toBe(360);
    expect(FLIP_EASING).toBe('cubic-bezier(0.22, 1, 0.36, 1)');
    expect(FLIP_MAX_STAGGER_MS).toBeLessThanOrEqual(160);
  });

  it('computes inverse deltas (before - after) for cards that swapped places', () => {
    const before = rects([['a', 0, 0], ['b', 300, 0], ['c', 600, 0]]);
    const after = rects([['b', 0, 0], ['a', 300, 0], ['c', 600, 0]]);
    expect(before.size).toBeGreaterThan(0);
    expect(after.size).toBeGreaterThan(0);

    const moves = computeFlipMoves(before, after, ['b', 'a', 'c'], { reducedMotion: false });

    expect(moves.length).toBe(2);
    expect(moves[0]).toEqual({ key: 'b', dx: 300, dy: 0, delay: 0 });
    expect(moves[1].key).toBe('a');
    expect(moves[1].dx).toBe(-300);
    expect(moves[1].dy).toBe(0);
    expect(moves[1].delay).toBeGreaterThan(0);
  });

  it('skips zero and sub-pixel deltas, new cards, and removed cards', () => {
    const before = rects([['same', 10, 10], ['tiny', 0, 0], ['gone', 50, 50], ['moved', 0, 400]]);
    const after = rects([['same', 10, 10], ['tiny', 0.2, -0.3], ['fresh', 90, 90], ['moved', 0, 0]]);
    expect(before.size).toBe(4);
    expect(after.size).toBe(4);

    const moves = computeFlipMoves(before, after, ['same', 'tiny', 'fresh', 'moved'], { reducedMotion: false });

    expect(moves.map((m) => m.key)).toEqual(['moved']);
    expect(moves[0]).toMatchObject({ dx: 0, dy: 400, delay: 0 });
  });

  it('returns no moves for empty preconditions (first mount / empty grid)', () => {
    const filled = rects([['a', 0, 0]]);
    expect(filled.size).toBe(1);
    expect(computeFlipMoves(new Map(), filled, ['a'], { reducedMotion: false })).toEqual([]);
    expect(computeFlipMoves(filled, new Map(), ['a'], { reducedMotion: false })).toEqual([]);
  });

  it('caps total stagger at <=160ms even for long reorders', () => {
    const count = 60;
    const keys = Array.from({ length: count }, (_, i) => `k${i}`);
    const before = rects(keys.map((k, i) => [k, 0, i * 100] as [string, number, number]));
    const after = rects(keys.map((k, i) => [k, 0, (count - 1 - i) * 100] as [string, number, number]));
    expect(before.size).toBe(count);

    const moves = computeFlipMoves(before, after, keys, { reducedMotion: false });

    // Middle element of an even-length reversal still moves (by 100px), so all move.
    expect(moves.length).toBe(count);
    const delays = moves.map((m) => m.delay);
    expect(Math.max(...delays)).toBeLessThanOrEqual(FLIP_MAX_STAGGER_MS);
    expect(Math.max(...delays)).toBeGreaterThan(0);
    for (let i = 1; i < delays.length; i += 1) {
      expect(delays[i]).toBeGreaterThanOrEqual(delays[i - 1]);
    }
  });

  it('computeStaggerDelay stays monotonic and bounded for any count', () => {
    expect(computeStaggerDelay(0, 10)).toBe(0);
    expect(computeStaggerDelay(3, 1)).toBe(0);
    expect(computeStaggerDelay(1, 3)).toBeGreaterThan(0);
    for (const count of [2, 5, 11, 200]) {
      const last = computeStaggerDelay(count - 1, count);
      expect(last).toBeGreaterThan(0);
      expect(last).toBeLessThanOrEqual(FLIP_MAX_STAGGER_MS);
    }
    expect(computeStaggerDelay(500, 1000, 40, 160)).toBeLessThanOrEqual(160);
  });

  it('skips all translation when reduced motion is requested', () => {
    const before = rects([['a', 0, 0], ['b', 300, 0]]);
    const after = rects([['a', 300, 0], ['b', 0, 0]]);
    expect(computeFlipMoves(before, after, ['b', 'a'], { reducedMotion: false }).length).toBe(2);
    expect(computeFlipMoves(before, after, ['b', 'a'], { reducedMotion: true })).toEqual([]);
  });

  it('reads prefers-reduced-motion through matchMedia and fails safe', () => {
    const reduce = vi.fn((query: string) => ({ matches: query === REDUCED_MOTION_QUERY }));
    expect(prefersReducedMotion(reduce)).toBe(true);
    expect(reduce).toHaveBeenCalledWith('(prefers-reduced-motion: reduce)');
    expect(prefersReducedMotion(() => ({ matches: false }))).toBe(false);
    expect(prefersReducedMotion(undefined)).toBe(false);
    expect(
      prefersReducedMotion(() => {
        throw new Error('unsupported');
      }),
    ).toBe(false);
  });

  it('treats rects captured at a different container width as stale', () => {
    expect(isStaleCapture(1200, 1200)).toBe(false);
    expect(isStaleCapture(1200, 1200.6)).toBe(false);
    expect(isStaleCapture(1200, 900)).toBe(true);
  });
});
