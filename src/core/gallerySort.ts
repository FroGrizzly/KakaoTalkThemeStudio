import type { GalleryThemeEntry } from './galleryTypes';

export type GallerySortOption = 'likes' | 'name' | 'released';

export const DEFAULT_GALLERY_SORT: GallerySortOption = 'likes';

export const GALLERY_SORT_OPTIONS: ReadonlyArray<{
  id: GallerySortOption;
  label: string;
}> = [
  { id: 'likes', label: '좋아요 순' },
  { id: 'name', label: '이름 순' },
  { id: 'released', label: '배포 순' },
];

export function isGallerySortOption(value: string): value is GallerySortOption {
  return value === 'likes' || value === 'name' || value === 'released';
}

function parseUpdatedAtMs(updatedAt?: string): number {
  if (!updatedAt) return 0;
  const ms = Date.parse(updatedAt);
  return Number.isFinite(ms) ? ms : 0;
}

export function sortGalleryThemes<T extends GalleryThemeEntry>(
  themes: readonly T[],
  sortBy: GallerySortOption,
  getLikeCount: (theme: T) => number,
): T[] {
  const byName = (a: T, b: T) => a.name.localeCompare(b.name, 'ko');
  const byLikes = (a: T, b: T) => getLikeCount(b) - getLikeCount(a);
  const byReleased = (a: T, b: T) => parseUpdatedAtMs(b.updatedAt) - parseUpdatedAtMs(a.updatedAt);

  return [...themes].sort((a, b) => {
    if (sortBy === 'likes') {
      return byLikes(a, b) || byReleased(a, b) || byName(a, b);
    }
    if (sortBy === 'released') {
      return byReleased(a, b) || byLikes(a, b) || byName(a, b);
    }
    return byName(a, b);
  });
}
