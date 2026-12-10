import { useEffect, useState } from 'react';
import { fetchGalleryIndex } from '../core/remoteThemeLoader';

export type KnownTheme = { themeId: string; name: string };

let cached: Promise<KnownTheme[]> | null = null;

function loadKnownThemes(): Promise<KnownTheme[]> {
  cached ??= fetchGalleryIndex()
    .then((idx) => idx.themes.map((t) => ({ themeId: t.themeId, name: t.name })))
    .catch(() => {
      cached = null; // retry on the next mount (offline, first deploy, ...)
      return [];
    });
  return cached;
}

/** Published gallery themes, fetched once per page load, for theme ID collision checks. */
export function useKnownGalleryThemes(): KnownTheme[] {
  const [themes, setThemes] = useState<KnownTheme[]>([]);
  useEffect(() => {
    let alive = true;
    void loadKnownThemes().then((list) => {
      if (alive) setThemes(list);
    });
    return () => {
      alive = false;
    };
  }, []);
  return themes;
}
