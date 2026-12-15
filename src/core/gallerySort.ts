import type { GalleryThemeEntry } from './galleryTypes';

export type GallerySortOption = 'likes' | 'latest' | 'name' | 'size';

export const DEFAULT_GALLERY_SORT: GallerySortOption = 'likes';

export const GALLERY_SORT_OPTIONS: ReadonlyArray<{
  id: GallerySortOption;
  label: string;
}> = [
  { id: 'likes', label: '좋아요순' },
  { id: 'latest', label: '최신순' },
  { id: 'name', label: '이름순' },
  { id: 'size', label: '가벼운 용량순' },
];

export function isGallerySortOption(value: string): value is GallerySortOption {
  return value === 'likes' || value === 'latest' || value === 'name' || value === 'size';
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
  return [...themes].sort((a, b) => {
    if (sortBy === 'likes') {
      const likeDiff = getLikeCount(b) - getLikeCount(a);
      if (likeDiff !== 0) return likeDiff;
      const dateDiff = parseUpdatedAtMs(b.updatedAt) - parseUpdatedAtMs(a.updatedAt);
      if (dateDiff !== 0) return dateDiff;
      return a.name.localeCompare(b.name, 'ko');
    }

    if (sortBy === 'latest') {
      const dateDiff = parseUpdatedAtMs(b.updatedAt) - parseUpdatedAtMs(a.updatedAt);
      if (dateDiff !== 0) return dateDiff;
      const likeDiff = getLikeCount(b) - getLikeCount(a);
      if (likeDiff !== 0) return likeDiff;
      return a.name.localeCompare(b.name, 'ko');
    }

    if (sortBy === 'size') {
      const sizeA = a.validation?.kthemeBytes ?? Number.POSITIVE_INFINITY;
      const sizeB = b.validation?.kthemeBytes ?? Number.POSITIVE_INFINITY;
      if (sizeA !== sizeB) return sizeA - sizeB;
      const likeDiff = getLikeCount(b) - getLikeCount(a);
      if (likeDiff !== 0) return likeDiff;
      return a.name.localeCompare(b.name, 'ko');
    }

    return a.name.localeCompare(b.name, 'ko');
  });
}
