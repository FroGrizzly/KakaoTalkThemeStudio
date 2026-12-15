import { expect, it } from 'vitest';
import { isRecentlyUpdated } from './galleryBadges';

it('shows the UP badge for one day after the theme files changed', () => {
  const now = Date.parse('2026-12-15T12:00:00Z');
  expect(isRecentlyUpdated({ themeUpdatedAt: '2026-12-15T01:00:00Z' }, now)).toBe(true);
  expect(isRecentlyUpdated({ themeUpdatedAt: '2026-12-14T12:00:01Z' }, now)).toBe(true);
  expect(isRecentlyUpdated({ themeUpdatedAt: '2026-12-14T12:00:00Z' }, now)).toBe(false);
  expect(isRecentlyUpdated({ themeUpdatedAt: '2026-12-20T00:00:00Z' }, now)).toBe(false);
  expect(isRecentlyUpdated({}, now)).toBe(false);
  expect(isRecentlyUpdated({ themeUpdatedAt: 'nope' }, now)).toBe(false);
});
