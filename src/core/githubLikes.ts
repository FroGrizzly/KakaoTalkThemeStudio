import type { GalleryThemeEntry, GalleryThemeLikes } from './galleryTypes';

export const LIKES_STUDIO_REPO = 'FroGrizzly/KakaoTalkThemeStudio';
export const LIKES_LABEL = 'theme-likes';
export const ANON_COUNTER_BASE = 'https://abacus.jasoncameron.dev';
export const ANON_COUNTER_NAMESPACE = 'frogrizzly-kts-likes-v1';

const LOCAL_LIKES_KEY = 'kakaotalk-theme-studio:liked-themes:v2';
const GITHUB_TOKEN_KEY = 'kakaotalk-theme-studio:github-likes-token:v1';
const CACHE_TTL_MS = 15_000;
const ANON_BATCH_SIZE = 4;

/** Anonymous PN-counter poll cadence (abacus only — never touches the GitHub REST API). */
export const LIVE_ANON_POLL_INTERVAL_MS = 15_000;
/** Full GitHub REST refresh cadence, kept gentle for the 60 req/hr unauthenticated limit. */
export const LIVE_GITHUB_POLL_INTERVAL_MS = 180_000;
/** Minimum gap between resume-triggered full refreshes (focus + visibilitychange + online). */
export const LIVE_RESUME_MIN_GAP_MS = 10_000;

export interface LiveIssueLikeInfo {
  slug: string;
  issueNumber: number;
  issueUrl: string;
  reactions: number;
  archivedAnon: number;
}

export interface AnonCounterState {
  up: number;
  down: number;
  net: number;
}

export interface LiveGitHubLikesSnapshot {
  issuesBySlug: Record<string, LiveIssueLikeInfo>;
  starsByRepo: Record<string, number>;
  anonBySlug: Record<string, AnonCounterState>;
  fetchedAt: number;
  rateLimited: boolean;
}

export interface LiveAnonLikesUpdate {
  anonBySlug: Record<string, AnonCounterState>;
  rateLimited: boolean;
  fetchedAt: number;
}

export interface GitHubLikesAuthUser {
  login: string;
  avatarUrl?: string;
}

export interface ThemeLikeViewModel {
  reactions: number;
  stars: number;
  anon: number;
  onlineCount: number;
  displayCount: number;
  liked: boolean;
  syncedOnline: boolean;
  githubSynced: boolean;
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

/** Deterministic, URL-safe key for the shared anonymous PN-counter (<= 56 chars). */
export function buildAnonCounterKey(slug: string, direction: 'u' | 'd'): string {
  const clean = slug
    .toLowerCase()
    .replace(/^frogrizzly-kakaotalktheme-/, '')
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const base = clean.slice(0, 50) || 'theme';
  return `${base}-${direction}`;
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

export function extractArchivedAnonFromIssue(body?: string | null): number {
  const match = /<!--\s*theme-like-anon-snapshot:\s*(\{[^}]+\})\s*-->/i.exec(body ?? '');
  if (!match) return 0;
  try {
    const parsed = JSON.parse(match[1]) as { net?: unknown };
    const n = Number(parsed.net ?? 0);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  } catch {
    return 0;
  }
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
      archivedAnon: extractArchivedAnonFromIssue(issue.body),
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

async function readCounterKey(
  key: string,
  fetchImpl: typeof fetch,
): Promise<{ value: number; ok: boolean; rateLimited: boolean }> {
  const url = `${ANON_COUNTER_BASE}/get/${encodeURIComponent(ANON_COUNTER_NAMESPACE)}/${encodeURIComponent(key)}`;
  const res = await fetchImpl(url, { cache: 'no-store' }).catch(() => null);
  if (!res) return { value: 0, ok: false, rateLimited: false };
  if (res.status === 404) return { value: 0, ok: true, rateLimited: false };
  if (res.status === 429) return { value: 0, ok: false, rateLimited: true };
  if (!res.ok) return { value: 0, ok: false, rateLimited: false };
  const data = (await res.json().catch(() => null)) as { value?: unknown } | null;
  const val = Number(data?.value ?? 0);
  return { value: Number.isFinite(val) && val > 0 ? Math.floor(val) : 0, ok: true, rateLimited: false };
}

async function hitCounterKey(key: string, fetchImpl: typeof fetch): Promise<number> {
  const url = `${ANON_COUNTER_BASE}/hit/${encodeURIComponent(ANON_COUNTER_NAMESPACE)}/${encodeURIComponent(key)}`;
  const res = await fetchImpl(url, { cache: 'no-store' });
  if (!res.ok) {
    throw new Error(`온라인 좋아요 저장에 실패했어요 (HTTP ${res.status}).`);
  }
  const data = (await res.json()) as { value?: unknown };
  const val = Number(data?.value ?? 0);
  if (!Number.isFinite(val)) {
    throw new Error('온라인 좋아요 응답 형식이 올바르지 않아요.');
  }
  return Math.max(0, Math.floor(val));
}

export async function fetchAnonCounterForSlug(
  slug: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{ state: AnonCounterState | null; rateLimited: boolean }> {
  const upRes = await readCounterKey(buildAnonCounterKey(slug, 'u'), fetchImpl);
  if (!upRes.ok) {
    return { state: null, rateLimited: upRes.rateLimited };
  }
  if (upRes.value === 0) {
    return { state: { up: 0, down: 0, net: 0 }, rateLimited: false };
  }
  const downRes = await readCounterKey(buildAnonCounterKey(slug, 'd'), fetchImpl);
  if (!downRes.ok) {
    return { state: null, rateLimited: downRes.rateLimited };
  }
  const net = Math.max(0, upRes.value - downRes.value);
  return { state: { up: upRes.value, down: downRes.value, net }, rateLimited: false };
}

/**
 * Increments either the positive (`-u`) or negative (`-d`) PN-counter key
 * and reconciles with the sibling key so concurrent likes/unlikes from
 * multiple anonymous users aggregate accurately in real time.
 */
export async function toggleAnonymousOnlineLike(params: {
  slug: string;
  willLike: boolean;
  knownState?: AnonCounterState | null;
  fetchImpl?: typeof fetch;
}): Promise<AnonCounterState> {
  const doFetch = params.fetchImpl ?? fetch;
  const upKey = buildAnonCounterKey(params.slug, 'u');
  const downKey = buildAnonCounterKey(params.slug, 'd');

  if (params.willLike) {
    const up = await hitCounterKey(upKey, doFetch);
    const downRes = await readCounterKey(downKey, doFetch);
    const down = downRes.ok ? downRes.value : (params.knownState?.down ?? 0);
    const nextState = { up, down, net: Math.max(0, up - down) };
    if (cachedSnapshot) {
      cachedSnapshot = {
        ...cachedSnapshot,
        anonBySlug: { ...cachedSnapshot.anonBySlug, [params.slug]: nextState },
      };
    }
    return nextState;
  }

  // Guard against underflow: never increment `-d` past `-u` (prevents poisoning future likes)
  const preUpRes = await readCounterKey(upKey, doFetch);
  const preDownRes = await readCounterKey(downKey, doFetch);
  const preUp = preUpRes.ok ? preUpRes.value : (params.knownState?.up ?? 0);
  const preDown = preDownRes.ok ? preDownRes.value : (params.knownState?.down ?? 0);
  if (preUp <= preDown) {
    const clamped = { up: preUp, down: preDown, net: 0 };
    if (cachedSnapshot) {
      cachedSnapshot = {
        ...cachedSnapshot,
        anonBySlug: { ...cachedSnapshot.anonBySlug, [params.slug]: clamped },
      };
    }
    return clamped;
  }

  const down = await hitCounterKey(downKey, doFetch);
  const upRes = await readCounterKey(upKey, doFetch);
  const up = upRes.ok ? upRes.value : Math.max(down, preUp);
  const nextState = { up, down, net: Math.max(0, up - down) };
  if (cachedSnapshot) {
    cachedSnapshot = {
      ...cachedSnapshot,
      anonBySlug: { ...cachedSnapshot.anonBySlug, [params.slug]: nextState },
    };
  }
  return nextState;
}

function normalizeSlugs(slugs: readonly string[]): string[] {
  return Array.from(new Set(slugs.map((s) => s.trim().toLowerCase()).filter(Boolean)));
}

async function fetchAnonBySlugBatched(
  rawSlugs: readonly string[],
  fetchImpl: typeof fetch,
): Promise<{ anonBySlug: Record<string, AnonCounterState>; rateLimited: boolean }> {
  const slugs = normalizeSlugs(rawSlugs);
  const anonBySlug: Record<string, AnonCounterState> = {};
  let rateLimited = false;
  for (let i = 0; i < slugs.length; i += ANON_BATCH_SIZE) {
    const batch = slugs.slice(i, i + ANON_BATCH_SIZE);
    const results = await Promise.all(
      batch.map(async (slug) => ({ slug, res: await fetchAnonCounterForSlug(slug, fetchImpl) })),
    );
    for (const { slug, res } of results) {
      if (res.rateLimited) rateLimited = true;
      if (res.state) anonBySlug[slug] = res.state;
    }
    // Stop hammering a counter service that is already throttling us.
    if (rateLimited) break;
  }
  return { anonBySlug, rateLimited };
}

/**
 * Lightweight real-time poll: reads ONLY the anonymous abacus PN-counters
 * (batched by 4) so a 15s cadence never spends GitHub REST API quota.
 */
export async function fetchLiveAnonLikes(params: {
  slugs: readonly string[];
  fetchImpl?: typeof fetch;
}): Promise<LiveAnonLikesUpdate> {
  const fetchedAt = Date.now();
  const { anonBySlug, rateLimited } = await fetchAnonBySlugBatched(params.slugs, params.fetchImpl ?? fetch);
  return { anonBySlug, rateLimited, fetchedAt };
}

function toProtectedSet(protectedSlugs?: Iterable<string>): ReadonlySet<string> {
  if (!protectedSlugs) return new Set();
  return protectedSlugs instanceof Set ? protectedSlugs : new Set(protectedSlugs);
}

function sameAnonState(a: AnonCounterState | undefined, b: AnonCounterState): boolean {
  return Boolean(a) && a!.up === b.up && a!.down === b.down && a!.net === b.net;
}

/**
 * Merges a fresh anonymous-counter poll into the live snapshot. GitHub issue
 * reactions and stars are preserved untouched, and any slug in
 * `protectedSlugs` (a like/unlike that is in flight or landed after this poll
 * started) keeps its current value so a stale poll never clobbers a newer click.
 */
export function mergeLiveAnonSnapshot(
  prev: LiveGitHubLikesSnapshot | null,
  update: LiveAnonLikesUpdate,
  protectedSlugs?: Iterable<string>,
): LiveGitHubLikesSnapshot {
  const guard = toProtectedSet(protectedSlugs);
  const prevAnon = prev?.anonBySlug ?? {};
  let anonBySlug = prevAnon;
  for (const [slug, state] of Object.entries(update.anonBySlug)) {
    if (guard.has(slug) || sameAnonState(prevAnon[slug], state)) continue;
    if (anonBySlug === prevAnon) anonBySlug = { ...prevAnon };
    anonBySlug[slug] = state;
  }
  return {
    issuesBySlug: prev?.issuesBySlug ?? {},
    starsByRepo: prev?.starsByRepo ?? {},
    anonBySlug,
    fetchedAt: Math.max(prev?.fetchedAt ?? 0, update.fetchedAt),
    // `rateLimited` tracks the GitHub REST quota; abacus throttling is reported
    // on the update itself so callers can back off without a misleading hint.
    rateLimited: prev?.rateLimited ?? false,
  };
}

/**
 * Applies a full GitHub + anonymous refresh while keeping the current issue
 * reaction and anonymous counter for every protected slug (same reentrancy
 * guard as `mergeLiveAnonSnapshot`).
 */
export function mergeLiveFullSnapshot(
  prev: LiveGitHubLikesSnapshot | null,
  next: LiveGitHubLikesSnapshot,
  protectedSlugs?: Iterable<string>,
): LiveGitHubLikesSnapshot {
  const guard = toProtectedSet(protectedSlugs);
  if (!prev || guard.size === 0) return next;
  const issuesBySlug = { ...next.issuesBySlug };
  const anonBySlug = { ...next.anonBySlug };
  for (const slug of guard) {
    if (prev.issuesBySlug[slug]) issuesBySlug[slug] = prev.issuesBySlug[slug];
    if (prev.anonBySlug[slug]) anonBySlug[slug] = prev.anonBySlug[slug];
  }
  return { ...next, issuesBySlug, anonBySlug };
}

export async function fetchLiveGitHubLikes(options?: {
  token?: string | null;
  force?: boolean;
  owners?: string[];
  slugs?: string[];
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

  // Fetch live anonymous PN-counter totals in gentle batches of 4 to stay well below rate limits
  const anon = await fetchAnonBySlugBatched(
    [...(options?.slugs ?? []), ...Object.keys(issuesBySlug)],
    doFetch,
  );
  if (anon.rateLimited) rateLimited = true;
  const anonBySlug = anon.anonBySlug;

  const snapshot: LiveGitHubLikesSnapshot = {
    issuesBySlug,
    starsByRepo,
    anonBySlug,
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
  offlinePendingDelta?: number;
  githubConnected: boolean;
  remoteReactionId: number | null;
}): ThemeLikeViewModel {
  const {
    theme,
    liveSnapshot,
    localLiked,
    offlinePendingDelta = 0,
    githubConnected,
    remoteReactionId,
  } = params;
  const staticLikes: GalleryThemeLikes | undefined = theme.likes;
  const liveIssue = liveSnapshot?.issuesBySlug[theme.slug];
  const liveStars = liveSnapshot?.starsByRepo[theme.repo.toLowerCase()];
  const liveAnon = liveSnapshot?.anonBySlug[theme.slug];

  const reactions = liveIssue ? liveIssue.reactions : (staticLikes?.reactions ?? 0);
  const stars = typeof liveStars === 'number' ? liveStars : (staticLikes?.stars ?? 0);
  const archivedAnon = liveIssue ? liveIssue.archivedAnon : (staticLikes?.anon ?? 0);
  const anon = liveAnon ? liveAnon.net : archivedAnon;

  const onlineCount = reactions + stars + anon;
  const issueNumber = liveIssue?.issueNumber ?? staticLikes?.issueNumber;
  const issueUrl = liveIssue?.issueUrl ?? staticLikes?.issueUrl ?? buildFallbackLikeIssueUrl(theme);

  if (githubConnected) {
    const liked = remoteReactionId !== null;
    return {
      reactions,
      stars,
      anon,
      onlineCount,
      displayCount: onlineCount,
      liked,
      syncedOnline: true,
      githubSynced: true,
      issueNumber,
      issueUrl,
      remoteReactionId,
    };
  }

  return {
    reactions,
    stars,
    anon,
    onlineCount,
    displayCount: Math.max(0, onlineCount + offlinePendingDelta),
    liked: localLiked,
    syncedOnline: Boolean(liveAnon) && offlinePendingDelta === 0,
    githubSynced: false,
    issueNumber,
    issueUrl,
    remoteReactionId: null,
  };
}
