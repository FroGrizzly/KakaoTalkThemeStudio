import {
  AlertCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  FileSearch,
  GitPullRequest,
  Link2,
  Loader2,
  Palette,
  RefreshCw,
  Search,
  Share,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  isPublicGalleryEntry,
  isTrustedThemeUrl,
  type GalleryIndex,
  type GalleryThemeEntry,
} from '../core/galleryTypes';
import { shareOrDownloadKtheme, supportsNativeFileShare } from '../core/iosShare';
import { importKthemeFromBytes } from '../core/packagers';
import {
  fetchGalleryIndex,
  fetchRemoteBytes,
  loadProjectFromGalleryEntry,
  loadProjectFromGithubRepo,
} from '../core/remoteThemeLoader';
import { useStudioStore } from '../store/useStudioStore';

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

export function GalleryView() {
  const { loadProject, openValidatorWithBytes, setStatusMessage, setPreviewScreen } =
    useStudioStore();

  const [index, setIndex] = useState<GalleryIndex | null>(null);
  const [loadingIndex, setLoadingIndex] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [query, setQuery] = useState('');
  const [styleFilter, setStyleFilter] = useState<'all' | 'dark' | 'light'>('all');
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const [directInput, setDirectInput] = useState('');
  const [directBusy, setDirectBusy] = useState<'studio' | 'validator' | null>(null);
  const [showRegisterGuide, setShowRegisterGuide] = useState(false);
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

  const filteredThemes = useMemo(() => {
    const list = (index?.themes ?? []).filter((t) => isPublicGalleryEntry(t));
    const q = query.trim().toLowerCase();
    return list.filter((t) => {
      if (styleFilter !== 'all' && t.styleMode !== styleFilter) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.author.toLowerCase().includes(q) ||
        t.repo.toLowerCase().includes(q) ||
        t.themeId.toLowerCase().includes(q) ||
        t.tags.some((tag) => tag.toLowerCase().includes(q))
      );
    });
  }, [index, query, styleFilter]);

  const handleOpenInStudio = async (entry: GalleryThemeEntry) => {
    setBusyKey(`${entry.slug}:studio`);
    try {
      const { project } = await loadProjectFromGalleryEntry(entry);
      setPreviewScreen('chatroom');
      loadProject(project, entry.name);
      // Sync URL share parameter without page reload
      const url = new URL(window.location.href);
      url.searchParams.set('repo', entry.repo);
      url.searchParams.delete('mode');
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
          text: `${entry.name} (${fileName}) 공유 시트를 열었어요. 카카오톡 ‘나와의 채팅’으로 보내 바로 적용하세요.`,
        });
      } else if (outcome === 'downloaded') {
        setStatusMessage({
          kind: 'success',
          text: `${fileName} (${formatBytes(blob.size)})을 내려받았어요.`,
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
        text: err instanceof Error ? err.message : '원격 리포를 불러오지 못했어요.',
      });
    } finally {
      setDirectBusy(null);
    }
  };

  return (
    <main className="min-h-0 flex-1 overflow-y-auto bg-canvas p-3 sm:p-6">
      <div className="mx-auto max-w-6xl space-y-4 sm:space-y-5">
        {/* Header + SPI-style registry controls */}
        <div className="rounded-2xl border border-border bg-white p-4 shadow-2xs sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3 sm:gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-base font-extrabold text-text-primary">테마 갤러리</h1>
                <span className="rounded-full bg-canvas px-2.5 py-0.5 text-[11px] font-semibold text-text-secondary">
                  공개 {filteredThemes.length}개 · CI 자동 검증
                </span>
              </div>
              <p className="mt-1 text-xs text-text-secondary">
                <code>registry/themes.json</code>의 공개 테마 리포를 GitHub Actions CI가
                검증·색인해 제공합니다.
              </p>
            </div>

            <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
              <button
                type="button"
                onClick={() => setShowRegisterGuide((v) => !v)}
                aria-expanded={showRegisterGuide}
                className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-border bg-white px-3 py-2 text-xs font-semibold text-text-primary hover:bg-canvas sm:min-h-0 sm:flex-none sm:rounded-lg"
              >
                <GitPullRequest className="h-3.5 w-3.5" />
                <span>등록 방법</span>
              </button>
              <a
                href="https://github.com/FroGrizzly/KakaoTalkThemeStudio/edit/main/registry/themes.json"
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-accent px-3 py-2 text-xs font-bold text-accent-foreground hover:bg-black sm:min-h-0 sm:flex-none sm:rounded-lg"
              >
                <GitPullRequest className="h-3.5 w-3.5" />
                <span>PR로 테마 등록</span>
              </a>
            </div>
          </div>

          {/* Collapsible SPI-style PR registration guide */}
          {showRegisterGuide && (
            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700">
              <div className="font-bold text-slate-900">
                Swift Package Index 방식의 정적 테마 등록 절차 (GitHub Pages + CI)
              </div>
              <ol className="mt-2 list-decimal space-y-1 pl-4 leading-relaxed">
                <li>
                  테마 리포에 <code>ios/*.ktheme</code> (권장: 루트에{' '}
                  <code>theme-manifest.json</code> 포함)를 공개 저장소로 푸시합니다.
                </li>
                <li>
                  <code>registry/themes.json</code> 배열에{' '}
                  <code>https://github.com/&lt;owner&gt;/&lt;repo&gt;.git</code> 주소를 알파벳
                  순으로 추가해 Pull Request를 엽니다.
                </li>
                <li>
                  PR CI가 JSON 정렬·중복 검사와 <code>.ktheme</code> 자동 검증(오류 0건)을
                  통과하면, 머지 시 GitHub Pages 갤러리에 자동 반영됩니다.
                </li>
              </ol>
            </div>
          )}

          {/* Search + Direct repo open bar */}
          <div className="mt-4 grid grid-cols-1 gap-2.5 lg:grid-cols-[1fr_auto_1.2fr]">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-text-secondary" />
              <input
                type="search"
                aria-label="등록된 테마 검색"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="테마 이름, 제작자, 태그 검색…"
                className="min-h-[44px] w-full rounded-xl border border-border bg-white py-2 pr-3 pl-9 text-base text-text-primary outline-none focus:border-accent sm:min-h-0 sm:rounded-lg sm:text-xs"
              />
            </div>

            <div className="grid grid-cols-3 gap-1 rounded-xl border border-border bg-canvas p-1 sm:flex sm:items-center sm:rounded-lg sm:p-0.5">
              {(
                [
                  { id: 'all', label: '전체' },
                  { id: 'dark', label: '다크' },
                  { id: 'light', label: '라이트' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={styleFilter === opt.id}
                  onClick={() => setStyleFilter(opt.id)}
                  className={`min-h-[38px] rounded-lg px-3 py-1.5 text-xs font-semibold sm:min-h-0 sm:rounded-md ${
                    styleFilter === opt.id
                      ? 'bg-white text-text-primary shadow-2xs'
                      : 'text-text-secondary hover:text-text-primary'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleDirectOpen('studio');
              }}
              className="flex items-center gap-1.5"
            >
              <div className="relative min-w-0 flex-1">
                <Link2 className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-text-secondary" />
                <input
                  type="text"
                  aria-label="GitHub 리포 또는 raw .ktheme URL 직접 입력"
                  value={directInput}
                  onChange={(e) => setDirectInput(e.target.value)}
                  placeholder="owner/repo 또는 raw .ktheme URL"
                  className="min-h-[44px] w-full rounded-xl border border-border bg-white py-2 pr-2.5 pl-8 font-mono text-base text-text-primary outline-none focus:border-accent sm:min-h-0 sm:rounded-lg sm:text-[11px]"
                />
              </div>
              <button
                type="submit"
                disabled={!directInput.trim() || directBusy !== null}
                className="inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-xl border border-accent bg-accent px-3 py-2 text-xs font-semibold text-accent-foreground hover:bg-black disabled:opacity-45 sm:min-h-0 sm:rounded-lg sm:px-2.5"
              >
                {directBusy === 'studio' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Palette className="h-3.5 w-3.5" />
                )}
                <span>열기</span>
              </button>
              <button
                type="button"
                disabled={!directInput.trim() || directBusy !== null}
                onClick={() => void handleDirectOpen('validator')}
                className="inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-xl border border-border bg-white px-3 py-2 text-xs font-semibold text-text-primary hover:bg-canvas disabled:opacity-45 sm:min-h-0 sm:rounded-lg sm:px-2.5"
              >
                {directBusy === 'validator' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <FileSearch className="h-3.5 w-3.5" />
                )}
                <span>검증</span>
              </button>
            </form>
          </div>
        </div>

        {/* Loading / Error / Empty / Grid */}
        {loadingIndex ? (
          <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-14 text-xs font-semibold text-slate-600">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>갤러리 인덱스를 불러오는 중…</span>
          </div>
        ) : loadError ? (
          <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-rose-200 bg-rose-50/70 py-12 text-center">
            <AlertCircle className="h-6 w-6 text-rose-700" />
            <div className="text-xs font-bold text-rose-950">{loadError}</div>
            <button
              type="button"
              onClick={() => void reloadIndex()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs font-semibold text-rose-900 hover:bg-rose-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>다시 시도</span>
            </button>
          </div>
        ) : filteredThemes.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-12 text-center text-xs text-slate-600">
            {(index?.themes.length ?? 0) === 0
              ? '아직 등록된 테마가 없습니다. PR로 첫 테마 리포를 등록해 보세요.'
              : '검색 조건에 맞는 테마가 없습니다.'}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            {filteredThemes.map((theme) => {
              const openingStudio = busyKey === `${theme.slug}:studio`;
              const openingValidator = busyKey === `${theme.slug}:validator`;
              const sharingKtheme = busyKey === `${theme.slug}:share`;
              const swatches = [
                theme.palette.headerBg,
                theme.palette.mainBg,
                theme.palette.chatBg,
                theme.palette.sendBubbleBg,
                theme.palette.receiveBubbleBg,
                theme.palette.accent,
              ];

              return (
                <article
                  key={theme.slug}
                  className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs transition-shadow hover:shadow-md"
                >
                  {/* Visual Preview Banner */}
                  <div
                    className="relative flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-4"
                    style={{ backgroundColor: theme.palette.chatBg }}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      {theme.urls.iconPreview ? (
                        <img
                          src={theme.urls.iconPreview}
                          alt={`${theme.name} 아이콘`}
                          className="h-14 w-14 shrink-0 rounded-2xl border-2 border-white/80 object-cover shadow-md"
                        />
                      ) : (
                        <div
                          className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl text-sm font-black shadow-md"
                          style={{
                            backgroundColor: theme.palette.sendBubbleBg,
                            color: 'var(--dw-color-surface)',
                          }}
                        >
                          KT
                        </div>
                      )}
                      <div className="min-w-0 rounded-xl bg-slate-950/70 px-3 py-2 text-white backdrop-blur-xs">
                        <h2 className="truncate text-sm font-extrabold">{theme.name}</h2>
                        <div className="mt-0.5 truncate font-mono text-[10px] text-slate-300">
                          {theme.themeId} · v{theme.version}
                        </div>
                      </div>
                    </div>

                    {/* Desktop side mini phone thumbnails */}
                    <div className="hidden shrink-0 items-center gap-2 sm:flex">
                      {theme.urls.chatPreview && (
                        <img
                          src={theme.urls.chatPreview}
                          alt={`${theme.name} 대화방 미리보기`}
                          className="h-24 w-12 rounded-lg border-2 border-slate-900 object-cover shadow-md"
                        />
                      )}
                      {theme.urls.passcodePreview && (
                        <img
                          src={theme.urls.passcodePreview}
                          alt={`${theme.name} 잠금화면 미리보기`}
                          className="h-24 w-12 rounded-lg border-2 border-slate-900 object-cover shadow-md"
                        />
                      )}
                    </div>
                  </div>

                  {/* Mobile-first ALWAYS-VISIBLE dual visual strip (iPhone 375-430px) */}
                  {(theme.urls.chatPreview || theme.urls.passcodePreview) && (
                    <div className="grid grid-cols-2 gap-2 border-b border-border bg-canvas p-3 sm:hidden">
                      {theme.urls.chatPreview && (
                        <div className="relative h-32 overflow-hidden rounded-xl border border-border bg-slate-900">
                          <img
                            src={theme.urls.chatPreview}
                            alt={`${theme.name} 대화방 미리보기`}
                            className="h-full w-full object-cover"
                          />
                          <span className="absolute bottom-1.5 left-1.5 rounded-full bg-slate-950/75 px-2 py-0.5 text-[10px] font-bold text-white backdrop-blur-xs">
                            대화방
                          </span>
                        </div>
                      )}
                      {theme.urls.passcodePreview && (
                        <div className="relative h-32 overflow-hidden rounded-xl border border-border bg-slate-900">
                          <img
                            src={theme.urls.passcodePreview}
                            alt={`${theme.name} 잠금화면 미리보기`}
                            className="h-full w-full object-cover"
                          />
                          <span className="absolute bottom-1.5 left-1.5 rounded-full bg-slate-950/75 px-2 py-0.5 text-[10px] font-bold text-white backdrop-blur-xs">
                            잠금화면
                          </span>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Card Details */}
                  <div className="flex flex-1 flex-col justify-between gap-4 p-4">
                    <div className="space-y-3">
                      <p className="text-xs leading-relaxed text-slate-700">{theme.summary}</p>

                      {/* Badges */}
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-800 ring-1 ring-emerald-200">
                          <CheckCircle2 className="h-3 w-3" />
                          <span>
                            CI 검증 통과 · 오류 {theme.validation.errors} · 통과{' '}
                            {theme.validation.passedChecks}
                          </span>
                        </span>
                        {theme.platforms.ios && (
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">
                            iOS .ktheme ({formatBytes(theme.validation.kthemeBytes)})
                          </span>
                        )}
                        {theme.platforms.android && (
                          <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-900">
                            Android APK 프로젝트
                          </span>
                        )}
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 font-medium text-slate-600">
                          {theme.styleMode === 'dark' ? '다크 모드' : '라이트 모드'}
                        </span>
                      </div>

                      {/* Palette swatches + tags */}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1" aria-label="테마 색상 팔레트">
                          {swatches.map((hex, i) => (
                            <span
                              key={`${hex}-${i}`}
                              title={hex}
                              className="h-4 w-4 rounded-full border border-slate-300 shadow-2xs"
                              style={{ backgroundColor: hex }}
                            />
                          ))}
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {theme.tags.slice(0, 5).map((tag) => (
                            <span
                              key={tag}
                              className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600"
                            >
                              #{tag}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Action Bar — Mobile 44pt 2-up primary CTAs + Desktop compact row */}
                    <div className="flex flex-col gap-2.5 border-t border-border pt-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
                      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center sm:gap-1.5">
                        <button
                          type="button"
                          disabled={busyKey !== null}
                          onClick={() => void handleOpenInStudio(theme)}
                          className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-border bg-white px-3 py-2 text-xs font-bold text-text-primary hover:bg-canvas disabled:opacity-50 sm:min-h-0 sm:rounded-lg sm:border-accent sm:bg-accent sm:py-1.5 sm:text-accent-foreground sm:hover:bg-black"
                        >
                          {openingStudio ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Palette className="h-3.5 w-3.5" />
                          )}
                          <span>미리보기 · 열기</span>
                        </button>

                        <button
                          type="button"
                          disabled={busyKey !== null}
                          onClick={() => void handleShareOrDownloadKtheme(theme)}
                          className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-accent px-3 py-2 text-xs font-bold text-accent-foreground hover:bg-black disabled:opacity-50 sm:min-h-0 sm:rounded-lg sm:border sm:border-border sm:bg-white sm:px-2.5 sm:py-1.5 sm:font-semibold sm:text-text-primary sm:hover:bg-canvas"
                        >
                          {sharingKtheme ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : canNativeShare ? (
                            <Share className="h-3.5 w-3.5" />
                          ) : (
                            <Download className="h-3.5 w-3.5" />
                          )}
                          <span>{canNativeShare ? '카톡 바로 공유' : '.ktheme 받기'}</span>
                        </button>

                        <button
                          type="button"
                          disabled={busyKey !== null}
                          onClick={() => void handleOpenInValidator(theme)}
                          className="col-span-2 inline-flex min-h-[40px] items-center justify-center gap-1 rounded-xl border border-border bg-canvas px-2.5 py-1.5 text-xs font-semibold text-text-primary hover:bg-canvas disabled:opacity-50 sm:col-span-1 sm:min-h-0 sm:rounded-lg sm:bg-white"
                        >
                          {openingValidator ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <FileSearch className="h-3.5 w-3.5" />
                          )}
                          <span>패키지 검증기에서 열기</span>
                        </button>
                      </div>

                      <div className="flex items-center justify-end gap-3 text-[11px] font-semibold text-text-secondary">
                        {theme.urls.creditsUrl && (
                          <a
                            href={theme.urls.creditsUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="py-1 hover:text-text-primary hover:underline"
                          >
                            출처
                          </a>
                        )}
                        <a
                          href={theme.repoUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 py-1 hover:text-text-primary hover:underline"
                        >
                          <span>GitHub</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {index?.generatedAt && (
          <div className="text-right font-mono text-[10px] text-slate-400">
            인덱스 갱신 시각: {new Date(index.generatedAt).toLocaleString('ko-KR')}
          </div>
        )}
      </div>
    </main>
  );
}
