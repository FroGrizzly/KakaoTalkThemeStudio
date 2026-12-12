import {
  AlertCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  FileSearch,
  Link2,
  Loader2,
  Eye,
  Check,
  ChevronDown,
  LockKeyhole,
  MessageCircle,
  Moon,
  Sun,
  X,
  Plus,
  RefreshCw,
  Search,
  Share,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  isPublicGalleryEntry,
  isTrustedThemeUrl,
  type GalleryIndex,
  type GalleryThemeEntry,
} from '../core/galleryTypes';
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
import { useStudioStore } from '../store/useStudioStore';
import { ThemeSubmitModal } from './ThemeSubmitModal';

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

  const [linkOpen, setLinkOpen] = useState(false);
  const linkToggle = useRef<HTMLButtonElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const closeSubmit = useCallback(() => setSubmitOpen(false), []);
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

  const publicThemes = useMemo(
    () => (index?.themes ?? []).filter((t) => isPublicGalleryEntry(t)),
    [index],
  );

  const filteredThemes = useMemo(() => {
    const publicReposLower = new Set(publicThemes.map((t) => t.repo.toLowerCase()));
    const merged: Array<GalleryThemeEntry & { source?: 'local-device' }> = [
      ...localThemes.filter((lt) => !publicReposLower.has(lt.repo.toLowerCase())),
      ...publicThemes,
    ];
    const q = query.trim().toLowerCase();
    return merged.filter((t) => {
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
  }, [localThemes, publicThemes, query, styleFilter]);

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

  const handleOpenInStudio = async (entry: GalleryThemeEntry, screen: 'chatroom' | 'passcode' = 'chatroom') => {
    setBusyKey(`${entry.slug}:studio`);
    try {
      const { project } = await loadProjectFromGalleryEntry(entry);
      setPreviewScreen(screen);
      loadProject(project, entry.name);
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
    searchInput.current?.focus();
  };
  const hasThemes = publicThemes.length + localThemes.length > 0;

  return (
    <main className="gallery min-h-0 flex-1 overflow-y-auto">
      <div className="gallery-shell">
        <div className="gallery-heading">
          <div className="flex items-baseline gap-3">
            <h1 className="sr-only md:not-sr-only md:text-[28px] md:font-bold">테마 갤러리</h1>
            <span className="text-sm font-medium text-text-secondary">
              {index && `공개 ${publicThemes.length}개`}
              {localThemes.length > 0 && `${index ? ' · ' : ''}내 기기 ${localThemes.length}개`}
            </span>
          </div>
          <div className="flex gap-2">
            <button
              ref={linkToggle}
              aria-expanded={linkOpen}
              aria-controls={linkOpen ? 'gallery-link' : undefined}
              onClick={() => setLinkOpen(!linkOpen)}
              className="gallery-btn"
            >
              <Link2 />링크로 열기
            </button>
            <button onClick={() => setSubmitOpen(true)} className="gallery-btn"><Plus />테마 등록</button>
          </div>
        </div>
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
              스튜디오에서 열기
            </button>
            <button type="button" disabled={!directInput.trim() || busy} onClick={() => void handleDirectOpen('validator')} className="gallery-btn">
              {directBusy === 'validator' ? <Loader2 className="animate-spin" /> : <FileSearch />}파일 검증
            </button>
          </form>
        )}
        <div className="gallery-toolbar">
          <div className="gallery-search">
            <Search aria-hidden="true" />
            <input
              ref={searchInput}
              aria-label="테마 검색"
              value={query}
              placeholder="테마 이름, 제작자, 태그 검색"
              onChange={(e) => setQuery(e.target.value)}
            />
            {query && (
              <button aria-label="검색어 지우기" onClick={() => { setQuery(''); searchInput.current?.focus(); }}>
                <X />
              </button>
            )}
          </div>
          <div role="group" aria-label="화면 모드 필터" className="gallery-filter">
            {([
              ['all', '전체'], ['light', '라이트'], ['dark', '다크'],
            ] as const).map(([id, label]) => (
              <button key={id} aria-pressed={styleFilter === id} onClick={() => setStyleFilter(id)}>
                {styleFilter === id && <Check aria-hidden="true" />}{label}
              </button>
            ))}
          </div>
        </div>
        <div role="status" className="sr-only">
          {loadingIndex ? '테마를 불러오는 중' : !loadError && `테마 ${filteredThemes.length}개`}
        </div>
        {loadingIndex ? (
          <div className="gallery-state"><Loader2 className="animate-spin" />테마를 불러오는 중…</div>
        ) : loadError ? (
          <div className="gallery-state" role="alert">
            <AlertCircle className="text-danger" />{loadError}
            <button className="gallery-btn" onClick={() => void reloadIndex()}><RefreshCw />다시 시도</button>
          </div>
        ) : filteredThemes.length === 0 ? (
          <div className="gallery-state">
            <p>{hasThemes ? '검색 조건에 맞는 테마가 없어요.' : '아직 등록된 테마가 없어요.'}</p>
            <button className="gallery-btn primary" onClick={hasThemes ? resetFilters : () => setSubmitOpen(true)}>
              {hasThemes ? '전체 테마 보기' : '첫 테마 등록하기'}
            </button>
          </div>
        ) : (
          <div className="gallery-grid">
            {filteredThemes.map((theme) => {
              const { palette, urls, validation, name } = theme;
              const opening = busyKey === `${theme.slug}:studio`;
              const checking = busyKey === `${theme.slug}:validator`;
              const sharing = busyKey === `${theme.slug}:share`;
              const issues = validation.errors + validation.warnings;
              return (
                <article key={theme.slug} className="theme-card" aria-label={name}>
                  <div className="theme-pair" style={{ backgroundColor: `color-mix(in srgb, ${palette.chatBg} 60%, var(--dw-color-canvas))` }}>
                    {([
                      ['chatroom', '대화방', urls.chatPreview, MessageCircle],
                      ['passcode', '잠금 화면', urls.passcodePreview, LockKeyhole],
                    ] as const).map(([screen, label, image, Icon]) => (
                      <button key={screen} disabled={busy} aria-label={`${name} ${label} 미리보기`}
                        onClick={() => void handleOpenInStudio(theme, screen)}
                        className={`theme-shot ${screen}`}
                        style={{ backgroundColor: screen === 'chatroom' ? palette.chatBg : palette.mainBg }}>
                        <span className="theme-photo">
                          {image && <img src={image} alt="" onError={(event) => { event.currentTarget.hidden = true; }} />}
                        </span>
                        <span className="shot-label"><Icon />{label}</span>
                      </button>
                    ))}
                  </div>
                  <div className="theme-body">
                    <div className="flex items-center gap-3">
                      {urls.iconPreview && <img className="theme-icon" src={urls.iconPreview} alt="" onError={(e) => { e.currentTarget.hidden = true; }} />}
                      <div className="min-w-0">
                        <h2>{name}</h2>
                        <div className="mt-1 flex flex-wrap items-center gap-1 text-xs text-text-secondary">
                          {theme.styleMode === 'dark' ? <><Moon />다크</> : <><Sun />라이트</>}
                          <span>· v{theme.version}</span>
                          {theme.source === 'local-device' && <span>· 내 기기</span>}
                        </div>
                      </div>
                    </div>
                    <div className="theme-actions">
                      <button className="gallery-btn" disabled={busy} onClick={() => void handleOpenInStudio(theme)}>
                        {opening ? <Loader2 className="animate-spin" /> : <Eye />}{opening ? '여는 중' : '미리보기'}
                      </button>
                      <button className="gallery-btn primary" disabled={busy} onClick={() => void handleShareOrDownloadKtheme(theme)}>
                        {sharing ? <Loader2 className="animate-spin" /> : canNativeShare ? <Share /> : <Download />}
                        {sharing ? '준비 중' : canNativeShare ? '테마 공유' : '.ktheme 받기'}
                      </button>
                    </div>
                    <div className="sr-only" role="status">
                      {opening ? `${name} 미리보기를 여는 중` : sharing || checking ? `${name} 파일을 불러오는 중` : ''}
                    </div>
                    <details className="theme-info">
                      <summary>
                        <span className="theme-swatches" aria-label="테마 색상">
                          {[palette.headerBg, palette.mainBg, palette.chatBg, palette.sendBubbleBg, palette.receiveBubbleBg, palette.accent].map((color, i) => (
                            <i key={i} style={{ backgroundColor: color }} title={color} />
                          ))}
                        </span>
                        {issues > 0 && <span className="text-danger">확인 {issues}건</span>}
                        <span className="inline-flex items-center gap-1">테마 정보<ChevronDown /></span>
                      </summary>
                      <p>{theme.summary}</p>
                      <p className="text-text-secondary">{theme.author}<br />{theme.themeId}</p>
                      <p className="flex flex-wrap gap-x-2 text-text-secondary">
                        {theme.tags.map((tag) => <span key={tag}>#{tag}</span>)}
                      </p>
                      <p>{theme.platforms.ios && `iOS .ktheme (${formatBytes(validation.kthemeBytes)})`}
                        {theme.platforms.android && <a className="flex items-center gap-1 underline" href={theme.repoUrl} rel="noreferrer" target="_blank">Android 프로젝트<ExternalLink /></a>}
                      </p>
                      <p className="flex items-center gap-1">
                        {issues ? <AlertCircle className="text-danger" /> : <CheckCircle2 className="text-success" />}
                        통과 {validation.passedChecks} · 오류 {validation.errors} · 경고 {validation.warnings}
                      </p>
                      <button className="gallery-btn w-full" disabled={busy} onClick={() => void handleOpenInValidator(theme)}>
                        {checking ? <Loader2 className="animate-spin" /> : <FileSearch />}{checking ? '파일을 여는 중' : '파일 검증기에서 열기'}
                      </button>
                      <div className="flex flex-wrap gap-4">
                        {urls.creditsUrl && <a href={urls.creditsUrl} target="_blank" rel="noreferrer">출처</a>}
                        <a href={theme.repoUrl} target="_blank" rel="noreferrer">GitHub <ExternalLink /></a>
                        {theme.source === 'local-device' && (
                          <button className="ml-auto inline-flex items-center gap-1 text-danger" onClick={() => {
                            if (window.confirm(`내 기기 갤러리에서 ‘${name}’ 테마를 뺄까요?`)) handleRemoveLocalTheme(theme);
                          }}><Trash2 />빼기</button>
                        )}
                      </div>
                    </details>
                  </div>
                </article>
              );
            })}
          </div>
        )}
        {index?.generatedAt && (
          <footer className="py-6 text-right text-xs text-text-secondary">
            목록 업데이트 {new Date(index.generatedAt).toLocaleString('ko-KR')}
          </footer>
        )}
      </div>
      {submitOpen && <ThemeSubmitModal publicRepos={publicThemes.map((t) => t.repo)} onAddLocalEntry={handleAddLocalTheme} onClose={closeSubmit} />}
    </main>
  );
}
