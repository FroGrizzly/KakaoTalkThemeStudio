import type { GalleryThemeEntry, ThemeRepoManifest } from './galleryTypes';
import type { ThemeProject, ValidationReport } from './types';

const STORAGE_KEY = 'kakaotalk-theme-studio:local-gallery:v1';
const STUDIO_REPO = 'FroGrizzly/KakaoTalkThemeStudio';

export interface LocalGalleryThemeEntry extends GalleryThemeEntry {
  source: 'local-device';
}

export function loadLocalGalleryEntries(): LocalGalleryThemeEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is LocalGalleryThemeEntry =>
        Boolean(item && typeof item.slug === 'string' && item.urls?.kthemeRaw),
    );
  } catch {
    return [];
  }
}

export function saveLocalGalleryEntry(
  entry: LocalGalleryThemeEntry,
): LocalGalleryThemeEntry[] {
  const existing = loadLocalGalleryEntries().filter((e) => e.slug !== entry.slug);
  const next = [entry, ...existing];
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors gracefully
    }
  }
  return next;
}

export function removeLocalGalleryEntry(slug: string): LocalGalleryThemeEntry[] {
  const next = loadLocalGalleryEntries().filter((e) => e.slug !== slug);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
  }
  return next;
}

/**
 * Builds a pre-filled GitHub Issue Form URL so submitters can request public gallery inclusion
 * with one click — no JSON editing or manual Pull Request required.
 */
export function buildThemeRegistrationIssueUrl(
  repoFullName: string,
  themeName?: string,
): string {
  const cleanRepo = repoFullName.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$/i, '');
  const title = themeName ? `[테마 등록] ${themeName} (${cleanRepo})` : `[테마 등록] ${cleanRepo}`;
  const params = new URLSearchParams({
    template: 'register-theme.yml',
    title,
    repo: `https://github.com/${cleanRepo}`,
  });
  return `https://github.com/${STUDIO_REPO}/issues/new?${params.toString()}`;
}

/**
 * Builds a direct shareable Studio URL for any public GitHub theme repository.
 */
export function buildShareableRepoUrl(repoFullName: string, currentHref?: string): string {
  const cleanRepo = repoFullName.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$/i, '');
  const base =
    currentHref ||
    (typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}`
      : 'https://frogrizzly.github.io/KakaoTalkThemeStudio/');
  const url = new URL(base);
  url.search = '';
  url.searchParams.set('repo', cleanRepo);
  return url.toString();
}

export function buildLocalGalleryEntry(params: {
  repoFullName: string;
  branch: string;
  rawBase: string;
  kthemeUrl: string;
  kthemeBytesLength: number;
  project: ThemeProject;
  archiveReport: ValidationReport;
  liveReport: ValidationReport;
  manifest?: ThemeRepoManifest;
}): LocalGalleryThemeEntry {
  const {
    repoFullName,
    branch,
    rawBase,
    kthemeUrl,
    kthemeBytesLength,
    project,
    archiveReport,
    liveReport,
    manifest,
  } = params;

  const resolvePreview = (rel?: string) =>
    rel ? `${rawBase}/${rel.replace(/^\/+/, '')}` : undefined;

  const slug = `local-${repoFullName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;

  return {
    source: 'local-device',
    slug,
    repo: repoFullName,
    repoUrl: `https://github.com/${repoFullName}`,
    branch,
    visibility: 'public',
    name: manifest?.name || project.meta.name,
    summary:
      manifest?.summary || `${repoFullName} 저장소에서 내 기기 갤러리로 추가한 테마`,
    author: project.meta.author || repoFullName.split('/')[0],
    themeId: project.meta.themeId,
    version: project.meta.version,
    styleMode: project.meta.styleMode,
    tags: manifest?.tags?.length ? manifest.tags : ['내 기기 저장', project.meta.styleMode],
    palette: {
      headerBg: project.colors.headerBg,
      mainBg: project.colors.mainBg,
      chatBg: project.colors.chatBg,
      sendBubbleBg: project.colors.sendBubbleBg,
      receiveBubbleBg: project.colors.receiveBubbleBg,
      accent: project.colors.inputAccent,
    },
    platforms: {
      ios: true,
      android: Boolean(manifest?.androidDir || manifest?.androidSplashPath),
    },
    urls: {
      kthemeRaw: kthemeUrl,
      androidSplashRaw: resolvePreview(manifest?.androidSplashPath),
      creditsUrl: manifest?.creditsPath
        ? `https://github.com/${repoFullName}/blob/${branch}/${manifest.creditsPath.replace(/^\/+/, '')}`
        : undefined,
      iconPreview: resolvePreview(manifest?.previews?.icon),
      profilePreview: resolvePreview(manifest?.previews?.profile),
      chatPreview: resolvePreview(manifest?.previews?.chat),
      passcodePreview: resolvePreview(manifest?.previews?.passcode),
      splashPreview: resolvePreview(manifest?.previews?.splash),
    },
    validation: {
      errors: archiveReport.summary.errors + liveReport.summary.errors,
      warnings: archiveReport.summary.warnings + liveReport.summary.warnings,
      infos: archiveReport.summary.infos + liveReport.summary.infos,
      passedChecks: archiveReport.summary.passedChecks + liveReport.summary.passedChecks,
      kthemeBytes: kthemeBytesLength,
    },
    updatedAt: new Date().toISOString(),
  };
}
