export interface ThemeRepoManifest {
  schemaVersion: number;
  visibility?: 'public' | 'private';
  hidden?: boolean;
  name?: string;
  summary?: string;
  tags?: string[];
  kthemePath?: string;
  androidDir?: string;
  androidSplashPath?: string;
  previews?: {
    icon?: string;
    profile?: string;
    chat?: string;
    passcode?: string;
    splash?: string;
  };
  creditsPath?: string;
}

export interface GalleryThemeLikes {
  issueNumber?: number;
  issueUrl?: string;
  reactions: number;
  stars: number;
  anon?: number;
  total: number;
}

export interface GalleryThemeEntry {
  slug: string;
  repo: string; // "owner/repo"
  repoUrl: string; // "https://github.com/owner/repo"
  branch: string;
  visibility?: 'public' | 'private';
  hidden?: boolean;
  name: string;
  summary: string;
  author: string;
  themeId: string;
  version: string;
  styleMode: 'light' | 'dark';
  tags: string[];
  palette: {
    headerBg: string;
    mainBg: string;
    chatBg: string;
    sendBubbleBg: string;
    receiveBubbleBg: string;
    accent: string;
  };
  platforms: {
    ios: boolean;
    android: boolean;
  };
  urls: {
    kthemeRaw: string;
    androidSplashRaw?: string;
    creditsUrl?: string;
    iconPreview?: string;
    profilePreview?: string;
    chatPreview?: string;
    passcodePreview?: string;
    splashPreview?: string;
  };
  validation: {
    errors: number;
    warnings: number;
    infos: number;
    passedChecks: number;
    kthemeBytes: number;
  };
  likes?: GalleryThemeLikes;
  updatedAt?: string;
  /** When the theme repository was created, used as the first release time. */
  themeCreatedAt?: string;
  /** Latest commit that changed the .ktheme or the Android theme folder. */
  themeUpdatedAt?: string;
}

export interface GalleryIndex {
  schemaVersion: 1;
  generatedAt: string;
  registryUrl: string;
  themes: GalleryThemeEntry[];
}

const CANONICAL_REPO_URL_RE = /^https:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\.git$/;
const FLEXIBLE_REPO_RE =
  /^(?:https?:\/\/github\.com\/)?([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?\/?$/;

export function parseGithubRepoSpec(
  input: string,
): { owner: string; repo: string; fullName: string } | null {
  const trimmed = input.trim();
  const m = FLEXIBLE_REPO_RE.exec(trimmed);
  if (!m) return null;
  const owner = m[1];
  const repo = m[2];
  if (owner.includes('..') || repo.includes('..')) return null;
  return { owner, repo, fullName: `${owner}/${repo}` };
}

export interface RegistryValidationResult {
  valid: boolean;
  errors: string[];
  entries: Array<{ owner: string; repo: string; fullName: string; url: string }>;
}

/**
 * Swift Package Index (PackageList) style registry validator:
 * - JSON array of strings
 * - Canonical https://github.com/<owner>/<repo>.git URLs
 * - Strictly sorted case-insensitively (minimizes PR merge conflicts)
 * - No duplicates
 */
export function validateRegistryList(raw: unknown): RegistryValidationResult {
  const errors: string[] = [];
  const entries: Array<{ owner: string; repo: string; fullName: string; url: string }> = [];

  if (!Array.isArray(raw)) {
    return {
      valid: false,
      errors: ['registry/themes.json은 GitHub .git URL 문자열 배열이어야 합니다.'],
      entries: [],
    };
  }

  const seen = new Set<string>();
  let prevLower = '';

  raw.forEach((item, idx) => {
    if (typeof item !== 'string') {
      errors.push(`[${idx}] 항목이 문자열이 아닙니다.`);
      return;
    }
    const m = CANONICAL_REPO_URL_RE.exec(item);
    if (!m) {
      errors.push(
        `[${idx}] '${item}'은 표준 형식(https://github.com/<owner>/<repo>.git)이 아닙니다.`,
      );
      return;
    }
    const fullName = `${m[1]}/${m[2]}`;
    const lower = item.toLowerCase();
    if (seen.has(lower)) {
      errors.push(`[${idx}] 중복 등록된 리포지토리입니다: ${fullName}`);
    } else {
      seen.add(lower);
    }

    if (prevLower && lower < prevLower) {
      errors.push(
        `[${idx}] 알파벳 오름차순 정렬 위반: '${item}'은 이전 항목보다 앞에 위치해야 합니다.`,
      );
    }
    prevLower = lower;

    entries.push({ owner: m[1], repo: m[2], fullName, url: item });
  });

  return { valid: errors.length === 0, errors, entries };
}

export function isPublicGalleryEntry(
  entry: Pick<GalleryThemeEntry, 'visibility' | 'hidden'> | null | undefined,
): boolean {
  if (!entry) return false;
  if (entry.hidden === true) return false;
  if (entry.visibility && entry.visibility !== 'public') return false;
  return true;
}

const TRUSTED_REMOTE_HOSTS = new Set([
  'raw.githubusercontent.com',
  'objects.githubusercontent.com',
]);

export function isTrustedThemeUrl(urlString: string): boolean {
  try {
    const parsed = new URL(urlString);
    if (parsed.protocol !== 'https:') return false;
    return (
      TRUSTED_REMOTE_HOSTS.has(parsed.hostname) || parsed.hostname.endsWith('.github.io')
    );
  } catch {
    return false;
  }
}
