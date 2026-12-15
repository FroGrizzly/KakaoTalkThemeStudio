import { expect, it } from 'vitest';
import { galleryBadge, isNewTheme, isRecentlyUpdated } from './galleryBadges';

it('shows the UP badge for one day after the theme files changed', () => {
  const now = Date.parse('2026-12-15T12:00:00Z');
  expect(isRecentlyUpdated({ themeUpdatedAt: '2026-12-15T01:00:00Z' }, now)).toBe(true);
  expect(isRecentlyUpdated({ themeUpdatedAt: '2026-12-14T12:00:01Z' }, now)).toBe(true);
  expect(isRecentlyUpdated({ themeUpdatedAt: '2026-12-14T12:00:00Z' }, now)).toBe(false);
  expect(isRecentlyUpdated({ themeUpdatedAt: '2026-12-20T00:00:00Z' }, now)).toBe(false);
  expect(isRecentlyUpdated({}, now)).toBe(false);
  expect(isRecentlyUpdated({ themeUpdatedAt: 'nope' }, now)).toBe(false);
});

it('shows NEW for one day after release and prefers it over UP', () => {
  const now = Date.parse('2026-12-15T12:00:00Z');
  const fresh = { themeCreatedAt: '2026-12-15T02:00:00Z', themeUpdatedAt: '2026-12-15T03:00:00Z' };
  expect(galleryBadge(fresh, now)).toBe('new');
  expect(galleryBadge({ ...fresh, themeCreatedAt: '2026-12-10T00:00:00Z' }, now)).toBe('up');
  expect(galleryBadge({ themeCreatedAt: '2026-12-10T00:00:00Z', themeUpdatedAt: '2026-12-11T00:00:00Z' }, now)).toBe(null);
  expect(isNewTheme({ themeCreatedAt: '2026-12-14T12:00:00Z' }, now)).toBe(false);
});
