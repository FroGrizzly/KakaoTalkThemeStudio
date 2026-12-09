import {
  Download,
  FileSearch,
  LayoutGrid,
  Palette,
  Redo2,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { ExportModal } from './components/ExportModal';
import { FileValidatorView } from './components/FileValidatorView';
import { GalleryView } from './components/GalleryView';
import { InspectorPanel } from './components/InspectorPanel';
import { LivePreview } from './components/LivePreview';
import { LiveValidatorPanel } from './components/LiveValidatorPanel';
import { importKthemeFromBytes } from './core/packagers';
import { THEME_PRESETS } from './core/presets';
import {
  fetchGalleryIndex,
  fetchRemoteBytes,
  loadProjectFromGalleryEntry,
  loadProjectFromGithubRepo,
} from './core/remoteThemeLoader';
import type { ThemeProject } from './core/types';
import { useStudioStore } from './store/useStudioStore';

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
  const deepLinkHandledRef = useRef(false);

  useEffect(() => {
    void hydrateAssetsFromIdb();
  }, [hydrateAssetsFromIdb]);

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
      if (modeParam === 'gallery' || modeParam === 'validator' || modeParam === 'studio') {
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
            const project = await importKthemeFromBytes(bytes);
            setPreviewScreen('chatroom');
            loadProject(project, fileName);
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

  return (
    <div className="flex h-full flex-col bg-slate-50 text-slate-900">
      {/* Top Navigation Bar */}
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-2.5">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#FEE500] text-xs font-black text-slate-950 shadow-2xs">
              KT
            </div>
            <div>
              <div className="text-sm font-extrabold tracking-tight text-slate-950">
                KakaoTalk Theme Studio
              </div>
              <div className="font-mono text-[10px] text-slate-500">
                {project.meta.name} · v{project.meta.version}
              </div>
            </div>
          </div>

          {/* Mode switch */}
          <nav
            aria-label="작업 모드 전환"
            className="ml-2 flex rounded-lg border border-slate-200 bg-slate-100 p-0.5"
          >
            <button
              type="button"
              aria-current={mode === 'gallery' ? 'page' : undefined}
              onClick={() => setMode('gallery')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                mode === 'gallery'
                  ? 'bg-white text-slate-950 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span>갤러리</span>
            </button>
            <button
              type="button"
              aria-current={mode === 'studio' ? 'page' : undefined}
              onClick={() => setMode('studio')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                mode === 'studio'
                  ? 'bg-white text-slate-950 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Palette className="h-3.5 w-3.5" />
              <span>스튜디오</span>
            </button>
            <button
              type="button"
              aria-current={mode === 'validator' ? 'page' : undefined}
              onClick={() => setMode('validator')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                mode === 'validator'
                  ? 'bg-white text-slate-950 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileSearch className="h-3.5 w-3.5" />
              <span>파일 검증기</span>
            </button>
          </nav>
        </div>

        {/* Right Controls */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Preset selector */}
          <select
            aria-label="프리셋 선택"
            defaultValue=""
            onChange={(e) => {
              if (e.target.value) {
                applyPreset(e.target.value);
                e.target.value = '';
              }
            }}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 outline-none hover:bg-slate-50 focus:border-slate-900"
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

          <div className="flex items-center rounded-lg border border-slate-200 bg-white">
            <button
              type="button"
              aria-label="실행 취소"
              title="실행 취소"
              disabled={past.length === 0}
              onClick={undo}
              className="rounded-l-lg p-1.5 text-slate-700 hover:bg-slate-100 disabled:opacity-35"
            >
              <Undo2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              aria-label="다시 실행"
              title="다시 실행"
              disabled={future.length === 0}
              onClick={redo}
              className="rounded-r-lg border-l border-slate-200 p-1.5 text-slate-700 hover:bg-slate-100 disabled:opacity-35"
            >
              <Redo2 className="h-4 w-4" />
            </button>
          </div>

          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
            <Upload className="h-3.5 w-3.5" />
            <span>가져오기</span>
            <input
              type="file"
              accept=".ktheme,.zip,.json"
              className="sr-only"
              onChange={(e) => {
                void handleImportFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </label>

          <button
            type="button"
            onClick={() => setExportOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-slate-800"
          >
            <Download className="h-3.5 w-3.5" />
            <span>내보내기</span>
          </button>
        </div>
      </header>

      {/* Status feedback banner */}
      {statusMessage && (
        <div
          role="status"
          aria-live="polite"
          className={`flex shrink-0 items-center justify-between border-b px-4 py-1.5 text-xs font-medium ${
            statusMessage.kind === 'error'
              ? 'border-rose-200 bg-rose-50 text-rose-900'
              : statusMessage.kind === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : 'border-amber-200 bg-amber-50 text-amber-950'
          }`}
        >
          <span>{statusMessage.text}</span>
          <button
            type="button"
            aria-label="알림 닫기"
            onClick={() => setStatusMessage(null)}
            className="rounded p-0.5 hover:bg-black/5"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Main Content */}
      {mode === 'studio' ? (
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden">
          <InspectorPanel />
          <LivePreview />
          <LiveValidatorPanel />
        </div>
      ) : mode === 'gallery' ? (
        <GalleryView />
      ) : (
        <FileValidatorView />
      )}

      {exportOpen && <ExportModal onClose={() => setExportOpen(false)} />}
    </div>
  );
}
export default App;
