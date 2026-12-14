import type { GalleryThemeEntry, GalleryThemeLikes } from './galleryTypes';

export const LIKES_STUDIO_REPO = 'FroGrizzly/KakaoTalkThemeStudio';
export const LIKES_LABEL = 'theme-likes';

const LOCAL_LIKES_KEY = 'kakaotalk-theme-studio:liked-themes:v1';
const GITHUB_TOKEN_KEY = 'kakaotalk-theme-studio:github-likes-token:v1';
const CACHE_TTL_MS = 60_000;

export interface LiveIssueLikeInfo {
  slug: string;
  issueNumber: number;
  issueUrl: string;
  reactions: number;
}

export interface LiveGitHubLikesSnapshot {
  issuesBySlug: Record<string, LiveIssueLikeInfo>;
  starsByRepo: Record<string, number>;
  fetchedAt: number;
  rateLimited: boolean;
}

export interface GitHubLikesAuthUser {
  login: string;
  avatarUrl?: string;
}

export interface ThemeLikeViewModel {
  reactions: number;
  stars: number;
  onlineCount: number;
  displayCount: number;
  liked: boolean;
  syncedOnline: boolean;
  issueNumber?: number;
  issueUrl: string;
  remoteReactionId: number | null;
}

let cachedSnapshot: LiveGitHubLikesSnapshot | null = null;

function buildGitHubHeaders(token?: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
  };
  if (token?.trim()) {
    headers.Authorization = `Bearer ${token.trim()}`;
  }
  return headers;
}

export function extractThemeSlugFromIssue(issue: {
  title?: string | null;
  body?: string | null;
}): string | null {
  const bodyMatch = /<!--\s*theme-like-slug:\s*([a-z0-9-]+)\s*-->/i.exec(issue.body ?? '');
  if (bodyMatch) return bodyMatch[1].toLowerCase();
  const titleMatch = /\(([a-z0-9-]+)\)\s*$/i.exec(issue.title ?? '');
  return titleMatch ? titleMatch[1].toLowerCase() : null;
}

export function countPositiveIssueReactions(reactions?: {
  heart?: number;
  '+1'?: number;
} | null): number {
  if (!reactions) return 0;
  return Math.max(0, Number(reactions.heart ?? 0)) + Math.max(0, Number(reactions['+1'] ?? 0));
}

export function parseLikeIssuesPayload(raw: unknown): Record<string, LiveIssueLikeInfo> {
  const result: Record<string, LiveIssueLikeInfo> = {};
  if (!Array.isArray(raw)) return result;
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const issue = item as {
      pull_request?: unknown;
      number?: number;
      html_url?: string;
      title?: string;
      body?: string;
      reactions?: { heart?: number; '+1'?: number };
    };
    if (issue.pull_request || typeof issue.number !== 'number' || !issue.html_url) continue;
    const slug = extractThemeSlugFromIssue(issue);
    if (!slug || result[slug]) continue;
    result[slug] = {
      slug,
      issueNumber: issue.number,
      issueUrl: issue.html_url,
      reactions: countPositiveIssueReactions(issue.reactions),
    };
  }
  return result;
}

export function buildFallbackLikeIssueUrl(theme: Pick<GalleryThemeEntry, 'slug' | 'name' | 'repoUrl' | 'themeId'>): string {
  const title = `[좋아요] ${theme.name} (${theme.slug})`;
  const body = [
    `<!-- theme-like-slug:${theme.slug} -->`,
    `## ❤️ ${theme.name}`,
    '',
    '이 이슈에 ❤️ 또는 👍 리액션을 남기면 테마 공방 갤러리에 온라인 좋아요가 반영됩니다.',
    `- 저장소: ${theme.repoUrl}`,
    `- 테마 ID: \`${theme.themeId}\``,
  ].join('\n');
  const params = new URLSearchParams({
    title,
    body,
    labels: LIKES_LABEL,
  });
  return `https://github.com/${LIKES_STUDIO_REPO}/issues/new?${params.toString()}`;
}

export function loadLocalLikedSlugs(): Set<string> {
  try {
    const raw = window.localStorage.getItem(LOCAL_LIKES_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((item): item is string => typeof item === 'string'));
  } catch {
    return new Set();
  }
}

export function saveLocalLikedSlugs(slugs: Set<string>): void {
  try {
    window.localStorage.setItem(LOCAL_LIKES_KEY, JSON.stringify([...slugs]));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export function loadGitHubLikesToken(): string {
  try {
    return window.localStorage.getItem(GITHUB_TOKEN_KEY)?.trim() ?? '';
  } catch {
    return '';
  }
}

export function saveGitHubLikesToken(token: string): void {
  try {
    const trimmed = token.trim();
    if (!trimmed) {
      window.localStorage.removeItem(GITHUB_TOKEN_KEY);
      return;
    }
    window.localStorage.setItem(GITHUB_TOKEN_KEY, trimmed);
  } catch {
    // Ignore storage errors
  }
}

export function clearGitHubLikesToken(): void {
  try {
    window.localStorage.removeItem(GITHUB_TOKEN_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function resetLikesSnapshotCache(): void {
  cachedSnapshot = null;
}

export async function fetchLiveGitHubLikes(options?: {
  token?: string | null;
  force?: boolean;
  owners?: string[];
  fetchImpl?: typeof fetch;
}): Promise<LiveGitHubLikesSnapshot> {
  const now = Date.now();
  if (!options?.force && cachedSnapshot && now - cachedSnapshot.fetchedAt < CACHE_TTL_MS) {
    return cachedSnapshot;
  }

  const doFetch = options?.fetchImpl ?? fetch;
  const headers = buildGitHubHeaders(options?.token);
  const owners = Array.from(
    new Set((options?.owners && options.owners.length > 0 ? options.owners : ['FroGrizzly']).map((o) => o.trim()).filter(Boolean)),
  );

  let rateLimited = false;
  let issuesBySlug: Record<string, LiveIssueLikeInfo> = {};
  const starsByRepo: Record<string, number> = {};

  const issuesUrl = `https://api.github.com/repos/${LIKES_STUDIO_REPO}/issues?labels=${encodeURIComponent(LIKES_LABEL)}&state=open&per_page=100`;
  const issuesRes = await doFetch(issuesUrl, { headers }).catch(() => null);
  if (issuesRes?.status === 403 || issuesRes?.status === 429) {
    rateLimited = true;
  } else if (issuesRes?.ok) {
    issuesBySlug = parseLikeIssuesPayload(await issuesRes.json());
  }

  await Promise.all(
    owners.map(async (owner) => {
      const reposUrl = `https://api.github.com/users/${encodeURIComponent(owner)}/repos?per_page=100&type=owner`;
      const res = await doFetch(reposUrl, { headers }).catch(() => null);
      if (res?.status === 403 || res?.status === 429) {
        rateLimited = true;
        return;
      }
      if (!res?.ok) return;
      const repos = await res.json();
      if (!Array.isArray(repos)) return;
      for (const r of repos) {
        if (r && typeof r.full_name === 'string') {
          starsByRepo[r.full_name.toLowerCase()] = Math.max(0, Number(r.stargazers_count ?? 0));
        }
      }
    }),
  );

  const snapshot: LiveGitHubLikesSnapshot = {
    issuesBySlug,
    starsByRepo,
    fetchedAt: now,
    rateLimited,
  };
  cachedSnapshot = snapshot;
  return snapshot;
}

export async function fetchGitHubAuthUser(
  token: string,
  fetchImpl: typeof fetch = fetch,
): Promise<GitHubLikesAuthUser> {
  const res = await fetchImpl('https://api.github.com/user', {
    headers: buildGitHubHeaders(token),
  });
  if (!res.ok) {
    throw new Error(
      res.status === 401
        ? 'GitHub 토큰이 올바르지 않거나 만료되었어요.'
        : `GitHub 계정 확인에 실패했어요 (HTTP ${res.status}).`,
    );
  }
  const data = (await res.json()) as { login?: string; avatar_url?: string };
  if (!data.login) throw new Error('GitHub 사용자 정보를 확인할 수 없어요.');
  return { login: data.login, avatarUrl: data.avatar_url };
}

export async function fetchUserHeartReactionsBySlug(params: {
  token: string;
  login: string;
  issueNumbersBySlug: Record<string, number>;
  fetchImpl?: typeof fetch;
}): Promise<Record<string, number>> {
  const doFetch = params.fetchImpl ?? fetch;
  const headers = buildGitHubHeaders(params.token);
  const loginLower = params.login.toLowerCase();
  const reactionIdsBySlug: Record<string, number> = {};

  await Promise.all(
    Object.entries(params.issueNumbersBySlug).map(async ([slug, issueNumber]) => {
      const url = `https://api.github.com/repos/${LIKES_STUDIO_REPO}/issues/${issueNumber}/reactions?content=heart&per_page=100`;
      const res = await doFetch(url, { headers }).catch(() => null);
      if (!res?.ok) return;
      const list = await res.json();
      if (!Array.isArray(list)) return;
      const mine = list.find(
        (r) => r && typeof r.id === 'number' && typeof r.user?.login === 'string' && r.user.login.toLowerCase() === loginLower,
      );
      if (mine) {
        reactionIdsBySlug[slug] = mine.id;
      }
    }),
  );

  return reactionIdsBySlug;
}

export async function toggleGitHubIssueHeart(params: {
  issueNumber: number;
  token: string;
  existingReactionId: number | null;
  fetchImpl?: typeof fetch;
}): Promise<{ liked: boolean; reactionId: number | null }> {
  const doFetch = params.fetchImpl ?? fetch;
  const headers = {
    ...buildGitHubHeaders(params.token),
    'Content-Type': 'application/json',
  };

  if (params.existingReactionId !== null) {
    const res = await doFetch(
      `https://api.github.com/repos/${LIKES_STUDIO_REPO}/issues/${params.issueNumber}/reactions/${params.existingReactionId}`,
      { method: 'DELETE', headers },
    );
    if (!res.ok && res.status !== 404) {
      throw new Error(`GitHub 좋아요 취소에 실패했어요 (HTTP ${res.status}).`);
    }
    return { liked: false, reactionId: null };
  }

  const res = await doFetch(
    `https://api.github.com/repos/${LIKES_STUDIO_REPO}/issues/${params.issueNumber}/reactions`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify({ content: 'heart' }),
    },
  );
  if (!res.ok) {
    if (res.status === 401 || res.status === 403) {
      throw new Error('GitHub 토큰에 Public repo 또는 Issues 쓰기 권한이 필요해요.');
    }
    throw new Error(`GitHub 온라인 좋아요 저장에 실패했어요 (HTTP ${res.status}).`);
  }
  const created = (await res.json()) as { id?: number };
  return {
    liked: true,
    reactionId: typeof created.id === 'number' ? created.id : null,
  };
}

export function resolveThemeLikes(params: {
  theme: Pick<GalleryThemeEntry, 'slug' | 'name' | 'repo' | 'repoUrl' | 'themeId' | 'likes'>;
  liveSnapshot: LiveGitHubLikesSnapshot | null;
  localLiked: boolean;
  githubConnected: boolean;
  remoteReactionId: number | null;
}): ThemeLikeViewModel {
  const { theme, liveSnapshot, localLiked, githubConnected, remoteReactionId } = params;
  const staticLikes: GalleryThemeLikes | undefined = theme.likes;
  const liveIssue = liveSnapshot?.issuesBySlug[theme.slug];
  const liveStars = liveSnapshot?.starsByRepo[theme.repo.toLowerCase()];

  const reactions = liveIssue ? liveIssue.reactions : (staticLikes?.reactions ?? 0);
  const stars = typeof liveStars === 'number' ? liveStars : (staticLikes?.stars ?? 0);
  const onlineCount = reactions + stars;
  const issueNumber = liveIssue?.issueNumber ?? staticLikes?.issueNumber;
  const issueUrl = liveIssue?.issueUrl ?? staticLikes?.issueUrl ?? buildFallbackLikeIssueUrl(theme);

  if (githubConnected) {
    const liked = remoteReactionId !== null;
    return {
      reactions,
      stars,
      onlineCount,
      displayCount: onlineCount,
      liked,
      syncedOnline: true,
      issueNumber,
      issueUrl,
      remoteReactionId,
    };
  }

  return {
    reactions,
    stars,
    onlineCount,
    displayCount: onlineCount + (localLiked ? 1 : 0),
    liked: localLiked,
    syncedOnline: false,
    issueNumber,
    issueUrl,
    remoteReactionId: null,
  };
}
