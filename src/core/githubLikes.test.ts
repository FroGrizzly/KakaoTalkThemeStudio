import { describe, expect, it, vi } from 'vitest';
import {
  buildAnonCounterKey,
  buildFallbackLikeIssueUrl,
  countPositiveIssueReactions,
  extractArchivedAnonFromIssue,
  extractThemeSlugFromIssue,
  fetchLiveAnonLikes,
  fetchLiveGitHubLikes,
  LIVE_ANON_POLL_INTERVAL_MS,
  LIVE_GITHUB_POLL_INTERVAL_MS,
  mergeLiveAnonSnapshot,
  mergeLiveFullSnapshot,
  parseLikeIssuesPayload,
  resetLikesSnapshotCache,
  resolveThemeLikes,
  toggleAnonymousOnlineLike,
  toggleGitHubIssueHeart,
  type LiveGitHubLikesSnapshot,
} from './githubLikes';

describe('githubLikes', () => {
  it('extracts theme slug and archived anonymous snapshot from GitHub Issue body', () => {
    expect(
      extractThemeSlugFromIssue({
        title: '[좋아요] RESCENE 밤밤밤 (wrong-title)',
        body: '<!-- theme-like-slug:frogrizzly-kakaotalktheme-rescene-bambambam -->\nhello',
      }),
    ).toBe('frogrizzly-kakaotalktheme-rescene-bambambam');

    expect(
      extractThemeSlugFromIssue({
        title: '[좋아요] 남주의 첫날밤 · 02 월영 (frogrizzly-kakaotalktheme-firstnight-wolyeong)',
        body: 'no marker',
      }),
    ).toBe('frogrizzly-kakaotalktheme-firstnight-wolyeong');

    expect(
      extractArchivedAnonFromIssue(
        'text\n<!-- theme-like-anon-snapshot:{"up":14,"down":2,"net":12,"updatedAt":"2026-12-15"} -->\n',
      ),
    ).toBe(12);

    expect(buildAnonCounterKey('frogrizzly-kakaotalktheme-rescene-bambambam', 'u')).toBe('rescene-bambambam-u');
    expect(buildAnonCounterKey('frogrizzly-kakaotalktheme-rescene-bambambam', 'd')).toBe('rescene-bambambam-d');
  });

  it('parses theme-likes issues, ignores PRs, and extracts reactions + archived anon count', () => {
    const parsed = parseLikeIssuesPayload([
      {
        number: 4,
        html_url: 'https://github.com/FroGrizzly/KakaoTalkThemeStudio/issues/4',
        title: '[좋아요] RESCENE 밤밤밤 (frogrizzly-kakaotalktheme-rescene-bambambam)',
        body: '<!-- theme-like-slug:frogrizzly-kakaotalktheme-rescene-bambambam -->\n<!-- theme-like-anon-snapshot:{"up":6,"down":1,"net":5} -->',
        reactions: { heart: 7, '+1': 2, '-1': 3 },
      },
      {
        number: 99,
        pull_request: {},
        html_url: 'https://github.com/FroGrizzly/KakaoTalkThemeStudio/pull/99',
        title: '[좋아요] Ignored PR (ignored-pr)',
        reactions: { heart: 10 },
      },
    ]);

    expect(Object.keys(parsed)).toEqual(['frogrizzly-kakaotalktheme-rescene-bambambam']);
    expect(parsed['frogrizzly-kakaotalktheme-rescene-bambambam']).toMatchObject({
      issueNumber: 4,
      reactions: 9,
      archivedAnon: 5,
    });
    expect(countPositiveIssueReactions({ heart: 3, '+1': 4 })).toBe(7);
  });

  it('aggregates anonymous web likes across different users without local double-counting', () => {
    const baseTheme = {
      slug: 'frogrizzly-kakaotalktheme-rescene-bambambam',
      name: 'RESCENE 밤밤밤 (BamBamBam)',
      repo: 'FroGrizzly/KakaoTalkTheme-RESCENE-BamBamBam',
      repoUrl: 'https://github.com/FroGrizzly/KakaoTalkTheme-RESCENE-BamBamBam',
      themeId: 'com.kakao.talk.theme.rescenebambambam',
      likes: {
        issueNumber: 4,
        issueUrl: 'https://github.com/FroGrizzly/KakaoTalkThemeStudio/issues/4',
        reactions: 2,
        stars: 1,
        anon: 3,
        total: 6,
      },
    };
    const liveSnapshot = {
      issuesBySlug: {
        'frogrizzly-kakaotalktheme-rescene-bambambam': {
          slug: 'frogrizzly-kakaotalktheme-rescene-bambambam',
          issueNumber: 4,
          issueUrl: 'https://github.com/FroGrizzly/KakaoTalkThemeStudio/issues/4',
          reactions: 5,
          archivedAnon: 3,
        },
      },
      starsByRepo: {
        'frogrizzly/kakaotalktheme-rescene-bambambam': 3,
      },
      anonBySlug: {
        'frogrizzly-kakaotalktheme-rescene-bambambam': { up: 6, down: 1, net: 5 },
      },
      fetchedAt: Date.now(),
      rateLimited: false,
    };

    // Anonymous User A who already synced their like online sees exact global total: 5 + 3 + 5 = 13 (NOT 14!)
    const anonUserA = resolveThemeLikes({
      theme: baseTheme,
      liveSnapshot,
      localLiked: true,
      offlinePendingDelta: 0,
      githubConnected: false,
      remoteReactionId: null,
    });
    expect(anonUserA.anon).toBe(5);
    expect(anonUserA.onlineCount).toBe(13);
    expect(anonUserA.displayCount).toBe(13);
    expect(anonUserA.liked).toBe(true);
    expect(anonUserA.syncedOnline).toBe(true);

    // Anonymous User B who has NOT liked yet sees the exact same global total: 13
    const anonUserB = resolveThemeLikes({
      theme: baseTheme,
      liveSnapshot,
      localLiked: false,
      offlinePendingDelta: 0,
      githubConnected: false,
      remoteReactionId: null,
    });
    expect(anonUserB.displayCount).toBe(13);
    expect(anonUserB.liked).toBe(false);

    // Falls back cleanly to GitHub Issue archivedAnon if live counter map is empty
    const fallbackView = resolveThemeLikes({
      theme: baseTheme,
      liveSnapshot: { ...liveSnapshot, anonBySlug: {} },
      localLiked: false,
      githubConnected: false,
      remoteReactionId: null,
    });
    expect(fallbackView.anon).toBe(3);
    expect(fallbackView.displayCount).toBe(11);
  });

  it('reconciles concurrent likes and unlikes across two anonymous users via PN-counter', async () => {
    const store: Record<string, number> = {};
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const hitMatch = /\/hit\/[^/]+\/([^/?]+)/.exec(url);
      if (hitMatch) {
        const key = decodeURIComponent(hitMatch[1]);
        store[key] = (store[key] ?? 0) + 1;
        return new Response(JSON.stringify({ value: store[key] }), { status: 200 });
      }
      const getMatch = /\/get\/[^/]+\/([^/?]+)/.exec(url);
      if (getMatch) {
        const key = decodeURIComponent(getMatch[1]);
        if (!(key in store)) return new Response(JSON.stringify({ error: 'Key not found' }), { status: 404 });
        return new Response(JSON.stringify({ value: store[key] }), { status: 200 });
      }
      return new Response('not found', { status: 404 });
    });

    const slug = 'frogrizzly-kakaotalktheme-rescene-bambambam';
    // User A likes -> net 1
    const afterA = await toggleAnonymousOnlineLike({ slug, willLike: true, fetchImpl: fetchMock as unknown as typeof fetch });
    expect(afterA).toEqual({ up: 1, down: 0, net: 1 });

    // User B likes -> net 2 (summed across both users!)
    const afterB = await toggleAnonymousOnlineLike({ slug, willLike: true, fetchImpl: fetchMock as unknown as typeof fetch });
    expect(afterB).toEqual({ up: 2, down: 0, net: 2 });

    // User A unlikes -> net 1 (preserves User B's like!)
    const afterAUnlike = await toggleAnonymousOnlineLike({ slug, willLike: false, fetchImpl: fetchMock as unknown as typeof fetch });
    expect(afterAUnlike).toEqual({ up: 2, down: 1, net: 1 });

    // User B unlikes -> net 0
    const afterBUnlike = await toggleAnonymousOnlineLike({ slug, willLike: false, fetchImpl: fetchMock as unknown as typeof fetch });
    expect(afterBUnlike).toEqual({ up: 2, down: 2, net: 0 });

    // Spurious extra unlike at net 0 MUST NOT increment down past up
    const afterSpuriousUnlike = await toggleAnonymousOnlineLike({ slug, willLike: false, fetchImpl: fetchMock as unknown as typeof fetch });
    expect(afterSpuriousUnlike).toEqual({ up: 2, down: 2, net: 0 });
    expect(store['rescene-bambambam-d']).toBe(2);

    // Next User C likes -> cleanly becomes net 1 (not poisoned!)
    const afterC = await toggleAnonymousOnlineLike({ slug, willLike: true, fetchImpl: fetchMock as unknown as typeof fetch });
    expect(afterC).toEqual({ up: 3, down: 2, net: 1 });
  });

  it('fetches live issues, stars, and anonymous PN-counters together and toggles GitHub reactions', async () => {
    resetLikesSnapshotCache();
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/issues?labels=theme-likes')) {
        return new Response(
          JSON.stringify([
            {
              number: 4,
              html_url: 'https://github.com/FroGrizzly/KakaoTalkThemeStudio/issues/4',
              body: '<!-- theme-like-slug:frogrizzly-kakaotalktheme-rescene-bambambam -->',
              reactions: { heart: 4, '+1': 1 },
            },
          ]),
          { status: 200 },
        );
      }
      if (url.includes('/users/FroGrizzly/repos')) {
        return new Response(
          JSON.stringify([
            { full_name: 'FroGrizzly/KakaoTalkTheme-RESCENE-BamBamBam', stargazers_count: 6 },
          ]),
          { status: 200 },
        );
      }
      if (url.includes('/get/frogrizzly-kts-likes-v1/rescene-bambambam-u')) {
        return new Response(JSON.stringify({ value: 5 }), { status: 200 });
      }
      if (url.includes('/get/frogrizzly-kts-likes-v1/rescene-bambambam-d')) {
        return new Response(JSON.stringify({ value: 1 }), { status: 200 });
      }
      if (url.endsWith('/issues/4/reactions') && init?.method === 'POST') {
        return new Response(JSON.stringify({ id: 777, content: 'heart' }), { status: 201 });
      }
      if (url.endsWith('/issues/4/reactions/777') && init?.method === 'DELETE') {
        return new Response(null, { status: 204 });
      }
      return new Response('not found', { status: 404 });
    });

    const snap = await fetchLiveGitHubLikes({
      force: true,
      owners: ['FroGrizzly'],
      slugs: ['frogrizzly-kakaotalktheme-rescene-bambambam'],
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    expect(snap.issuesBySlug['frogrizzly-kakaotalktheme-rescene-bambambam']?.reactions).toBe(5);
    expect(snap.starsByRepo['frogrizzly/kakaotalktheme-rescene-bambambam']).toBe(6);
    expect(snap.anonBySlug['frogrizzly-kakaotalktheme-rescene-bambambam']).toEqual({ up: 5, down: 1, net: 4 });

    const added = await toggleGitHubIssueHeart({
      issueNumber: 4,
      token: 'ghp_test',
      existingReactionId: null,
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    expect(added).toEqual({ liked: true, reactionId: 777 });

    const removed = await toggleGitHubIssueHeart({
      issueNumber: 4,
      token: 'ghp_test',
      existingReactionId: 777,
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    expect(removed).toEqual({ liked: false, reactionId: null });
  });

  it('builds a prefilled fallback GitHub issue URL when no issue exists yet', () => {
    const url = buildFallbackLikeIssueUrl({
      slug: 'example-theme',
      name: '예시 테마',
      repoUrl: 'https://github.com/example/theme',
      themeId: 'com.kakao.talk.theme.example',
    });
    expect(url).toContain('https://github.com/FroGrizzly/KakaoTalkThemeStudio/issues/new?');
    expect(url).toContain('labels=theme-likes');
  });

  describe('real-time live anonymous polling', () => {
    const slugA = 'frogrizzly-kakaotalktheme-rescene-bambambam';
    const slugB = 'frogrizzly-kakaotalktheme-rescene-woo';

    function counterFetch(values: Record<string, number>, calls: string[]) {
      return vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        calls.push(url);
        const key = decodeURIComponent(url.split('/').pop() ?? '');
        if (!(key in values)) return new Response('not found', { status: 404 });
        return new Response(JSON.stringify({ value: values[key] }), { status: 200 });
      }) as unknown as typeof fetch;
    }

    function baseSnapshot(): LiveGitHubLikesSnapshot {
      return {
        issuesBySlug: {
          [slugA]: {
            slug: slugA,
            issueNumber: 4,
            issueUrl: 'https://github.com/FroGrizzly/KakaoTalkThemeStudio/issues/4',
            reactions: 7,
            archivedAnon: 2,
          },
        },
        starsByRepo: { 'frogrizzly/kakaotalktheme-rescene-bambambam': 3 },
        anonBySlug: {
          [slugA]: { up: 4, down: 1, net: 3 },
          [slugB]: { up: 1, down: 0, net: 1 },
        },
        fetchedAt: 1_000,
        rateLimited: false,
      };
    }

    it('exposes a 15s anonymous cadence separate from the 3min GitHub cadence', () => {
      expect(LIVE_ANON_POLL_INTERVAL_MS).toBe(15_000);
      expect(LIVE_GITHUB_POLL_INTERVAL_MS).toBe(180_000);
      expect(LIVE_GITHUB_POLL_INTERVAL_MS).toBeGreaterThan(LIVE_ANON_POLL_INTERVAL_MS);
    });

    it('queries only abacus counters (never api.github.com) in batches of 4', async () => {
      const slugs = Array.from({ length: 9 }, (_, i) => `theme-${i}`);
      const values: Record<string, number> = {};
      for (const slug of slugs) values[`${slug}-u`] = 0;
      values['theme-0-u'] = 5;
      values['theme-0-d'] = 2;
      const calls: string[] = [];
      let inFlight = 0;
      let peak = 0;
      const base = counterFetch(values, calls);
      const fetchImpl = (async (input: RequestInfo | URL) => {
        inFlight += 1;
        peak = Math.max(peak, inFlight);
        await Promise.resolve();
        try {
          return await base(input);
        } finally {
          inFlight -= 1;
        }
      }) as typeof fetch;

      const update = await fetchLiveAnonLikes({ slugs: [...slugs, 'theme-0', ' THEME-1 '], fetchImpl });

      expect(calls.length).toBeGreaterThan(0);
      expect(calls.every((url) => url.startsWith('https://abacus.jasoncameron.dev/get/'))).toBe(true);
      expect(calls.some((url) => url.includes('api.github.com'))).toBe(false);
      expect(peak).toBeLessThanOrEqual(4);
      expect(Object.keys(update.anonBySlug).sort()).toEqual([...slugs].sort());
      expect(update.anonBySlug['theme-0']).toEqual({ up: 5, down: 2, net: 3 });
      expect(update.rateLimited).toBe(false);
      expect(update.fetchedAt).toBeGreaterThan(0);
    });

    it('reports abacus 429 as rateLimited and stops further batches', async () => {
      const calls: string[] = [];
      const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
        calls.push(String(input));
        return new Response('slow down', { status: 429 });
      }) as unknown as typeof fetch;
      const slugs = Array.from({ length: 8 }, (_, i) => `t-${i}`);

      const update = await fetchLiveAnonLikes({ slugs, fetchImpl });

      expect(calls.length).toBe(4);
      expect(update.rateLimited).toBe(true);
      expect(update.anonBySlug).toEqual({});
    });

    it('merges fresh anon counts while preserving issues, stars, and GitHub rate-limit state', () => {
      const prev = { ...baseSnapshot(), rateLimited: true };
      const merged = mergeLiveAnonSnapshot(prev, {
        anonBySlug: { [slugA]: { up: 9, down: 1, net: 8 }, 'brand-new': { up: 2, down: 0, net: 2 } },
        rateLimited: false,
        fetchedAt: 5_000,
      });

      expect(Object.keys(merged.anonBySlug).length).toBeGreaterThan(0);
      expect(merged.issuesBySlug).toBe(prev.issuesBySlug);
      expect(merged.starsByRepo).toBe(prev.starsByRepo);
      expect(merged.anonBySlug[slugA]).toEqual({ up: 9, down: 1, net: 8 });
      expect(merged.anonBySlug[slugB]).toEqual({ up: 1, down: 0, net: 1 });
      expect(merged.anonBySlug['brand-new']).toEqual({ up: 2, down: 0, net: 2 });
      expect(merged.fetchedAt).toBe(5_000);
      expect(merged.rateLimited).toBe(true);
      expect(prev.anonBySlug[slugA]).toEqual({ up: 4, down: 1, net: 3 });
    });

    it('never lets a poll that started before a click overwrite a protected slug', () => {
      const prev = baseSnapshot();
      // User clicked like on slugA; optimistic/fresh result already applied: net 4.
      const afterClick = mergeLiveAnonSnapshot(prev, {
        anonBySlug: { [slugA]: { up: 5, down: 1, net: 4 } },
        rateLimited: false,
        fetchedAt: 2_000,
      });
      expect(afterClick.anonBySlug[slugA].net).toBe(4);

      // A stale poll (began before the click) returns the pre-click count for slugA.
      const stale = {
        anonBySlug: { [slugA]: { up: 4, down: 1, net: 3 }, [slugB]: { up: 6, down: 0, net: 6 } },
        rateLimited: false,
        fetchedAt: 3_000,
      };
      const guarded = mergeLiveAnonSnapshot(afterClick, stale, new Set([slugA]));
      expect(guarded.anonBySlug[slugA]).toEqual({ up: 5, down: 1, net: 4 });
      expect(guarded.anonBySlug[slugB]).toEqual({ up: 6, down: 0, net: 6 });

      // Array form of the guard works too, and without the guard the stale value would win.
      expect(mergeLiveAnonSnapshot(afterClick, stale, [slugA]).anonBySlug[slugA].net).toBe(4);
      expect(mergeLiveAnonSnapshot(afterClick, stale).anonBySlug[slugA].net).toBe(3);
    });

    it('keeps the anonBySlug reference when nothing changed and builds a snapshot from null', () => {
      const prev = baseSnapshot();
      const same = mergeLiveAnonSnapshot(prev, {
        anonBySlug: { [slugA]: { ...prev.anonBySlug[slugA] } },
        rateLimited: false,
        fetchedAt: 4_000,
      });
      expect(same.anonBySlug).toBe(prev.anonBySlug);

      const fromNull = mergeLiveAnonSnapshot(null, {
        anonBySlug: { [slugB]: { up: 3, down: 1, net: 2 } },
        rateLimited: true,
        fetchedAt: 9,
      });
      expect(fromNull.issuesBySlug).toEqual({});
      expect(fromNull.starsByRepo).toEqual({});
      expect(fromNull.anonBySlug[slugB].net).toBe(2);
      expect(fromNull.rateLimited).toBe(false);
    });

    it('guards protected slugs when applying a full GitHub refresh', () => {
      const prev = baseSnapshot();
      const next: LiveGitHubLikesSnapshot = {
        issuesBySlug: {
          [slugA]: { ...prev.issuesBySlug[slugA], reactions: 6 },
        },
        starsByRepo: { 'frogrizzly/kakaotalktheme-rescene-bambambam': 4 },
        anonBySlug: {
          [slugA]: { up: 3, down: 1, net: 2 },
          [slugB]: { up: 7, down: 0, net: 7 },
        },
        fetchedAt: 8_000,
        rateLimited: false,
      };

      const guarded = mergeLiveFullSnapshot(prev, next, [slugA]);
      expect(guarded.issuesBySlug[slugA].reactions).toBe(7);
      expect(guarded.anonBySlug[slugA].net).toBe(3);
      expect(guarded.anonBySlug[slugB].net).toBe(7);
      expect(guarded.starsByRepo['frogrizzly/kakaotalktheme-rescene-bambambam']).toBe(4);
      expect(guarded.fetchedAt).toBe(8_000);

      expect(mergeLiveFullSnapshot(prev, next)).toBe(next);
      expect(mergeLiveFullSnapshot(null, next, [slugA])).toBe(next);
    });
  });
});
