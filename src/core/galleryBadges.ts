import type { GalleryThemeEntry } from './galleryTypes';

export const RECENT_UPDATE_MS = 24 * 60 * 60 * 1000;

/** True for one day after a gallery theme's files last changed. */
export function isRecentlyUpdated(theme: Pick<GalleryThemeEntry, 'themeUpdatedAt'>, now = Date.now()): boolean {
  const ms = theme.themeUpdatedAt ? Date.parse(theme.themeUpdatedAt) : NaN;
  if (Number.isNaN(ms)) return false;
  const age = now - ms;
  return age >= -5 * 60 * 1000 && age < RECENT_UPDATE_MS;
}
