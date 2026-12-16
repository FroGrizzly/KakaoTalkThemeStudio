import {
  BookOpen,
  CheckCircle2,
  Download,
  FileCheck,
  LayoutGrid,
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
import { BackgroundMusic } from './components/BackgroundMusic';
import { GalleryView } from './components/GalleryView';
import { GuideReferenceView } from './components/GuideReferenceView';
import { InspectorPanel } from './components/InspectorPanel';
import { LivePreview } from './components/LivePreview';
import { LiveValidatorPanel } from './components/LiveValidatorPanel';
import { RhythmText } from './components/RhythmText';
import { supportsNativeFileShare } from './core/iosShare';
import { prepareGlassBackdrop } from './core/glassBackdrop';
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
import { runViewTransition } from './core/viewTransition';
import { useStudioStore, type AppMode } from './store/useStudioStore';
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
  const [tabletSidePane, setTabletSidePane] = useState<'edit' | 'validate'>('edit');
  const deepLinkHandledRef = useRef(false);
  const canNativeShare = useMemo(() => supportsNativeFileShare(), []);

  const switchMode = (nextMode: AppMode) => {
    if (nextMode === mode) return;
    const direction =
      mode === 'gallery' && nextMode === 'studio'
        ? 'to-studio'
        : mode === 'studio' && nextMode === 'gallery'
          ? 'to-gallery'
          : 'mode';
    runViewTransition(() => setMode(nextMode), direction);
  };

  const selectMobilePane = (pane: MobileStudioPane) => {
    setMobileStudioPane(pane);
    if (pane === 'edit' || pane === 'validate') {
      setTabletSidePane(pane);
    }
  };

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
        await prepareGlassBackdrop(parsed.assets?.chatBgImage);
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

  const navigation = ([
    ['gallery', '갤러리', LayoutGrid],
    ['studio', '스튜디오', Palette],
    ['validator', '검증기', FileCheck],
    ['guide', '가이드', BookOpen],
  ] as const).map(([id, label, Icon]) => (
    <button key={id} type="button" aria-current={mode === id ? 'page' : undefined} onClick={() => switchMode(id)}>
      <Icon aria-hidden="true" />
      <RhythmText text={label} />
    </button>
  ));

  return (
    <div className="app-shell relative isolate flex h-full flex-col bg-canvas text-text-primary" data-mode={mode}>
      <div className="rhythm-ambient" aria-hidden="true">
        <span className="rhythm-orb rhythm-orb-a" />
        <span className="rhythm-orb rhythm-orb-b" />
        <canvas className="rhythm-backdrop-canvas" />
      </div>
      <header className="app-bar safe-top shrink-0" data-mode={mode}>
        <div className="app-bar-inner flex items-center justify-between gap-2">
          <button type="button" className="brand" aria-label="FroGrizzly Studio 갤러리" onClick={() => switchMode('gallery')}>
            <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" />
            <span className="min-w-0">
              <span className="brand-name">
                <RhythmText text="FroGrizzly" tier="title" />{' '}
                <span className="brand-accent"><RhythmText text="Studio" tier="title" /></span>
              </span>
              <span className="brand-caption">
                <RhythmText text="우주개구리와 그리즐리베어의 테마 공방" />
              </span>
            </span>
          </button>
          <nav aria-label="작업 모드 전환" className="hidden md:flex">{navigation}</nav>

          {/* Right Controls — Mode-invariant global controls so tab switching never shifts header geometry */}
          <div className="header-actions flex items-center gap-1.5 md:gap-2">
            <BackgroundMusic />
            <label
              aria-label="파일 가져오기"
              className="inline-flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-xs font-semibold text-text-primary hover:bg-canvas active:bg-canvas md:rounded-lg md:px-2.5 md:py-1.5"
            >
              <Upload className="h-4 w-4 md:h-3.5 md:w-3.5" />
              <span className="hidden md:inline">
                <RhythmText text="파일 가져오기" />
              </span>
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
          </div>
        </div>
        <span className="rhythm-ribbon" aria-hidden="true">
          <span className="rhythm-ribbon-fill" />
          <span className="rhythm-ribbon-sheen" />
        </span>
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
          <span className="min-w-0 break-words"><RhythmText text={statusMessage.text} /></span>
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
        <div className="studio-workspace flex min-h-0 flex-1 flex-col overflow-hidden">
          {/* Studio document bar — keeps Studio controls inside Studio so top navigation never shifts */}
          <div className="studio-toolbar shrink-0 border-b border-border bg-surface px-3 py-1.5 md:px-4">
            <div className="mx-auto flex w-full max-w-[1480px] items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <span className="truncate text-xs font-bold text-text-primary md:text-sm">
                  {project.meta.name}
                </span>
                <span className="shrink-0 rounded-md border border-border bg-canvas px-1.5 py-0.5 text-[11px] font-semibold text-text-secondary">
                  v{project.meta.version}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-1.5 md:gap-2">
                <select
                  aria-label="프리셋 선택"
                  defaultValue=""
                  onChange={(e) => {
                    if (e.target.value) {
                      applyPreset(e.target.value);
                      e.target.value = '';
                    }
                  }}
                  className="hidden h-9 max-w-[240px] rounded-lg border border-border bg-surface px-2.5 text-xs font-semibold text-text-primary outline-none hover:bg-canvas focus:border-accent md:block"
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
                <div className="flex items-center rounded-lg border border-border bg-surface">
                  <button
                    type="button"
                    aria-label="실행 취소"
                    title="실행 취소"
                    disabled={past.length === 0}
                    onClick={undo}
                    className="inline-grid h-9 w-9 place-items-center rounded-l-lg text-text-primary hover:bg-canvas disabled:opacity-35"
                  >
                    <Undo2 className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="다시 실행"
                    title="다시 실행"
                    disabled={future.length === 0}
                    onClick={redo}
                    className="inline-grid h-9 w-9 place-items-center rounded-r-lg border-l border-border text-text-primary hover:bg-canvas disabled:opacity-35"
                  >
                    <Redo2 className="h-4 w-4" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setExportOpen(true)}
                  aria-label={canNativeShare ? '공유 · 저장' : '내보내기'}
                  className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-accent px-3 text-xs font-bold text-accent-foreground shadow-xs hover:opacity-90 active:opacity-80"
                >
                  {canNativeShare ? (
                    <Share className="h-3.5 w-3.5" />
                  ) : (
                    <Download className="h-3.5 w-3.5" />
                  )}
                  <span>{canNativeShare ? '공유 · 저장' : '내보내기'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Phone (<820px) Studio Segmented Switcher — Preview FIRST */}
          <div className="studio-switch shrink-0 border-b border-border bg-surface px-3 py-2 min-[820px]:hidden">
            <div
              role="group"
              aria-label="스튜디오 패널 전환"
              className="grid grid-cols-3 gap-1 rounded-xl bg-canvas p-1"
            >
              <button
                type="button"
                aria-pressed={mobileStudioPane === 'preview'}
                onClick={() => selectMobilePane('preview')}
                className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg text-xs font-bold transition-colors ${
                  mobileStudioPane === 'preview'
                    ? 'bg-surface text-text-primary shadow-xs'
                    : 'text-text-secondary'
                }`}
              >
                <Smartphone className="h-3.5 w-3.5" />
                <span><RhythmText text="미리보기" /></span>
              </button>
              <button
                type="button"
                aria-pressed={mobileStudioPane === 'edit'}
                onClick={() => selectMobilePane('edit')}
                className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg text-xs font-bold transition-colors ${
                  mobileStudioPane === 'edit'
                    ? 'bg-surface text-text-primary shadow-xs'
                    : 'text-text-secondary'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span><RhythmText text="편집" /></span>
              </button>
              <button
                type="button"
                aria-pressed={mobileStudioPane === 'validate'}
                onClick={() => selectMobilePane('validate')}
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
                <span><RhythmText text={`검증 ${issueBadgeCount > 0 ? `(${issueBadgeCount})` : '· 0'}`} /></span>
              </button>
            </div>
          </div>

          {/* 3-tier responsive Studio (single mounted instance per panel via xl:contents):
              Phone 1-pane (<820px) / Tablet 2-pane split (820-1279px) / Desktop 3-pane (>=1280px) */}
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden min-[820px]:flex-row">
            {/* LivePreview: primary pane on Phone when selected, ALWAYS visible on Tablet (left) & Desktop (center) */}
            <div
              className={`studio-pane ${
                mobileStudioPane === 'preview' ? 'flex min-h-0 flex-1 flex-col' : 'hidden'
              } min-[820px]:order-1 min-[820px]:flex min-[820px]:min-h-0 min-[820px]:min-w-0 min-[820px]:flex-1 min-[820px]:flex-col xl:order-2`}
            >
              <LivePreview />
            </div>

            {/* Utility panels: Phone shows active pane full-width; Tablet docks [편집 | 검증] on right; Desktop unwraps via xl:contents into left + right columns */}
            <div
              className={`${
                mobileStudioPane === 'preview' ? 'hidden' : 'flex min-h-0 flex-1 flex-col'
              } min-[820px]:order-2 min-[820px]:flex min-[820px]:min-h-0 min-[820px]:w-[336px] min-[820px]:flex-none min-[820px]:flex-col min-[820px]:border-l min-[820px]:border-border min-[820px]:bg-surface lg:w-[368px] xl:contents`}
            >
              <div className="studio-switch hidden shrink-0 border-b border-border bg-surface px-3 py-2 min-[820px]:block xl:hidden">
                <div
                  role="group"
                  aria-label="태블릿 보조 패널 전환"
                  className="grid grid-cols-2 gap-1 rounded-xl bg-canvas p-1"
                >
                  <button
                    type="button"
                    aria-pressed={tabletSidePane === 'edit'}
                    onClick={() => setTabletSidePane('edit')}
                    className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg text-xs font-bold transition-colors ${
                      tabletSidePane === 'edit'
                        ? 'bg-surface text-text-primary shadow-xs'
                        : 'text-text-secondary'
                    }`}
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                    <span><RhythmText text="편집" /></span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={tabletSidePane === 'validate'}
                    onClick={() => setTabletSidePane('validate')}
                    className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg text-xs font-bold transition-colors ${
                      tabletSidePane === 'validate'
                        ? 'bg-surface text-text-primary shadow-xs'
                        : 'text-text-secondary'
                    }`}
                  >
                    <CheckCircle2
                      className={`h-3.5 w-3.5 ${
                        issueBadgeCount > 0 ? 'text-amber-600' : 'text-success'
                      }`}
                    />
                    <span><RhythmText text={`검증 ${issueBadgeCount > 0 ? `(${issueBadgeCount})` : '· 0'}`} /></span>
                  </button>
                </div>
              </div>

              <div
                className={`studio-pane ${
                  mobileStudioPane === 'edit' ? 'flex min-h-0 flex-1 flex-col' : 'hidden'
                } ${
                  tabletSidePane === 'edit'
                    ? 'min-[820px]:flex min-[820px]:min-h-0 min-[820px]:flex-1 min-[820px]:flex-col'
                    : 'min-[820px]:hidden'
                } xl:order-1 xl:flex xl:min-h-0 xl:flex-none xl:flex-col`}
              >
                <InspectorPanel />
              </div>

              <div
                className={`studio-pane ${
                  mobileStudioPane === 'validate' ? 'flex min-h-0 flex-1 flex-col' : 'hidden'
                } ${
                  tabletSidePane === 'validate'
                    ? 'min-[820px]:flex min-[820px]:min-h-0 min-[820px]:flex-1 min-[820px]:flex-col'
                    : 'min-[820px]:hidden'
                } xl:order-3 xl:flex xl:min-h-0 xl:flex-none xl:flex-col`}
              >
                <LiveValidatorPanel />
              </div>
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

      <nav aria-label="모바일 하단 탐색" className="mobile-nav safe-bottom shrink-0 md:hidden">
        {navigation}
      </nav>

      {exportOpen && <ExportModal onClose={() => setExportOpen(false)} />}
    </div>
  );
}
export default App;
