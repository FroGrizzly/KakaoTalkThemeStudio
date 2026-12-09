import {
  isTrustedThemeUrl,
  parseGithubRepoSpec,
  type GalleryIndex,
  type GalleryThemeEntry,
  type ThemeRepoManifest,
} from './galleryTypes';
import { importKthemeFromBytes } from './packagers';
import { bytesToDataUrl, inspectPngBytes } from './pngUtils';
import type { ThemeProject } from './types';

function getBaseUrl(): string {
  const base = import.meta.env.BASE_URL || '/';
  return base.endsWith('/') ? base : `${base}/`;
}

export async function fetchGalleryIndex(): Promise<GalleryIndex> {
  const res = await fetch(`${getBaseUrl()}gallery-index.json`, { cache: 'no-cache' });
  if (!res.ok) {
    throw new Error(`갤러리 인덱스를 불러오지 못했어요 (HTTP ${res.status}).`);
  }
  return (await res.json()) as GalleryIndex;
}

export async function fetchRemoteBytes(url: string): Promise<Uint8Array> {
  if (!isTrustedThemeUrl(url)) {
    throw new Error(
      '보안을 위해 raw.githubusercontent.com 또는 *.github.io HTTPS URL만 지원합니다.',
    );
  }
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`원격 테마 파일을 가져오지 못했어요 (HTTP ${res.status}).`);
  }
  const buf = await res.arrayBuffer();
  return new Uint8Array(buf);
}

/**
 * Loads a GalleryThemeEntry (or raw .ktheme + optional Android splash) directly into a ThemeProject.
 */
export async function loadProjectFromGalleryEntry(entry: GalleryThemeEntry): Promise<{
  project: ThemeProject;
  kthemeBytes: Uint8Array;
  fileName: string;
}> {
  const [kthemeBytes, splashBytes] = await Promise.all([
    fetchRemoteBytes(entry.urls.kthemeRaw),
    entry.urls.androidSplashRaw
      ? fetchRemoteBytes(entry.urls.androidSplashRaw).catch(() => null)
      : Promise.resolve(null),
  ]);

  const project = await importKthemeFromBytes(kthemeBytes);

  if (splashBytes) {
    const info = inspectPngBytes(splashBytes);
    if (info.isPng) {
      project.assets.splashImage = {
        slot: 'splashImage',
        fileName: 'theme_splash_image.png',
        dataUrl: bytesToDataUrl(splashBytes, 'image/png'),
        width: info.width ?? 1080,
        height: info.height ?? 1920,
        byteSize: splashBytes.byteLength,
      };
    }
  }

  const fileName = entry.urls.kthemeRaw.split('/').pop() || `${entry.slug}.ktheme`;
  return { project, kthemeBytes, fileName };
}

/**
 * Resolves an arbitrary public GitHub repo ("owner/repo" or URL) by fetching theme-manifest.json
 * (or auto-discovering ios/*.ktheme via GitHub API) and returns raw bytes + ThemeProject.
 */
export async function loadProjectFromGithubRepo(
  repoInput: string,
  branch = 'main',
): Promise<{
  project: ThemeProject;
  kthemeBytes: Uint8Array;
  fileName: string;
  repoFullName: string;
  kthemeUrl: string;
  rawBase: string;
  branch: string;
  manifest?: ThemeRepoManifest;
}> {
  const parsed = parseGithubRepoSpec(repoInput);
  if (!parsed) {
    throw new Error('올바른 GitHub 리포 형식(예: FroGrizzly/KakaoTalkTheme-RESCENE-Liv)이 아닙니다.');
  }

  const rawBase = `https://raw.githubusercontent.com/${parsed.fullName}/${branch}`;
  let kthemePath: string | undefined;
  let splashPath: string | undefined;
  let manifest: ThemeRepoManifest | undefined;

  // 1. Try theme-manifest.json first (zero GitHub API quota cost)
  try {
    const mRes = await fetch(`${rawBase}/theme-manifest.json`);
    if (mRes.ok) {
      manifest = (await mRes.json()) as ThemeRepoManifest;
      kthemePath = manifest.kthemePath;
      splashPath = manifest.androidSplashPath;
    }
  } catch {
    // Fall back to GitHub contents API discovery
  }

  // 2. Fallback: discover *.ktheme inside ios/ or root via GitHub Contents API
  if (!kthemePath) {
    for (const dir of ['ios', '']) {
      const apiUrl = `https://api.github.com/repos/${parsed.fullName}/contents/${dir}?ref=${encodeURIComponent(branch)}`;
      const res = await fetch(apiUrl);
      if (!res.ok) continue;
      const items = (await res.json()) as Array<{ name: string; path: string; type: string }>;
      if (!Array.isArray(items)) continue;
      const found = items.find((it) => it.type === 'file' && it.name.toLowerCase().endsWith('.ktheme'));
      if (found) {
        kthemePath = found.path;
        break;
      }
    }
  }

  if (!kthemePath) {
    throw new Error(
      `${parsed.fullName} 리포에서 theme-manifest.json 또는 .ktheme 파일을 찾지 못했어요.`,
    );
  }

  const cleanPath = kthemePath.replace(/^\/+/, '');
  const kthemeUrl = `${rawBase}/${cleanPath}`;
  const splashUrl = splashPath ? `${rawBase}/${splashPath.replace(/^\/+/, '')}` : undefined;

  const [kthemeBytes, splashBytes] = await Promise.all([
    fetchRemoteBytes(kthemeUrl),
    splashUrl ? fetchRemoteBytes(splashUrl).catch(() => null) : Promise.resolve(null),
  ]);

  const project = await importKthemeFromBytes(kthemeBytes);
  if (splashBytes) {
    const info = inspectPngBytes(splashBytes);
    if (info.isPng) {
      project.assets.splashImage = {
        slot: 'splashImage',
        fileName: 'theme_splash_image.png',
        dataUrl: bytesToDataUrl(splashBytes, 'image/png'),
        width: info.width ?? 1080,
        height: info.height ?? 1920,
        byteSize: splashBytes.byteLength,
      };
    }
  }

  return {
    project,
    kthemeBytes,
    fileName: cleanPath.split('/').pop() || `${parsed.repo}.ktheme`,
    repoFullName: parsed.fullName,
    kthemeUrl,
    rawBase,
    branch,
    manifest,
  };
}
