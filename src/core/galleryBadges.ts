import type { GalleryThemeEntry } from './galleryTypes';

export const RECENT_BADGE_MS = 24 * 60 * 60 * 1000;

type BadgeTimes = Pick<GalleryThemeEntry, 'themeCreatedAt' | 'themeUpdatedAt'>;

function withinADay(iso: string | undefined, now: number): boolean {
  const ms = iso ? Date.parse(iso) : NaN;
  if (Number.isNaN(ms)) return false;
  const age = now - ms;
  return age >= -5 * 60 * 1000 && age < RECENT_BADGE_MS;
}

/** True for one day after a gallery theme's files last changed. */
export function isRecentlyUpdated(theme: BadgeTimes, now = Date.now()): boolean {
  return withinADay(theme.themeUpdatedAt, now);
}

/** True for one day after a theme was first released. */
export function isNewTheme(theme: BadgeTimes, now = Date.now()): boolean {
  return withinADay(theme.themeCreatedAt, now);
}

/** NEW wins over UP: a theme released today is new, not updated. */
export function galleryBadge(theme: BadgeTimes, now = Date.now()): 'new' | 'up' | null {
  if (isNewTheme(theme, now)) return 'new';
  if (isRecentlyUpdated(theme, now)) return 'up';
  return null;
}
