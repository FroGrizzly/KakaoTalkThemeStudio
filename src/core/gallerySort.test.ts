import { describe, expect, it } from 'vitest';
import {
  DEFAULT_GALLERY_SORT,
  GALLERY_SORT_OPTIONS,
  isGallerySortOption,
  sortGalleryThemes,
} from './gallerySort';
import type { GalleryThemeEntry } from './galleryTypes';

function makeTheme(overrides: Partial<GalleryThemeEntry> & Pick<GalleryThemeEntry, 'slug' | 'name'>): GalleryThemeEntry {
  return {
    repo: `FroGrizzly/${overrides.slug}`,
    repoUrl: `https://github.com/FroGrizzly/${overrides.slug}`,
    branch: 'main',
    summary: '',
    author: 'FroGrizzly',
    themeId: `com.kakao.talk.theme.${overrides.slug}`,
    version: '1.0.0',
    styleMode: 'light',
    tags: [],
    palette: {
      headerBg: '#FFFFFF',
      mainBg: '#FFFFFF',
      chatBg: '#FFFFFF',
      sendBubbleBg: '#FEE500',
      receiveBubbleBg: '#FFFFFF',
      accent: '#1C1C1E',
    },
    platforms: { ios: true, android: true },
    urls: { kthemeRaw: `https://example.com/${overrides.slug}.ktheme` },
    validation: {
      errors: 0,
      warnings: 0,
      infos: 0,
      passedChecks: 80,
      kthemeBytes: 5_000_000,
    },
    ...overrides,
  };
}

describe('gallerySort', () => {
  const alpha = makeTheme({
    slug: 'alpha',
    name: '가나다 테마',
    updatedAt: '2026-12-13T00:00:00Z',
    validation: { errors: 0, warnings: 0, infos: 0, passedChecks: 80, kthemeBytes: 6_000_000 },
  });
  const beta = makeTheme({
    slug: 'beta',
    name: '다라마 테마',
    updatedAt: '2026-12-15T00:00:00Z',
    validation: { errors: 0, warnings: 0, infos: 0, passedChecks: 80, kthemeBytes: 2_500_000 },
  });
  const gamma = makeTheme({
    slug: 'gamma',
    name: '나비 테마',
    updatedAt: '2026-12-14T00:00:00Z',
    validation: { errors: 0, warnings: 0, infos: 0, passedChecks: 80, kthemeBytes: 4_000_000 },
  });

  const likes: Record<string, number> = {
    alpha: 5,
    beta: 2,
    gamma: 2,
  };

  it('defaults to likes sort and exposes exactly three spaced Korean options', () => {
    expect(DEFAULT_GALLERY_SORT).toBe('likes');
    expect(GALLERY_SORT_OPTIONS.length).toBe(3);
    expect(GALLERY_SORT_OPTIONS).toEqual([
      { id: 'likes', label: '좋아요 순' },
      { id: 'name', label: '이름 순' },
      { id: 'released', label: '배포 순' },
    ]);
    expect(isGallerySortOption('likes')).toBe(true);
    expect(isGallerySortOption('released')).toBe(true);
    expect(isGallerySortOption('size')).toBe(false);
    expect(isGallerySortOption('latest')).toBe(false);
    expect(isGallerySortOption('unknown')).toBe(false);
  });

  it('sorts by likes descending with newest updatedAt then Korean name as tie-breakers', () => {
    const input = [gamma, beta, alpha];
    expect(input.length).toBeGreaterThan(0);
    const sorted = sortGalleryThemes(input, 'likes', (t) => likes[t.slug] ?? 0);
    expect(sorted.map((t) => t.slug)).toEqual(['alpha', 'beta', 'gamma']);

    const twinA = makeTheme({ slug: 'twin-a', name: '하늘', updatedAt: '2026-12-01T00:00:00Z' });
    const twinB = makeTheme({ slug: 'twin-b', name: '가람', updatedAt: '2026-12-01T00:00:00Z' });
    const tied = sortGalleryThemes([twinA, twinB], 'likes', () => 3);
    expect(tied.map((t) => t.slug)).toEqual(['twin-b', 'twin-a']);
  });

  it('sorts by released (updatedAt) descending with likes then name as tie-breakers', () => {
    const sorted = sortGalleryThemes([alpha, gamma, beta], 'released', (t) => likes[t.slug] ?? 0);
    expect(sorted.map((t) => t.slug)).toEqual(['beta', 'gamma', 'alpha']);

    const sameDayLow = makeTheme({ slug: 'low', name: '가', updatedAt: '2026-12-10T00:00:00Z' });
    const sameDayHigh = makeTheme({ slug: 'high', name: '하', updatedAt: '2026-12-10T00:00:00Z' });
    const undated = makeTheme({ slug: 'undated', name: '나' });
    const tieLikes: Record<string, number> = { low: 1, high: 9, undated: 99 };
    const tied = sortGalleryThemes([undated, sameDayLow, sameDayHigh], 'released', (t) => tieLikes[t.slug] ?? 0);
    expect(tied.map((t) => t.slug)).toEqual(['high', 'low', 'undated']);
  });

  it('sorts by Korean name ascending without mutating input', () => {
    const input = [beta, gamma, alpha];
    const sorted = sortGalleryThemes(input, 'name', (t) => likes[t.slug] ?? 0);
    expect(sorted.map((t) => t.slug)).toEqual(['alpha', 'gamma', 'beta']);
    expect(input.map((t) => t.slug)).toEqual(['beta', 'gamma', 'alpha']);
  });
});
