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

  it('defaults to likes sort and exposes all four sort options', () => {
    expect(DEFAULT_GALLERY_SORT).toBe('likes');
    expect(GALLERY_SORT_OPTIONS.map((o) => o.id)).toEqual(['likes', 'latest', 'name', 'size']);
    expect(isGallerySortOption('likes')).toBe(true);
    expect(isGallerySortOption('unknown')).toBe(false);
  });

  it('sorts by likes descending with newest updatedAt as tie-breaker', () => {
    const sorted = sortGalleryThemes([gamma, beta, alpha], 'likes', (t) => likes[t.slug] ?? 0);
    expect(sorted.map((t) => t.slug)).toEqual(['alpha', 'beta', 'gamma']);
  });

  it('sorts by latest updatedAt descending', () => {
    const sorted = sortGalleryThemes([alpha, gamma, beta], 'latest', (t) => likes[t.slug] ?? 0);
    expect(sorted.map((t) => t.slug)).toEqual(['beta', 'gamma', 'alpha']);
  });

  it('sorts by Korean name ascending', () => {
    const sorted = sortGalleryThemes([beta, gamma, alpha], 'name', (t) => likes[t.slug] ?? 0);
    expect(sorted.map((t) => t.slug)).toEqual(['alpha', 'gamma', 'beta']);
  });

  it('sorts by smallest .ktheme byte size ascending without mutating input', () => {
    const input = [alpha, gamma, beta];
    const sorted = sortGalleryThemes(input, 'size', (t) => likes[t.slug] ?? 0);
    expect(sorted.map((t) => t.slug)).toEqual(['beta', 'gamma', 'alpha']);
    expect(input.map((t) => t.slug)).toEqual(['alpha', 'gamma', 'beta']);
  });
});
