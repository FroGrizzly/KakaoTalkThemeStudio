import {
  AlertCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  FileSearch,
  Heart,
  Link2,
  Loader2,
  Eye,
  ChevronDown,
  LockKeyhole,
  MessageCircle,
  Moon,
  Star,
  Sun,
  X,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Share,
  Trash2,
  WifiOff,
} from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_GALLERY_SORT,
  GALLERY_SORT_OPTIONS,
  sortGalleryThemes,
  type GallerySortOption,
} from '../core/gallerySort';
import {
  isPublicGalleryEntry,
  isTrustedThemeUrl,
  type GalleryIndex,
  type GalleryThemeEntry,
} from '../core/galleryTypes';
import {
  clearGitHubLikesToken,
  fetchGitHubAuthUser,
  fetchLiveAnonLikes,
  fetchLiveGitHubLikes,
  fetchUserHeartReactionsBySlug,
  loadGitHubLikesToken,
  LIVE_ANON_POLL_INTERVAL_MS,
  LIVE_GITHUB_POLL_INTERVAL_MS,
  LIVE_RESUME_MIN_GAP_MS,
  loadLocalLikedSlugs,
  mergeLiveAnonSnapshot,
  mergeLiveFullSnapshot,
  resolveThemeLikes,
  saveGitHubLikesToken,
  saveLocalLikedSlugs,
  toggleAnonymousOnlineLike,
  toggleGitHubIssueHeart,
  type GitHubLikesAuthUser,
  type LiveGitHubLikesSnapshot,
  type ThemeLikeViewModel,
} from '../core/githubLikes';
import { shareOrDownloadKtheme, supportsNativeFileShare } from '../core/iosShare';
import {
  loadLocalGalleryEntries,
  removeLocalGalleryEntry,
  saveLocalGalleryEntry,
  type LocalGalleryThemeEntry,
} from '../core/localGallery';
import { importKthemeFromBytes } from '../core/packagers';
import {
  fetchGalleryIndex,
  fetchRemoteBytes,
  loadProjectFromGalleryEntry,
  loadProjectFromGithubRepo,
} from '../core/remoteThemeLoader';
import { runViewTransition } from '../core/viewTransition';
import { useFlipGrid } from '../hooks/useFlipGrid';
import { galleryBadge } from '../core/galleryBadges';
import { useStudioStore } from '../store/useStudioStore';
import { RhythmText } from './RhythmText';
import { ThemeSubmitModal } from './ThemeSubmitModal';

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

/** How long a like-count highlight stays mounted after a real-time increase. */
const LIKE_BUMP_MS = 1_200;
/** A user's own like/unlike within this window is never highlighted as a remote change. */
const OWN_MUTATION_QUIET_MS = 2_000;

type LiveSyncState = 'connecting' | 'live' | 'delayed' | 'offline';

function formatLiveSyncAge(fetchedAt: number | undefined, now: number): string | null {
  if (!fetchedAt) return null;
  const seconds = Math.max(0, Math.round((now - fetchedAt) / 1000));
  if (seconds < 10) return '방금 갱신';
  if (seconds < 60) return `${seconds}초 전 갱신`;
  return `${Math.floor(seconds / 60)}분 전 갱신`;
}

function readIsOnline(): boolean {
  return typeof navigator === 'undefined' || navigator.onLine !== false;
}

function GallerySortControl({
  value,
  onChange,
}: {
  value: GallerySortOption;
  onChange: (next: GallerySortOption) => void;
}) {
  const groupRef = useRef<HTMLDivElement>(null);
  const lastValueRef = useRef(value);
  const [pill, setPill] = useState<{ x: number; w: number; animate: boolean } | null>(null);

  const measurePill = useCallback(
    (animate: boolean) => {
      const group = groupRef.current;
      const active = group?.querySelector<HTMLButtonElement>(`button[data-sort-id="${value}"]`);
      if (!active) return;
      const next = { x: active.offsetLeft, w: active.offsetWidth, animate };
      setPill((prev) =>
        prev && prev.x === next.x && prev.w === next.w && prev.animate === next.animate ? prev : next,
      );
    },
    [value],
  );

  // Selection changes slide the pill; the very first paint places it instantly.
  useLayoutEffect(() => {
    const animate = lastValueRef.current !== value;
    lastValueRef.current = value;
    measurePill(animate);
  }, [measurePill, value]);

  // Container / viewport / font-load resizes re-measure without transition so
  // the pill tracks the active segment exactly instead of lagging behind.
  useEffect(() => {
    const group = groupRef.current;
    if (!group || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => measurePill(false));
    observer.observe(group);
    group.querySelectorAll('button').forEach((button) => observer.observe(button));
    return () => observer.disconnect();
  }, [measurePill]);

  return (
    <div ref={groupRef} role="group" aria-label="테마 정렬 기준" className="gallery-sort">
      <span
        className="gallery-sort-indicator"
        aria-hidden="true"
        data-ready={pill ? 'true' : undefined}
        data-instant={pill && !pill.animate ? 'true' : undefined}
        style={pill ? { width: `${pill.w}px`, transform: `translate3d(${pill.x}px, 0, 0)` } : undefined}
      />
      {GALLERY_SORT_OPTIONS.map((option) => (
        <button
          key={option.id}
          type="button"
          data-sort-id={option.id}
          aria-pressed={value === option.id}
          onClick={() => onChange(option.id)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function GalleryView() {
  const {
    setMode,
    loadProject,
    openValidatorWithBytes,
    setStatusMessage,
    setPreviewScreen,
    lastGallerySlug,
    lastGalleryShot,
    galleryScrollTop,
    setGalleryOrigin,
    setGalleryScrollTop,
  } = useStudioStore();
  const galleryMainRef = useRef<HTMLElement>(null);

  const [index, setIndex] = useState<GalleryIndex | null>(null);
  const [loadingIndex, setLoadingIndex] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [query, setQuery] = useState('');
  const [styleFilter, setStyleFilter] = useState<'all' | 'dark' | 'light' | 'liked'>('all');
  const [sortBy, setSortBy] = useState<GallerySortOption>(DEFAULT_GALLERY_SORT);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const [liveLikes, setLiveLikes] = useState<LiveGitHubLikesSnapshot | null>(null);
  const [refreshingLikes, setRefreshingLikes] = useState(false);
  const [isOnline, setIsOnline] = useState(readIsOnline);
  const [anonThrottled, setAnonThrottled] = useState(false);
  const [liveClock, setLiveClock] = useState(() => Date.now());
  const [likeBumps, setLikeBumps] = useState<Record<string, number>>({});

  // Linearizability guard: every like/unlike bumps a monotonic epoch for its
  // slug (on start AND on settle). A poll that captured an older epoch must
  // not overwrite those slugs, nor any slug whose mutation is still in flight.
  const mutationEpochRef = useRef(0);
  const slugMutationEpochRef = useRef(new Map<string, number>());
  const slugMutationAtRef = useRef(new Map<string, number>());
  const inFlightLikeSlugsRef = useRef(new Set<string>());
  const fullRefreshInFlightRef = useRef<Promise<LiveGitHubLikesSnapshot> | null>(null);
  const lastFullRefreshAtRef = useRef(0);
  const anonPollInFlightRef = useRef(false);
  const anonBackoffUntilRef = useRef(0);
  const liveBumpArmedRef = useRef(false);

  const markLikeMutation = useCallback((slug: string, phase: 'start' | 'settle') => {
    mutationEpochRef.current += 1;
    slugMutationEpochRef.current.set(slug, mutationEpochRef.current);
    slugMutationAtRef.current.set(slug, Date.now());
    if (phase === 'start') inFlightLikeSlugsRef.current.add(slug);
    else inFlightLikeSlugsRef.current.delete(slug);
  }, []);

  const collectProtectedSlugs = useCallback((startEpoch: number) => {
    const guarded = new Set(inFlightLikeSlugsRef.current);
    for (const [slug, epoch] of slugMutationEpochRef.current) {
      if (epoch > startEpoch) guarded.add(slug);
    }
    return guarded;
  }, []);
  const [localLikedSlugs, setLocalLikedSlugs] = useState<Set<string>>(() => loadLocalLikedSlugs());
  const [offlinePendingDeltas, setOfflinePendingDeltas] = useState<Record<string, number>>({});
  const [githubToken, setGithubToken] = useState<string>(() => loadGitHubLikesToken());
  const [tokenDraft, setTokenDraft] = useState('');
  const [githubUser, setGithubUser] = useState<GitHubLikesAuthUser | null>(null);
  const [remoteReactionIds, setRemoteReactionIds] = useState<Record<string, number>>({});
  const [connectingGithub, setConnectingGithub] = useState(false);
  const [syncOpen, setSyncOpen] = useState(false);
  const syncToggleRef = useRef<HTMLButtonElement>(null);

  const [linkOpen, setLinkOpen] = useState(false);
  const linkToggle = useRef<HTMLButtonElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const submitTriggerRef = useRef<HTMLButtonElement | null>(null);
  const closeSubmit = useCallback(() => {
    setSubmitOpen(false);
    requestAnimationFrame(() => submitTriggerRef.current?.focus());
  }, []);
  const openSubmitModal = useCallback((trigger: HTMLButtonElement | null) => {
    submitTriggerRef.current = trigger;
    setSubmitOpen(true);
  }, []);
  const [directInput, setDirectInput] = useState('');
  const [directBusy, setDirectBusy] = useState<'studio' | 'validator' | null>(null);
  const [submitOpen, setSubmitOpen] = useState(false);
  const [localThemes, setLocalThemes] = useState<LocalGalleryThemeEntry[]>(() =>
    loadLocalGalleryEntries(),
  );
  const canNativeShare = useMemo(() => supportsNativeFileShare(), []);

  const reloadIndex = useCallback(async () => {
    setLoadingIndex(true);
    setLoadError(null);
    try {
      const data = await fetchGalleryIndex();
      setIndex(data);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : '갤러리 목록을 불러오지 못했어요.');
    } finally {
      setLoadingIndex(false);
    }
  }, []);

  useEffect(() => {
    void reloadIndex();
  }, [reloadIndex]);

  useLayoutEffect(() => {
    if (!loadingIndex && galleryMainRef.current && galleryScrollTop > 0) {
      galleryMainRef.current.scrollTop = galleryScrollTop;
    }
  }, [loadingIndex, galleryScrollTop]);

  const publicThemes = useMemo(
    () => (index?.themes ?? []).filter((t) => isPublicGalleryEntry(t)),
    [index],
  );

  const publicOwners = useMemo(() => {
    const owners = new Set<string>(['FroGrizzly']);
    for (const t of publicThemes) {
      const owner = t.repo.split('/')[0];
      if (owner) owners.add(owner);
    }
    return [...owners];
  }, [publicThemes]);

  const publicSlugs = useMemo(
    () => publicThemes.map((t) => t.slug),
    [publicThemes],
  );

  const refreshLiveLikes = useCallback(
    (force = false, tokenOverride?: string, silent = false): Promise<LiveGitHubLikesSnapshot> => {
      // Background ticks share an in-flight full refresh instead of stacking requests.
      if (silent && fullRefreshInFlightRef.current) return fullRefreshInFlightRef.current;
      const activeToken = tokenOverride !== undefined ? tokenOverride : githubToken;
      const startEpoch = mutationEpochRef.current;
      lastFullRefreshAtRef.current = Date.now();
      if (!silent) setRefreshingLikes(true);
      const run = (async () => {
        try {
          const snap = await fetchLiveGitHubLikes({
            token: activeToken || undefined,
            force,
            owners: publicOwners,
            slugs: publicSlugs,
          });
          const protectedSlugs = collectProtectedSlugs(startEpoch);
          liveBumpArmedRef.current = true;
          setLiveLikes((prev) => mergeLiveFullSnapshot(prev, snap, protectedSlugs));
          setLiveClock(Date.now());
          return snap;
        } finally {
          if (!silent) setRefreshingLikes(false);
        }
      })();
      fullRefreshInFlightRef.current = run;
      run
        .finally(() => {
          if (fullRefreshInFlightRef.current === run) fullRefreshInFlightRef.current = null;
        })
        .catch(() => {});
      return run;
    },
    [githubToken, publicOwners, publicSlugs, collectProtectedSlugs],
  );

  useEffect(() => {
    if (publicThemes.length === 0) return;
    refreshLiveLikes(false).catch(() => {});
  }, [publicThemes.length, refreshLiveLikes]);

  const publicSlugsRef = useRef(publicSlugs);
  const refreshLiveLikesRef = useRef(refreshLiveLikes);
  useEffect(() => {
    publicSlugsRef.current = publicSlugs;
    refreshLiveLikesRef.current = refreshLiveLikes;
  }, [publicSlugs, refreshLiveLikes]);

  // Real-time sync: cheap anonymous-counter polls every 15s, a gentle full
  // GitHub refresh every 3min, plus throttled refreshes on resume events.
  // Everything pauses while the tab is hidden or the device is offline.
  useEffect(() => {
    let disposed = false;
    const canSync = () =>
      document.visibilityState === 'visible' && readIsOnline() && publicSlugsRef.current.length > 0;

    const pollAnon = async () => {
      if (!canSync() || anonPollInFlightRef.current || fullRefreshInFlightRef.current) {
        setLiveClock(Date.now());
        return;
      }
      if (Date.now() < anonBackoffUntilRef.current) return;
      anonPollInFlightRef.current = true;
      const startEpoch = mutationEpochRef.current;
      try {
        const update = await fetchLiveAnonLikes({ slugs: publicSlugsRef.current });
        if (disposed) return;
        setAnonThrottled(update.rateLimited);
        if (update.rateLimited) {
          anonBackoffUntilRef.current = Date.now() + LIVE_ANON_POLL_INTERVAL_MS * 4;
        }
        if (Object.keys(update.anonBySlug).length === 0) return;
        const protectedSlugs = collectProtectedSlugs(startEpoch);
        liveBumpArmedRef.current = true;
        setLiveLikes((prev) => mergeLiveAnonSnapshot(prev, update, protectedSlugs));
      } catch {
        // Network hiccup: keep the last known counts and try again next tick.
      } finally {
        anonPollInFlightRef.current = false;
        if (!disposed) setLiveClock(Date.now());
      }
    };

    const pollGitHub = () => {
      if (!canSync()) return;
      refreshLiveLikesRef.current(true, undefined, true).catch(() => {});
    };

    const resume = () => {
      if (!canSync()) return;
      if (Date.now() - lastFullRefreshAtRef.current < LIVE_RESUME_MIN_GAP_MS) return;
      pollGitHub();
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') resume();
    };
    const handleOnline = () => {
      setIsOnline(true);
      resume();
    };
    const handleOffline = () => setIsOnline(false);

    const anonTimer = window.setInterval(() => void pollAnon(), LIVE_ANON_POLL_INTERVAL_MS);
    const githubTimer = window.setInterval(pollGitHub, LIVE_GITHUB_POLL_INTERVAL_MS);
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', resume);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      disposed = true;
      window.clearInterval(anonTimer);
      window.clearInterval(githubTimer);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', resume);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [collectProtectedSlugs]);

  // Issue numbers rarely change; key the reaction lookup on them (not on every
  // live poll) so real-time ticks never re-query GitHub for the user's hearts.
  const issueNumbersKey = useMemo(() => {
    const issueNumbersBySlug: Record<string, number> = {};
    for (const t of publicThemes) {
      const num = liveLikes?.issuesBySlug[t.slug]?.issueNumber ?? t.likes?.issueNumber;
      if (typeof num === 'number') issueNumbersBySlug[t.slug] = num;
    }
    return JSON.stringify(issueNumbersBySlug);
  }, [publicThemes, liveLikes?.issuesBySlug]);

  // Resolve authenticated GitHub user & their existing ❤️ reactions across theme-likes issues
  useEffect(() => {
    let cancelled = false;
    if (!githubToken) {
      setGithubUser(null);
      setRemoteReactionIds({});
      return;
    }
    const issueNumbersBySlug = JSON.parse(issueNumbersKey) as Record<string, number>;

    setConnectingGithub(true);
    fetchGitHubAuthUser(githubToken)
      .then(async (user) => {
        if (cancelled) return;
        setGithubUser(user);
        if (Object.keys(issueNumbersBySlug).length > 0) {
          const ids = await fetchUserHeartReactionsBySlug({
            token: githubToken,
            login: user.login,
            issueNumbersBySlug,
          });
          if (!cancelled) setRemoteReactionIds(ids);
        }
      })
      .catch(() => {
        if (cancelled) return;
        setGithubUser(null);
        setRemoteReactionIds({});
      })
      .finally(() => {
        if (!cancelled) setConnectingGithub(false);
      });

    return () => {
      cancelled = true;
    };
  }, [githubToken, issueNumbersKey]);

  const allMergedThemes = useMemo(() => {
    const publicReposLower = new Set(publicThemes.map((t) => t.repo.toLowerCase()));
    const merged: Array<GalleryThemeEntry & { source?: 'local-device' }> = [
      ...localThemes.filter((lt) => !publicReposLower.has(lt.repo.toLowerCase())),
      ...publicThemes,
    ];
    return merged;
  }, [localThemes, publicThemes]);

  const likesBySlug = useMemo(() => {
    const map: Record<string, ThemeLikeViewModel> = {};
    const connected = Boolean(githubToken && githubUser);
    for (const theme of allMergedThemes) {
      map[theme.slug] = resolveThemeLikes({
        theme,
        liveSnapshot: liveLikes,
        localLiked: localLikedSlugs.has(theme.slug),
        offlinePendingDelta: offlinePendingDeltas[theme.slug] ?? 0,
        githubConnected: connected,
        remoteReactionId: remoteReactionIds[theme.slug] ?? null,
      });
    }
    return map;
  }, [allMergedThemes, liveLikes, localLikedSlugs, offlinePendingDeltas, githubToken, githubUser, remoteReactionIds]);

  const likedThemeCount = useMemo(
    () => allMergedThemes.reduce((acc, t) => acc + (likesBySlug[t.slug]?.liked ? 1 : 0), 0),
    [allMergedThemes, likesBySlug],
  );

  const filteredThemes = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = allMergedThemes.filter((t) => {
      if (styleFilter === 'liked') {
        if (!likesBySlug[t.slug]?.liked) return false;
      } else if (styleFilter !== 'all' && t.styleMode !== styleFilter) {
        return false;
      }
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.author.toLowerCase().includes(q) ||
        t.repo.toLowerCase().includes(q) ||
        t.themeId.toLowerCase().includes(q) ||
        t.tags.some((tag) => tag.toLowerCase().includes(q))
      );
    });
    return sortGalleryThemes(list, sortBy, (theme) => likesBySlug[theme.slug]?.displayCount ?? 0);
  }, [allMergedThemes, likesBySlug, query, styleFilter, sortBy]);

  const galleryGridRef = useRef<HTMLDivElement>(null);
  const orderedSlugs = useMemo(() => filteredThemes.map((t) => t.slug), [filteredThemes]);
  useFlipGrid(galleryGridRef, orderedSlugs);

  // Highlight like counts that rose because of a real-time refresh (other
  // users' likes) — never the very first snapshot, nor the user's own clicks.
  const prevDisplayCountsRef = useRef<Record<string, number> | null>(null);
  const hadLiveSnapshotRef = useRef(false);
  useEffect(() => {
    const counts: Record<string, number> = {};
    for (const [slug, info] of Object.entries(likesBySlug)) counts[slug] = info.displayCount;
    const prevCounts = prevDisplayCountsRef.current;
    const wasLive = hadLiveSnapshotRef.current;
    prevDisplayCountsRef.current = counts;
    hadLiveSnapshotRef.current = liveLikes !== null;
    const armed = liveBumpArmedRef.current;
    liveBumpArmedRef.current = false;
    if (!armed || !wasLive || !prevCounts) return;
    const now = Date.now();
    const bumped = Object.keys(counts).filter((slug) => {
      const before = prevCounts[slug];
      if (before === undefined || counts[slug] <= before) return false;
      if (inFlightLikeSlugsRef.current.has(slug)) return false;
      return now - (slugMutationAtRef.current.get(slug) ?? 0) > OWN_MUTATION_QUIET_MS;
    });
    if (bumped.length === 0) return;
    setLikeBumps((cur) => {
      const next = { ...cur };
      for (const slug of bumped) next[slug] = now;
      return next;
    });
  }, [likesBySlug, liveLikes]);

  useEffect(() => {
    const stamps = Object.values(likeBumps);
    if (stamps.length === 0) return;
    const wait = Math.max(0, Math.min(...stamps) + LIKE_BUMP_MS - Date.now());
    const timer = window.setTimeout(() => {
      const cutoff = Date.now() - LIKE_BUMP_MS + 16;
      setLikeBumps((cur) => {
        const next: Record<string, number> = {};
        for (const [slug, stamp] of Object.entries(cur)) if (stamp > cutoff) next[slug] = stamp;
        return next;
      });
    }, wait);
    return () => window.clearTimeout(timer);
  }, [likeBumps]);

  const handleToggleLike = async (theme: GalleryThemeEntry) => {
    const info = likesBySlug[theme.slug];
    if (!info) return;

    // Mode 1: Direct GitHub Issue Reaction API when GitHub token is connected
    if (githubToken && githubUser && typeof info.issueNumber === 'number') {
      setBusyKey(`${theme.slug}:like`);
      markLikeMutation(theme.slug, 'start');
      try {
        const res = await toggleGitHubIssueHeart({
          issueNumber: info.issueNumber,
          token: githubToken,
          existingReactionId: info.remoteReactionId,
        });
        setRemoteReactionIds((prev) => {
          const next = { ...prev };
          if (res.liked && res.reactionId !== null) next[theme.slug] = res.reactionId;
          else delete next[theme.slug];
          return next;
        });
        setLiveLikes((prev) => {
          if (!prev) return prev;
          const prevIssue = prev.issuesBySlug[theme.slug];
          const delta = res.liked ? 1 : -1;
          return {
            ...prev,
            issuesBySlug: {
              ...prev.issuesBySlug,
              [theme.slug]: {
                slug: theme.slug,
                issueNumber: info.issueNumber!,
                issueUrl: info.issueUrl,
                reactions: Math.max(0, (prevIssue?.reactions ?? info.reactions) + delta),
                archivedAnon: prevIssue?.archivedAnon ?? info.anon,
              },
            },
          };
        });
        setStatusMessage({
          kind: 'success',
          text: res.liked
            ? `${theme.name} 좋아요를 GitHub 온라인에 저장했어요.`
            : `${theme.name} GitHub 온라인 좋아요를 취소했어요.`,
        });
      } catch (err) {
        setStatusMessage({
          kind: 'error',
          text: err instanceof Error ? err.message : 'GitHub 온라인 좋아요 저장에 실패했어요.',
        });
      } finally {
        markLikeMutation(theme.slug, 'settle');
        setBusyKey(null);
      }
      return;
    }

    // Mode 2: Real-time cross-user anonymous online PN-counter (archived daily into GitHub Issues)
    const next = new Set(localLikedSlugs);
    const willLike = !next.has(theme.slug);
    if (willLike) next.add(theme.slug);
    else next.delete(theme.slug);
    setLocalLikedSlugs(next);
    saveLocalLikedSlugs(next);

    setBusyKey(`${theme.slug}:like`);
    markLikeMutation(theme.slug, 'start');
    try {
      const updated = await toggleAnonymousOnlineLike({
        slug: theme.slug,
        willLike,
        knownState: liveLikes?.anonBySlug[theme.slug] ?? null,
      });
      setOfflinePendingDeltas((prev) => {
        if (!(theme.slug in prev)) return prev;
        const copy = { ...prev };
        delete copy[theme.slug];
        return copy;
      });
      setLiveLikes((prev) => ({
        issuesBySlug: prev?.issuesBySlug ?? {},
        starsByRepo: prev?.starsByRepo ?? {},
        anonBySlug: {
          ...(prev?.anonBySlug ?? {}),
          [theme.slug]: updated,
        },
        fetchedAt: Date.now(),
        rateLimited: prev?.rateLimited ?? false,
      }));
      const nextTotal = info.reactions + info.stars + updated.net;
      setStatusMessage({
        kind: 'success',
        text: willLike
          ? `${theme.name} 좋아요가 온라인에 합산됐어요 (총 ${nextTotal}개).`
          : `${theme.name} 좋아요를 취소했어요 (총 ${nextTotal}개).`,
      });
    } catch {
      setOfflinePendingDeltas((prev) => ({
        ...prev,
        [theme.slug]: (prev[theme.slug] ?? 0) + (willLike ? 1 : -1),
      }));
      setStatusMessage({
        kind: 'info',
        text: '네트워크 연결이 원활하지 않아 이 기기에만 임시 반영됐어요.',
      });
    } finally {
      markLikeMutation(theme.slug, 'settle');
      setBusyKey(null);
    }
  };

  const handleConnectGithubToken = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = tokenDraft.trim();
    if (!trimmed) return;
    setConnectingGithub(true);
    try {
      const user = await fetchGitHubAuthUser(trimmed);
      saveGitHubLikesToken(trimmed);
      setGithubToken(trimmed);
      setGithubUser(user);
      setTokenDraft('');
      await refreshLiveLikes(true, trimmed);
      setStatusMessage({
        kind: 'success',
        text: `GitHub @${user.login} 연결 완료 — 이제 하트를 누르면 GitHub에 실시간 저장돼요.`,
      });
    } catch (err) {
      setStatusMessage({
        kind: 'error',
        text: err instanceof Error ? err.message : 'GitHub 토큰 연결에 실패했어요.',
      });
    } finally {
      setConnectingGithub(false);
    }
  };

  const handleDisconnectGithubToken = () => {
    clearGitHubLikesToken();
    setGithubToken('');
    setGithubUser(null);
    setRemoteReactionIds({});
    setStatusMessage({
      kind: 'info',
      text: 'GitHub 좋아요 직접 연결을 해제했어요.',
    });
  };

  const handleAddLocalTheme = (entry: LocalGalleryThemeEntry) => {
    setLocalThemes(saveLocalGalleryEntry(entry));
    setStatusMessage({
      kind: 'success',
      text: `${entry.name} 테마를 내 기기 갤러리에 추가했어요.`,
    });
  };

  const handleRemoveLocalTheme = (entry: GalleryThemeEntry) => {
    setLocalThemes(removeLocalGalleryEntry(entry.slug));
    setStatusMessage({
      kind: 'info',
      text: `${entry.name} 테마를 내 기기 갤러리에서 뺐어요.`,
    });
  };

  const handleOpenInStudio = async (
    entry: GalleryThemeEntry,
    screen: 'chatroom' | 'passcode' = 'chatroom',
    transitionTarget?: HTMLElement | null,
    fromShot = false,
  ) => {
    setBusyKey(`${entry.slug}:studio`);
    try {
      const { project } = await loadProjectFromGalleryEntry(entry);
      const scrollTop = galleryMainRef.current?.scrollTop ?? 0;
      const morphEl =
        transitionTarget ??
        galleryMainRef.current?.querySelector<HTMLElement>(
          `article[data-theme-slug="${entry.slug}"] .theme-pair`,
        ) ??
        null;

      runViewTransition(
        () => {
          setGalleryScrollTop(scrollTop);
          setGalleryOrigin(entry.slug, fromShot ? screen : null);
          setPreviewScreen(screen);
          loadProject(project, entry.name);
        },
        'to-studio',
        () => {
          if (morphEl) morphEl.style.viewTransitionName = 'theme-preview-stage';
        },
        () => {
          if (morphEl) morphEl.style.viewTransitionName = '';
        },
      );
      // Sync URL share parameter without page reload
      const url = new URL(window.location.href);
      url.searchParams.set('repo', entry.repo);
      url.searchParams.delete('mode');
      url.searchParams.delete('theme');
      url.searchParams.delete('ktheme');
      window.history.replaceState({}, '', url.toString());
    } catch (err) {
      setStatusMessage({
        kind: 'error',
        text: err instanceof Error ? err.message : '테마를 스튜디오로 불러오지 못했어요.',
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleOpenInValidator = async (entry: GalleryThemeEntry) => {
    setBusyKey(`${entry.slug}:validator`);
    try {
      const bytes = await fetchRemoteBytes(entry.urls.kthemeRaw);
      const fileName = entry.urls.kthemeRaw.split('/').pop() || `${entry.slug}.ktheme`;
      openValidatorWithBytes(fileName, bytes);
    } catch (err) {
      setStatusMessage({
        kind: 'error',
        text: err instanceof Error ? err.message : '검증용 .ktheme 파일을 불러오지 못했어요.',
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleShareOrDownloadKtheme = async (entry: GalleryThemeEntry) => {
    setBusyKey(`${entry.slug}:share`);
    try {
      const bytes = await fetchRemoteBytes(entry.urls.kthemeRaw);
      const fileName = entry.urls.kthemeRaw.split('/').pop() || `${entry.slug}.ktheme`;
      const blob = new Blob([bytes as Uint8Array<ArrayBuffer>], {
        type: 'application/octet-stream',
      });
      const outcome = await shareOrDownloadKtheme(blob, fileName, entry.name);
      if (outcome === 'shared') {
        setStatusMessage({
          kind: 'success',
          text: `${entry.name} (${fileName}) 공유를 마쳤어요.`,
        });
      } else if (outcome === 'downloaded') {
        setStatusMessage({
          kind: 'success',
          text: `${fileName} (${formatBytes(blob.size)}) 다운로드를 시작했어요.`,
        });
      }
    } catch (err) {
      setStatusMessage({
        kind: 'error',
        text: err instanceof Error ? err.message : '.ktheme 파일을 불러오지 못했어요.',
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleDirectOpen = async (target: 'studio' | 'validator') => {
    const raw = directInput.trim();
    if (!raw) return;
    setDirectBusy(target);
    try {
      if (isTrustedThemeUrl(raw)) {
        const bytes = await fetchRemoteBytes(raw);
        const fileName = raw.split('/').pop() || 'remote.ktheme';
        if (target === 'validator') {
          openValidatorWithBytes(fileName, bytes);
        } else {
          const project = await importKthemeFromBytes(bytes);
          loadProject(project, fileName);
        }
      } else {
        const res = await loadProjectFromGithubRepo(raw);
        if (target === 'validator') {
          openValidatorWithBytes(res.fileName, res.kthemeBytes);
        } else {
          setPreviewScreen('chatroom');
          loadProject(res.project, res.repoFullName);
        }
      }
    } catch (err) {
      setStatusMessage({
        kind: 'error',
        text: err instanceof Error ? err.message : 'GitHub 저장소를 열지 못했어요.',
      });
    } finally {
      setDirectBusy(null);
    }
  };

  const busy = busyKey !== null || directBusy !== null;
  const resetFilters = () => {
    setQuery('');
    setStyleFilter('all');
    setSortBy(DEFAULT_GALLERY_SORT);
    searchInput.current?.focus();
  };
  const liveSyncState: LiveSyncState = !isOnline
    ? 'offline'
    : !liveLikes
      ? 'connecting'
      : liveLikes.rateLimited || anonThrottled
        ? 'delayed'
        : 'live';
  const liveSyncLabel = {
    connecting: '연결 중',
    live: '실시간',
    delayed: '지연',
    offline: '오프라인',
  }[liveSyncState];
  const liveSyncAge = formatLiveSyncAge(liveLikes?.fetchedAt, Math.max(liveClock, liveLikes?.fetchedAt ?? 0));
  const liveSyncTitle =
    liveSyncState === 'offline'
      ? '오프라인이라 좋아요 집계를 잠시 멈췄어요.'
      : liveSyncState === 'delayed'
        ? '호출 한도에 걸려 좋아요 집계가 잠시 늦어지고 있어요.'
        : '좋아요가 15초마다 자동으로 갱신돼요.';
  const totalThemeCount = allMergedThemes.length;
  const hasThemes = totalThemeCount > 0;
  const hasActiveFilter = query.trim().length > 0 || styleFilter !== 'all';
  const activeFilterSummary = [
    query.trim() ? `‘${query.trim()}’` : null,
    styleFilter === 'light'
      ? '라이트 모드'
      : styleFilter === 'dark'
        ? '다크 모드'
        : styleFilter === 'liked'
          ? '좋아요한 테마'
          : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <main ref={galleryMainRef} className="gallery min-h-0 flex-1 overflow-y-auto">
      <div className="gallery-shell">
        <div className="gallery-toolbar">
          <h1>
            <img src={`${import.meta.env.BASE_URL}workshop.webp`} width="106" height="71" alt="" />
            <span className="gallery-heading-text">
              <RhythmText text="테마 갤러리" tier="title" />
            </span>
            {index && (
              <span className="gallery-count" aria-label={`표시된 테마 ${filteredThemes.length}개`}>
                <RhythmText text={hasActiveFilter ? `${filteredThemes.length}/${totalThemeCount}` : filteredThemes.length} tier="title" />
              </span>
            )}
          </h1>
          <div className="gallery-search">
            <Search aria-hidden="true" />
            <input
              ref={searchInput}
              type="search"
              enterKeyHint="search"
              aria-label="테마 검색"
              value={query}
              placeholder="테마 이름, 태그 검색"
              onChange={(e) => setQuery(e.target.value)}
            />
            {query && (
              <button
                type="button"
                aria-label="검색어 지우기"
                onClick={() => { setQuery(''); searchInput.current?.focus(); }}
              >
                <X />
              </button>
            )}
          </div>
          <div role="group" aria-label="화면 모드 및 좋아요 필터" className="gallery-filter">
            {([
              ['all', '전체'], ['light', '라이트'], ['dark', '다크'], ['liked', '좋아요'],
            ] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={styleFilter === id}
                onClick={() => setStyleFilter(id)}
              >
                {id === 'light' && <Sun />}
                {id === 'dark' && <Moon />}
                {id === 'liked' && <Heart className={likedThemeCount > 0 ? 'like-filter-icon' : undefined} />}
                <span>
                  <RhythmText text={id === 'liked' && likedThemeCount > 0 ? `${label} ${likedThemeCount}` : label} />
                </span>
              </button>
            ))}
          </div>
          <button
            type="button"
            className="gallery-btn create-theme"
            onClick={() => {
              setGalleryScrollTop(galleryMainRef.current?.scrollTop ?? 0);
              setGalleryOrigin(null);
              runViewTransition(() => setMode('studio'), 'to-studio');
            }}
          >
            <Plus /><RhythmText text="테마 만들기" />
          </button>
        </div>
        {hasThemes && !loadingIndex && !loadError && (
          <div className="gallery-results-bar">
            <GallerySortControl value={sortBy} onChange={setSortBy} />
            <div className="gallery-live" data-state={liveSyncState}>
              <span className="gallery-live-status" title={liveSyncTitle}>
                {liveSyncState === 'offline' ? (
                  <WifiOff aria-hidden="true" />
                ) : liveSyncState === 'delayed' ? (
                  <AlertCircle aria-hidden="true" />
                ) : (
                  <Radio aria-hidden="true" />
                )}
                <span className="gallery-live-label">{liveSyncLabel}</span>
                {liveSyncAge && <span className="gallery-live-age">{liveSyncAge}</span>}
              </span>
              <button
                type="button"
                className="gallery-btn gallery-live-refresh"
                disabled={refreshingLikes || !isOnline}
                aria-busy={refreshingLikes}
                aria-label={`좋아요 집계 새로고침 (${liveSyncLabel}${liveSyncAge ? `, ${liveSyncAge}` : ''})`}
                title={liveSyncTitle}
                onClick={() => {
                  refreshLiveLikes(true).catch(() => {});
                }}
              >
                {isOnline ? (
                  <RefreshCw aria-hidden="true" className={refreshingLikes ? 'animate-spin' : undefined} />
                ) : (
                  <WifiOff aria-hidden="true" />
                )}
                <span className="gallery-live-refresh-text">새로고침</span>
              </button>
            </div>
          </div>
        )}
        {hasActiveFilter && !loadingIndex && !loadError && filteredThemes.length > 0 && (
          <div className="gallery-active-filter">
            <span>
              <RhythmText text={`필터 적용 중: ${activeFilterSummary} (${filteredThemes.length}개 표시)`} />
            </span>
            <button type="button" className="gallery-reset-chip" onClick={resetFilters}>
              <X /><RhythmText text="필터 초기화" />
            </button>
          </div>
        )}
        <div role="status" className="sr-only">
          {loadingIndex ? '테마를 불러오는 중' : !loadError && `테마 ${filteredThemes.length}개`}
        </div>
        {loadingIndex ? (
          <div className="gallery-state"><Loader2 className="animate-spin" /><RhythmText text="테마를 불러오는 중…" /></div>
        ) : loadError ? (
          <div className="gallery-state" role="alert">
            <AlertCircle className="text-danger" /><RhythmText text={loadError} />
            <button type="button" className="gallery-btn" onClick={() => void reloadIndex()}><RefreshCw /><RhythmText text="다시 시도" /></button>
          </div>
        ) : filteredThemes.length === 0 ? (
          <div className="gallery-state">
            <p>
              <RhythmText
                text={
                  hasThemes
                    ? `${activeFilterSummary ? `${activeFilterSummary} ` : ''}검색 조건에 맞는 테마가 없어요.`
                    : '아직 등록된 테마가 없어요.'
                }
              />
            </p>
            <button
              type="button"
              className="gallery-btn primary"
              onClick={(e) => (hasThemes ? resetFilters() : openSubmitModal(e.currentTarget))}
            >
              <RhythmText text={hasThemes ? '전체 테마 보기' : '첫 테마 등록하기'} />
            </button>
          </div>
        ) : (
          <div ref={galleryGridRef} className="gallery-grid">
            {filteredThemes.map((theme) => {
              const { palette, urls, validation, name } = theme;
              const [series, title] = name.startsWith('RESCENE ')
                ? ['RESCENE', name.slice('RESCENE '.length)]
                : [theme.author, name];
              const opening = busyKey === `${theme.slug}:studio`;
              const checking = busyKey === `${theme.slug}:validator`;
              const sharing = busyKey === `${theme.slug}:share`;
              const togglingLike = busyKey === `${theme.slug}:like`;
              const likeInfo = likesBySlug[theme.slug];
              const issues = validation.errors + validation.warnings;
              const paletteColors = [
                palette.headerBg,
                palette.mainBg,
                palette.chatBg,
                palette.sendBubbleBg,
                palette.receiveBubbleBg,
                palette.accent,
              ];
              const isOriginCard = lastGallerySlug === theme.slug;
              return (
                <article
                  key={theme.slug}
                  className="theme-card"
                  aria-label={name}
                  data-theme-slug={theme.slug}
                  data-active-gallery-card={isOriginCard && !lastGalleryShot ? 'true' : undefined}
                >
                  <div className="theme-pair" style={{ backgroundColor: `color-mix(in srgb, ${palette.chatBg} 36%, var(--cream))` }}>
                    {([
                      ['chatroom', '대화방', urls.chatPreview, MessageCircle],
                      ['passcode', '잠금 화면', urls.passcodePreview, LockKeyhole],
                    ] as const).map(([screen, label, image, Icon]) => (
                      <button
                        key={screen}
                        type="button"
                        disabled={busy}
                        aria-busy={opening}
                        aria-label={`${name} ${label} 미리보기`}
                        data-active-gallery-shot={isOriginCard && lastGalleryShot === screen ? 'true' : undefined}
                        onClick={(e) => void handleOpenInStudio(theme, screen, e.currentTarget, true)}
                        className={`theme-shot ${screen}`}
                        style={{ backgroundColor: screen === 'chatroom' ? palette.chatBg : palette.mainBg }}
                      >
                        <span className="theme-photo">
                          {image && <img src={image} alt="" onError={(event) => { event.currentTarget.hidden = true; }} />}
                        </span>
                        <span className="shot-label"><Icon /><RhythmText text={label} /></span>
                      </button>
                    ))}
                  </div>
                  <div className="theme-body">
                    <details className="theme-info">
                      <summary>
                        {urls.iconPreview && <img className="theme-icon" src={urls.iconPreview} alt="" onError={(e) => { e.currentTarget.hidden = true; }} />}
                        <span className="min-w-0 flex-1">
                          <span className="theme-series">
                            {theme.source !== 'local-device' && galleryBadge(theme) === 'new' && (
                              <span className="theme-badge theme-badge-new" title="하루 안에 새로 나온 테마예요">NEW</span>
                            )}
                            {theme.source !== 'local-device' && galleryBadge(theme) === 'up' && (
                              <span className="theme-badge theme-badge-up" title="하루 안에 업데이트된 테마예요">UP</span>
                            )}
                            <RhythmText text={`${series}${theme.source === 'local-device' ? ' · 내 기기' : ''}`} />
                          </span>
                          <span className="theme-title"><RhythmText text={title} /></span>
                        </span>
                        {issues > 0 && <span className="text-danger"><RhythmText text={`확인 ${issues}건`} /></span>}
                        <span className="sr-only">테마 정보</span>
                        <span className="theme-chevron" aria-hidden="true"><ChevronDown /></span>
                      </summary>
                      <div className="theme-meta-row">
                        <span><RhythmText text={`${theme.styleMode === 'dark' ? '다크' : '라이트'} · v${theme.version}`} /></span>
                        <span
                          className="theme-swatches"
                          role="img"
                          aria-label={`테마 주요 색상 ${paletteColors.join(', ')}`}
                        >
                          {paletteColors.map((color, i) => (
                            <i key={i} style={{ backgroundColor: color }} title={color} />
                          ))}
                        </span>
                      </div>
                      <p><RhythmText text={theme.summary} /></p>
                      <p className="text-text-secondary">
                        <RhythmText text={theme.author} /><br /><RhythmText text={theme.themeId} />
                      </p>
                      <p className="flex flex-wrap gap-x-2 text-text-secondary">
                        {theme.tags.map((tag) => <span key={tag}><RhythmText text={`#${tag}`} /></span>)}
                      </p>
                      <div className="theme-platform-row">
                        {theme.platforms.ios && <span><RhythmText text={`iOS .ktheme (${formatBytes(validation.kthemeBytes)})`} /></span>}
                        {theme.platforms.android && (
                          <a className="inline-flex items-center gap-1 underline" href={theme.repoUrl} rel="noreferrer" target="_blank">
                            <RhythmText text="Android 프로젝트" /><ExternalLink />
                          </a>
                        )}
                      </div>
                      <p className="flex items-center gap-1">
                        {issues ? <AlertCircle className="text-danger" /> : <CheckCircle2 className="text-success" />}
                        <RhythmText text={`통과 ${validation.passedChecks} · 오류 ${validation.errors} · 경고 ${validation.warnings}`} />
                      </p>
                      {likeInfo && (
                        <div className="theme-likes-detail">
                          <span className="theme-likes-stats">
                            <Heart className="like-stat-heart" />
                            <RhythmText text={`웹 ${likeInfo.anon} · GitHub ${likeInfo.reactions}`} />
                            <span aria-hidden="true">·</span>
                            <Star />
                            <RhythmText text={`Star ${likeInfo.stars}`} />
                          </span>
                          <a href={likeInfo.issueUrl} target="_blank" rel="noreferrer">
                            <RhythmText text="GitHub 이슈" /><ExternalLink />
                          </a>
                        </div>
                      )}
                      <button
                        type="button"
                        className="gallery-btn w-full"
                        disabled={busy}
                        aria-busy={checking}
                        onClick={() => void handleOpenInValidator(theme)}
                      >
                        {checking ? <Loader2 className="animate-spin" /> : <FileSearch />}
                        <RhythmText text={checking ? '파일을 여는 중' : '파일 검증기에서 열기'} />
                      </button>
                      <div className="theme-info-links">
                        {urls.creditsUrl && <a href={urls.creditsUrl} target="_blank" rel="noreferrer"><RhythmText text="출처" /></a>}
                        <a href={theme.repoUrl} target="_blank" rel="noreferrer"><RhythmText text="GitHub" /> <ExternalLink /></a>
                        {theme.source === 'local-device' && (
                          <button
                            type="button"
                            className="ml-auto inline-flex items-center gap-1 text-danger"
                            onClick={() => {
                              if (window.confirm(`내 기기 갤러리에서 ‘${name}’ 테마를 뺄까요?`)) handleRemoveLocalTheme(theme);
                            }}
                          >
                            <Trash2 /><RhythmText text="빼기" />
                          </button>
                        )}
                      </div>
                    </details>
                    <div className="theme-actions">
                      {likeInfo && (
                        <button
                          type="button"
                          className={`gallery-btn like-btn${likeInfo.liked ? ' is-liked' : ''}`}
                          disabled={busy}
                          aria-pressed={likeInfo.liked}
                          aria-busy={togglingLike}
                          aria-label={`${name} 좋아요 ${likeInfo.displayCount}개${likeInfo.liked ? ' (좋아요 취소)' : ''}`}
                          title={`전체 온라인 좋아요 ${likeInfo.displayCount}개 (웹 ${likeInfo.anon} · GitHub 리액션 ${likeInfo.reactions} · Star ${likeInfo.stars})`}
                          onClick={() => void handleToggleLike(theme)}
                        >
                          {togglingLike ? (
                            <Loader2 className="animate-spin" />
                          ) : (
                            <Heart className={likeInfo.liked ? 'fill-current' : undefined} />
                          )}
                          <span
                            key={likeBumps[theme.slug] ?? 'steady'}
                            className="like-count"
                            data-live-bump={likeBumps[theme.slug] ? 'true' : undefined}
                          >
                            {likeInfo.displayCount}
                          </span>
                        </button>
                      )}
                      <button
                        type="button"
                        className="gallery-btn"
                        disabled={busy}
                        aria-busy={opening}
                        onClick={() => void handleOpenInStudio(theme)}
                      >
                        {opening ? <Loader2 className="animate-spin" /> : <Eye />}
                        <RhythmText text={opening ? '여는 중' : '미리보기'} />
                      </button>
                      <button
                        type="button"
                        className="gallery-btn primary"
                        disabled={busy}
                        aria-busy={sharing}
                        onClick={() => void handleShareOrDownloadKtheme(theme)}
                      >
                        {sharing ? <Loader2 className="animate-spin" /> : canNativeShare ? <Share /> : <Download />}
                        <RhythmText text={sharing ? '준비 중' : canNativeShare ? '테마 공유' : '.ktheme 받기'} />
                      </button>
                    </div>
                    <div className="sr-only" role="status">
                      {opening ? `${name} 미리보기를 여는 중` : sharing || checking ? `${name} 파일을 불러오는 중` : ''}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
        <footer>
          <div className="gallery-tools">
            <button
              ref={linkToggle}
              type="button"
              aria-expanded={linkOpen}
              aria-controls={linkOpen ? 'gallery-link' : undefined}
              onClick={() => setLinkOpen(!linkOpen)}
              className="gallery-btn"
            >
              <Link2 /><RhythmText text="링크로 열기" />
            </button>
            <button type="button" onClick={(e) => openSubmitModal(e.currentTarget)} className="gallery-btn">
              <Plus /><RhythmText text="테마 등록" />
            </button>
            <button
              ref={syncToggleRef}
              type="button"
              aria-expanded={syncOpen}
              aria-controls={syncOpen ? 'gallery-likes-sync' : undefined}
              onClick={() => setSyncOpen(!syncOpen)}
              className="gallery-btn"
            >
              <Heart className={githubUser ? 'fill-current like-filter-icon' : undefined} />
              <RhythmText text={githubUser ? `GitHub @${githubUser.login}` : 'GitHub 좋아요 동기화'} />
            </button>
          </div>
          {syncOpen && (
            <section
              id="gallery-likes-sync"
              aria-label="GitHub 온라인 좋아요 동기화"
              className="gallery-likes-panel"
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setSyncOpen(false);
                  syncToggleRef.current?.focus();
                }
              }}
            >
              <div className="gallery-likes-panel-head">
                <p>
                  <RhythmText
                    text={
                      githubUser
                        ? `GitHub @${githubUser.login} 계정이 연결되어 하트를 누르면 GitHub 이슈 리액션에 바로 저장됩니다.`
                        : '비로그인 웹 좋아요도 모든 유저에게 실시간 합산되며 GitHub 이슈 아카이브·리액션(❤️·👍)·저장소 Star와 통합 집계됩니다.'
                    }
                  />
                </p>
                <button
                  type="button"
                  className="gallery-btn"
                  disabled={refreshingLikes}
                  onClick={() => {
                    refreshLiveLikes(true).catch(() => {});
                  }}
                >
                  <RefreshCw className={refreshingLikes ? 'animate-spin' : undefined} />
                  <RhythmText text={refreshingLikes ? '불러오는 중' : '실시간 집계 새로고침'} />
                </button>
              </div>
              {githubUser ? (
                <div className="gallery-likes-connected">
                  <span>
                    <CheckCircle2 className="text-success" />
                    <RhythmText text={`@${githubUser.login} · 기기 간 온라인 좋아요 동기화 활성`} />
                  </span>
                  <button type="button" className="gallery-btn" onClick={handleDisconnectGithubToken}>
                    <RhythmText text="연결 해제" />
                  </button>
                </div>
              ) : (
                <form className="gallery-likes-token-form" onSubmit={(e) => void handleConnectGithubToken(e)}>
                  <input
                    type="password"
                    aria-label="GitHub Personal Access Token (선택)"
                    placeholder="선택: GitHub 토큰 입력 시 페이지에서 바로 온라인 ❤️ 토글"
                    autoCapitalize="none"
                    autoComplete="off"
                    spellCheck={false}
                    value={tokenDraft}
                    onChange={(e) => setTokenDraft(e.target.value)}
                  />
                  <button
                    type="submit"
                    disabled={!tokenDraft.trim() || connectingGithub}
                    className="gallery-btn primary"
                  >
                    {connectingGithub && <Loader2 className="animate-spin" />}
                    <RhythmText text="GitHub 연결" />
                  </button>
                  <a
                    className="gallery-btn"
                    href="https://github.com/settings/personal-access-tokens/new"
                    target="_blank"
                    rel="noreferrer"
                  >
                    <RhythmText text="토큰 발급" /><ExternalLink />
                  </a>
                </form>
              )}
              {liveLikes?.rateLimited && (
                <p className="gallery-likes-hint">
                  <RhythmText text="비로그인 GitHub API 호출 한도에 도달해 최신 빌드 스냅샷을 표시 중입니다." />
                </p>
              )}
            </section>
          )}
          {linkOpen && (
            <form
              id="gallery-link"
              className="gallery-link"
              onSubmit={(e) => {
                e.preventDefault();
                if (!busy) void handleDirectOpen('studio');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setLinkOpen(false);
                  linkToggle.current?.focus();
                }
              }}
            >
              <input
                autoFocus
                aria-label="GitHub 저장소 또는 .ktheme 원본 주소"
                placeholder="GitHub 소유자/저장소 또는 .ktheme 원본 주소"
                autoCapitalize="none"
                spellCheck={false}
                value={directInput}
                onChange={(e) => setDirectInput(e.target.value)}
              />
              <button type="submit" disabled={!directInput.trim() || busy} className="gallery-btn primary">
                {directBusy === 'studio' && <Loader2 className="animate-spin" />}
                <RhythmText text="스튜디오에서 열기" />
              </button>
              <button type="button" disabled={!directInput.trim() || busy} onClick={() => void handleDirectOpen('validator')} className="gallery-btn">
                {directBusy === 'validator' ? <Loader2 className="animate-spin" /> : <FileSearch />}<RhythmText text="파일 검증" />
              </button>
            </form>
          )}
          <a href={`${import.meta.env.BASE_URL}CREDITS.md`} target="_blank" rel="noreferrer">
            <RhythmText text="oozoofrog & Grizzly Bear" />
          </a>
        </footer>
      </div>
      {submitOpen && <ThemeSubmitModal publicRepos={publicThemes.map((t) => t.repo)} onAddLocalEntry={handleAddLocalTheme} onClose={closeSubmit} />}
    </main>
  );
}
