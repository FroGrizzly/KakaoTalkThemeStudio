import { describe, expect, it, vi } from 'vitest';
import {
  buildFallbackLikeIssueUrl,
  countPositiveIssueReactions,
  extractThemeSlugFromIssue,
  fetchLiveGitHubLikes,
  parseLikeIssuesPayload,
  resetLikesSnapshotCache,
  resolveThemeLikes,
  toggleGitHubIssueHeart,
} from './githubLikes';

describe('githubLikes', () => {
  it('extracts theme slug from HTML comment marker or issue title', () => {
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
  });

  it('parses theme-likes issues, ignores PRs, and sums heart + +1 reactions', () => {
    const parsed = parseLikeIssuesPayload([
      {
        number: 4,
        html_url: 'https://github.com/FroGrizzly/KakaoTalkThemeStudio/issues/4',
        title: '[좋아요] RESCENE 밤밤밤 (frogrizzly-kakaotalktheme-rescene-bambambam)',
        body: '<!-- theme-like-slug:frogrizzly-kakaotalktheme-rescene-bambambam -->',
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
    });
    expect(countPositiveIssueReactions({ heart: 3, '+1': 4 })).toBe(7);
  });

  it('resolves live online counts cleanly for both anonymous optimistic and GitHub-synced modes', () => {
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
        total: 3,
      },
    };
    const liveSnapshot = {
      issuesBySlug: {
        'frogrizzly-kakaotalktheme-rescene-bambambam': {
          slug: 'frogrizzly-kakaotalktheme-rescene-bambambam',
          issueNumber: 4,
          issueUrl: 'https://github.com/FroGrizzly/KakaoTalkThemeStudio/issues/4',
          reactions: 5,
        },
      },
      starsByRepo: {
        'frogrizzly/kakaotalktheme-rescene-bambambam': 3,
      },
      fetchedAt: Date.now(),
      rateLimited: false,
    };

    // Anonymous user who clicked local heart sees live 8 + 1 optimistic = 9
    const anonLiked = resolveThemeLikes({
      theme: baseTheme,
      liveSnapshot,
      localLiked: true,
      githubConnected: false,
      remoteReactionId: null,
    });
    expect(anonLiked.onlineCount).toBe(8);
    expect(anonLiked.displayCount).toBe(9);
    expect(anonLiked.liked).toBe(true);
    expect(anonLiked.syncedOnline).toBe(false);

    // Connected GitHub user with remoteReactionId does NOT double-count
    const syncedLiked = resolveThemeLikes({
      theme: baseTheme,
      liveSnapshot,
      localLiked: true,
      githubConnected: true,
      remoteReactionId: 555,
    });
    expect(syncedLiked.onlineCount).toBe(8);
    expect(syncedLiked.displayCount).toBe(8);
    expect(syncedLiked.liked).toBe(true);
    expect(syncedLiked.syncedOnline).toBe(true);
  });

  it('fetches live issues and stars via GitHub REST API and toggles heart reactions', async () => {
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
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    expect(snap.issuesBySlug['frogrizzly-kakaotalktheme-rescene-bambambam']?.reactions).toBe(5);
    expect(snap.starsByRepo['frogrizzly/kakaotalktheme-rescene-bambambam']).toBe(6);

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
});
