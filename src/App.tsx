import {
  BookOpen,
  CheckCircle2,
  Download,
  FileSearch,
  LayoutGrid,
  MessagesSquare,
  Palette,
  Redo2,
  Share,
  SlidersHorizontal,
  Smartphone,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ExportModal } from './components/ExportModal';
import { FileValidatorView } from './components/FileValidatorView';
import { GalleryView } from './components/GalleryView';
import { GuideReferenceView } from './components/GuideReferenceView';
import { InspectorPanel } from './components/InspectorPanel';
import { LivePreview } from './components/LivePreview';
import { LiveValidatorPanel } from './components/LiveValidatorPanel';
import { supportsNativeFileShare } from './core/iosShare';
import { importKthemeFromBytes } from './core/packagers';
import { THEME_PRESETS } from './core/presets';
import {
  fetchGalleryIndex,
  fetchRemoteBytes,
  loadProjectFromGalleryEntry,
  loadProjectFromGithubRepo,
} from './core/remoteThemeLoader';
import type { ThemeProject } from './core/types';
import { validateThemeProject } from './core/validator';
import { useStudioStore } from './store/useStudioStore';
import { useKnownGalleryThemes } from './hooks/useKnownGalleryThemes';

type MobileStudioPane = 'preview' | 'edit' | 'validate';

export function App() {
  const {
    mode,
    project,
    past,
    future,
    statusMessage,
    setMode,
    setPreviewScreen,
    applyPreset,
    loadProject,
    openValidatorWithBytes,
    setStatusMessage,
    hydrateAssetsFromIdb,
    undo,
    redo,
  } = useStudioStore();

  const [exportOpen, setExportOpen] = useState(false);
  const [mobileStudioPane, setMobileStudioPane] = useState<MobileStudioPane>('preview');
  const deepLinkHandledRef = useRef(false);
  const canNativeShare = useMemo(() => supportsNativeFileShare(), []);

  const knownThemes = useKnownGalleryThemes();
  const liveSummary = useMemo(
    () => validateThemeProject(project, { knownThemes }).summary,
    [project, knownThemes],
  );
  const issueBadgeCount = liveSummary.errors + liveSummary.warnings;

  useEffect(() => {
    void hydrateAssetsFromIdb();
  }, [hydrateAssetsFromIdb]);

  // Reset mobile Studio pane to Preview first whenever entering Studio mode
  useEffect(() => {
    if (mode === 'studio') {
      setMobileStudioPane('preview');
    }
  }, [mode]);

  // Handle deep-link query params (?mode=gallery|validator, ?repo=owner/repo, ?theme=slug, ?ktheme=rawUrl)
  useEffect(() => {
    if (deepLinkHandledRef.current) return;
    deepLinkHandledRef.current = true;

    const params = new URLSearchParams(window.location.search);
    const modeParam = params.get('mode');
    const repoParam = params.get('repo');
    const themeSlug = params.get('theme');
    const kthemeUrl = params.get('ktheme');

    if (!repoParam && !themeSlug && !kthemeUrl) {
      if (modeParam === 'gallery' || modeParam === 'validator' || modeParam === 'studio' || modeParam === 'guide') {
        setMode(modeParam);
      }
      return;
    }

    const openTarget = modeParam === 'validator' ? 'validator' : 'studio';

    void (async () => {
      setStatusMessage({ kind: 'info', text: '원격 테마를 불러오는 중…' });
      try {
        if (themeSlug) {
          const idx = await fetchGalleryIndex();
          const entry = idx.themes.find((t) => t.slug === themeSlug);
          if (!entry) throw new Error(`갤러리에서 '${themeSlug}' 테마를 찾지 못했어요.`);
          const res = await loadProjectFromGalleryEntry(entry);
          if (openTarget === 'validator') {
            openValidatorWithBytes(res.fileName, res.kthemeBytes);
            setStatusMessage({ kind: 'success', text: `${entry.name} 검증을 실행했어요.` });
          } else {
            setPreviewScreen('chatroom');
            loadProject(res.project, entry.name);
          }
        } else if (repoParam) {
          const res = await loadProjectFromGithubRepo(repoParam);
          if (openTarget === 'validator') {
            openValidatorWithBytes(res.fileName, res.kthemeBytes);
            setStatusMessage({ kind: 'success', text: `${res.repoFullName} 검증을 실행했어요.` });
          } else {
            setPreviewScreen('chatroom');
            loadProject(res.project, res.repoFullName);
          }
        } else if (kthemeUrl) {
          const bytes = await fetchRemoteBytes(kthemeUrl);
          const fileName = kthemeUrl.split('/').pop() || 'remote.ktheme';
          if (openTarget === 'validator') {
            openValidatorWithBytes(fileName, bytes);
            setStatusMessage({ kind: 'success', text: `${fileName} 검증을 실행했어요.` });
          } else {
            const loaded = await importKthemeFromBytes(bytes);
            setPreviewScreen('chatroom');
            loadProject(loaded, fileName);
          }
        }
      } catch (err) {
        setStatusMessage({
          kind: 'error',
          text: err instanceof Error ? err.message : '원격 테마를 불러오지 못했어요.',
        });
      }
    })();
  }, [loadProject, openValidatorWithBytes, setMode, setPreviewScreen, setStatusMessage]);

  const handleImportFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      if (file.name.toLowerCase().endsWith('.json')) {
        const text = await file.text();
        const parsed = JSON.parse(text) as ThemeProject;
        if (!parsed?.meta || !parsed?.colors) {
          throw new Error('올바른 스튜디오 JSON 파일이 아닙니다.');
        }
        loadProject(parsed, file.name);
      } else {
        const buf = await file.arrayBuffer();
        const imported = await importKthemeFromBytes(new Uint8Array(buf));
        loadProject(imported, file.name);
      }
    } catch (err) {
      setStatusMessage({
        kind: 'error',
        text: err instanceof Error ? err.message : '파일을 불러오지 못했어요.',
      });
    }
  };

  const mobilePageTitle =
    mode === 'gallery'
      ? '테마 갤러리'
      : mode === 'studio'
        ? project.meta.name
        : mode === 'guide'
          ? '가이드 검색'
          : '파일 검증기';

  return (
    <div className="flex h-full flex-col bg-canvas text-text-primary">
      <header className="app-bar safe-top shrink-0 border-b border-border">
        <div className="flex min-h-[56px] items-center justify-between gap-2 px-3 py-1.5 md:px-5 md:py-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="brand-mark flex h-9 w-9 shrink-0 items-center justify-center rounded-xl">
              <MessagesSquare aria-hidden="true" className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="truncate text-base font-bold tracking-tight md:hidden">{mobilePageTitle}</div>
              <div className="hidden truncate text-base font-bold tracking-tight md:block">
                <span className="hidden xl:inline">KakaoTalk </span>Theme Studio
              </div>
              {mode === 'studio' && (
                <div className="hidden max-w-60 truncate text-xs text-text-secondary md:block" title={project.meta.name}>
                  {project.meta.name} · v{project.meta.version}
                </div>
              )}
            </div>

            {/* Desktop Mode Switch (Mobile uses bottom tab bar) */}
            <nav
              aria-label="작업 모드 전환"
              className="ml-2 hidden rounded-lg border border-border bg-canvas p-0.5 md:flex"
            >
              <button
                type="button"
                aria-current={mode === 'gallery' ? 'page' : undefined}
                onClick={() => setMode('gallery')}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  mode === 'gallery'
                    ? 'bg-surface text-text-primary shadow-xs'
                    : 'text-text-secondary hover:text-text-primary'
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                <span>갤러리</span>
              </button>
              <button
                type="button"
                aria-current={mode === 'studio' ? 'page' : undefined}
                onClick={() => setMode('studio')}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  mode === 'studio'
                    ? 'bg-surface text-text-primary shadow-xs'
                    : 'text-text-secondary hover:text-text-primary'
                }`}
              >
                <Palette className="h-3.5 w-3.5" />
                <span>스튜디오</span>
              </button>
              <button
                type="button"
                aria-current={mode === 'validator' ? 'page' : undefined}
                onClick={() => setMode('validator')}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  mode === 'validator'
                    ? 'bg-surface text-text-primary shadow-xs'
                    : 'text-text-secondary hover:text-text-primary'
                }`}
              >
                <FileSearch className="h-3.5 w-3.5" />
                <span>파일 검증기</span>
              </button>
              <button
                type="button"
                aria-current={mode === 'guide' ? 'page' : undefined}
                onClick={() => setMode('guide')}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  mode === 'guide'
                    ? 'bg-surface text-text-primary shadow-xs'
                    : 'text-text-secondary hover:text-text-primary'
                }`}
              >
                <BookOpen className="h-3.5 w-3.5" />
                <span>가이드</span>
              </button>
            </nav>
          </div>

          {/* Right Controls — Desktop full set, Mobile minimal 44pt actions */}
          <div className="flex shrink-0 items-center gap-1.5 md:gap-2">
            {mode === 'studio' && (
              <>
                {/* Desktop Preset selector */}
                <select
                  aria-label="프리셋 선택"
                  defaultValue=""
                  onChange={(e) => {
                    if (e.target.value) {
                      applyPreset(e.target.value);
                      e.target.value = '';
                    }
                  }}
                  className="hidden rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-semibold text-text-primary outline-none hover:bg-canvas focus:border-accent xl:block"
                >
                  <option value="" disabled>
                    프리셋 적용…
                  </option>
                  {THEME_PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label} — {p.tagline}
                    </option>
                  ))}
                </select>

                {/* Desktop Undo/Redo */}
                <div className="hidden items-center rounded-lg border border-border bg-surface lg:flex">
                  <button
                    type="button"
                    aria-label="실행 취소"
                    title="실행 취소"
                    disabled={past.length === 0}
                    onClick={undo}
                    className="rounded-l-lg inline-grid place-items-center text-text-primary hover:bg-canvas disabled:opacity-35"
                  >
                    <Undo2 className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="다시 실행"
                    title="다시 실행"
                    disabled={future.length === 0}
                    onClick={redo}
                    className="rounded-r-lg border-l border-border inline-grid place-items-center text-text-primary hover:bg-canvas disabled:opacity-35"
                  >
                    <Redo2 className="h-4 w-4" />
                  </button>
                </div>
              </>
            )}
            {/* Mobile Undo quick button when in Studio */}
            {mode === 'studio' && past.length > 0 && (
              <button
                type="button"
                aria-label="실행 취소"
                onClick={undo}
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-surface text-text-primary active:bg-canvas lg:hidden"
              >
                <Undo2 className="h-4 w-4" />
              </button>
            )}

            <label
              aria-label="파일 가져오기"
              className="inline-flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-xs font-semibold text-text-primary hover:bg-canvas active:bg-canvas md:rounded-lg md:px-2.5 md:py-1.5"
            >
              <Upload className="h-4 w-4 md:h-3.5 md:w-3.5" />
              <span className={mode === 'studio' ? 'hidden lg:inline' : undefined}>파일 가져오기</span>
              <input
                type="file"
                accept=".ktheme,.zip,.json"
                aria-label="테마 파일 가져오기"
                className="sr-only"
                onChange={(e) => {
                  void handleImportFile(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </label>

            {mode === 'studio' && (
              <button
                type="button"
                onClick={() => setExportOpen(true)}
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-accent px-3.5 text-xs font-bold text-accent-foreground shadow-xs hover:opacity-90 active:opacity-80 md:rounded-lg md:px-3.5 md:py-1.5"
              >
                {canNativeShare ? (
                  <Share className="h-4 w-4 md:h-3.5 md:w-3.5" />
                ) : (
                  <Download className="h-4 w-4 md:h-3.5 md:w-3.5" />
                )}
                <span>{canNativeShare ? '공유 · 저장' : '내보내기'}</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Status feedback banner */}
      {statusMessage && (
        <div
          role="status"
          aria-live="polite"
          className={`flex shrink-0 items-center justify-between gap-2 border-b px-4 py-0.5 text-xs font-medium ${
            statusMessage.kind === 'error'
              ? 'border-rose-200 bg-rose-50 text-rose-900'
              : statusMessage.kind === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : 'border-amber-200 bg-amber-50 text-amber-950'
          }`}
        >
          <span className="min-w-0 break-words">{statusMessage.text}</span>
          <button
            type="button"
            aria-label="알림 닫기"
            onClick={() => setStatusMessage(null)}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg hover:bg-black/5"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Main Content */}
      {mode === 'studio' ? (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          {/* Mobile/Tablet Studio Segmented Switcher — Preview FIRST */}
          <div className="studio-switch shrink-0 border-b border-border bg-surface px-3 py-2 xl:hidden">
            <div
              role="group"
              aria-label="스튜디오 패널 전환"
              className="grid grid-cols-3 gap-1 rounded-xl bg-canvas p-1"
            >
              <button
                type="button"
                aria-pressed={mobileStudioPane === 'preview'}
                onClick={() => setMobileStudioPane('preview')}
                className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg text-xs font-bold transition-colors ${
                  mobileStudioPane === 'preview'
                    ? 'bg-surface text-text-primary shadow-xs'
                    : 'text-text-secondary'
                }`}
              >
                <Smartphone className="h-3.5 w-3.5" />
                <span>미리보기</span>
              </button>
              <button
                type="button"
                aria-pressed={mobileStudioPane === 'edit'}
                onClick={() => setMobileStudioPane('edit')}
                className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg text-xs font-bold transition-colors ${
                  mobileStudioPane === 'edit'
                    ? 'bg-surface text-text-primary shadow-xs'
                    : 'text-text-secondary'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span>편집</span>
              </button>
              <button
                type="button"
                aria-pressed={mobileStudioPane === 'validate'}
                onClick={() => setMobileStudioPane('validate')}
                className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg text-xs font-bold transition-colors ${
                  mobileStudioPane === 'validate'
                    ? 'bg-surface text-text-primary shadow-xs'
                    : 'text-text-secondary'
                }`}
              >
                <CheckCircle2
                  className={`h-3.5 w-3.5 ${
                    issueBadgeCount > 0 ? 'text-amber-600' : 'text-success'
                  }`}
                />
                <span>검증 {issueBadgeCount > 0 ? `(${issueBadgeCount})` : '· 0'}</span>
              </button>
            </div>
          </div>

          {/* Responsive 3-column desktop / Single-pane segmented mobile */}
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden xl:flex-row">
            <div
              className={`${
                mobileStudioPane === 'edit' ? 'flex min-h-0 flex-1 flex-col' : 'hidden'
              } xl:flex xl:min-h-0 xl:flex-none xl:flex-col`}
            >
              <InspectorPanel />
            </div>
            <div
              className={`${
                mobileStudioPane === 'preview' ? 'flex min-h-0 flex-1 flex-col' : 'hidden'
              } xl:flex xl:min-h-0 xl:flex-1 xl:flex-col`}
            >
              <LivePreview />
            </div>
            <div
              className={`${
                mobileStudioPane === 'validate' ? 'flex min-h-0 flex-1 flex-col' : 'hidden'
              } xl:flex xl:min-h-0 xl:flex-none xl:flex-col`}
            >
              <LiveValidatorPanel />
            </div>
          </div>
        </div>
      ) : mode === 'gallery' ? (
        <GalleryView />
      ) : mode === 'guide' ? (
        <GuideReferenceView />
      ) : (
        <FileValidatorView />
      )}

      {/* Mobile Persistent Bottom Tab Bar (Apple HIG 44pt+ thumb targets + safe-area) */}
      <nav
        aria-label="모바일 하단 탐색"
        className="safe-bottom shrink-0 border-t border-border bg-surface/95 backdrop-blur-md md:hidden"
      >
        <div className="grid grid-cols-4 gap-1 px-2 py-1.5">
          <button
            type="button"
            aria-current={mode === 'gallery' ? 'page' : undefined}
            onClick={() => setMode('gallery')}
            className={`flex min-h-[46px] flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-bold transition-colors ${
              mode === 'gallery'
                ? 'bg-accent text-accent-foreground'
                : 'text-text-secondary active:bg-canvas'
            }`}
          >
            <LayoutGrid className="h-5 w-5" />
            <span>갤러리</span>
          </button>
          <button
            type="button"
            aria-current={mode === 'studio' ? 'page' : undefined}
            onClick={() => setMode('studio')}
            className={`flex min-h-[46px] flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-bold transition-colors ${
              mode === 'studio'
                ? 'bg-accent text-accent-foreground'
                : 'text-text-secondary active:bg-canvas'
            }`}
          >
            <Palette className="h-5 w-5" />
            <span>스튜디오</span>
          </button>
          <button
            type="button"
            aria-current={mode === 'validator' ? 'page' : undefined}
            onClick={() => setMode('validator')}
            className={`flex min-h-[46px] flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-bold transition-colors ${
              mode === 'validator'
                ? 'bg-accent text-accent-foreground'
                : 'text-text-secondary active:bg-canvas'
            }`}
          >
            <FileSearch className="h-5 w-5" />
            <span>파일 검증기</span>
          </button>
          <button
            type="button"
            aria-current={mode === 'guide' ? 'page' : undefined}
            onClick={() => setMode('guide')}
            className={`flex min-h-[46px] flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-bold transition-colors ${
              mode === 'guide'
                ? 'bg-accent text-accent-foreground'
                : 'text-text-secondary active:bg-canvas'
            }`}
          >
            <BookOpen className="h-5 w-5" />
            <span>가이드</span>
          </button>
        </div>
      </nav>

      {exportOpen && <ExportModal onClose={() => setExportOpen(false)} />}
    </div>
  );
}
export default App;
