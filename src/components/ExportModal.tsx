import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Download,
  FileJson,
  Loader2,
  Smartphone,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  buildAndroidProjectBlob,
  buildKthemeBlob,
  triggerBlobDownload,
} from '../core/packagers';
import { validateThemeProject } from '../core/validator';
import { useStudioStore } from '../store/useStudioStore';

export function ExportModal({ onClose }: { onClose: () => void }) {
  const { project, setStatusMessage } = useStudioStore();
  const [busy, setBusy] = useState<'ios' | 'android' | null>(null);
  const [includeWorkflow, setIncludeWorkflow] = useState(true);

  const report = useMemo(() => validateThemeProject(project), [project]);
  const safeSlug = project.meta.themeId.split('.').pop() || 'kakaotalk-theme';

  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      previousFocus?.focus?.();
    };
  }, [onClose]);

  const handleDownloadIos = async () => {
    setBusy('ios');
    try {
      const blob = await buildKthemeBlob(project);
      const fileName = `${safeSlug}.ktheme`;
      triggerBlobDownload(blob, fileName);
      setStatusMessage({
        kind: 'success',
        text: `${fileName} (${(blob.size / 1024).toFixed(1)} KB)을 다운로드했어요.`,
      });
    } catch {
      setStatusMessage({ kind: 'error', text: '.ktheme 패키지 생성에 실패했어요.' });
    } finally {
      setBusy(null);
    }
  };

  const handleDownloadAndroid = async () => {
    setBusy('android');
    try {
      const blob = await buildAndroidProjectBlob(project, {
        includeGithubWorkflow: includeWorkflow,
      });
      const fileName = `${safeSlug}-android-project.zip`;
      triggerBlobDownload(blob, fileName);
      setStatusMessage({
        kind: 'success',
        text: `${fileName} (${(blob.size / 1024).toFixed(1)} KB)을 다운로드했어요.`,
      });
    } catch {
      setStatusMessage({ kind: 'error', text: 'Android 프로젝트 ZIP 생성에 실패했어요.' });
    } finally {
      setBusy(null);
    }
  };

  const handleDownloadJson = () => {
    const blob = new Blob([JSON.stringify(project, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const fileName = `${safeSlug}-studio.json`;
    triggerBlobDownload(blob, fileName);
    setStatusMessage({ kind: 'success', text: `${fileName} 백업 파일을 저장했어요.` });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <h2 id="export-modal-title" className="text-base font-bold text-slate-900">
              테마 패키지 내보내기
            </h2>
            <p className="mt-0.5 font-mono text-xs text-slate-500">
              {project.meta.name} · {project.meta.themeId} (v{project.meta.version})
            </p>
          </div>
          <button
            type="button"
            aria-label="닫기"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          {/* Pre-flight check banner */}
          <div
            className={`flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs ${
              report.summary.errors > 0
                ? 'border-rose-200 bg-rose-50 text-rose-900'
                : report.summary.warnings > 0
                  ? 'border-amber-200 bg-amber-50 text-amber-950'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-900'
            }`}
          >
            {report.summary.errors > 0 ? (
              <AlertCircle className="h-4 w-4 shrink-0" />
            ) : report.summary.warnings > 0 ? (
              <AlertTriangle className="h-4 w-4 shrink-0" />
            ) : (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            )}
            <span>
              사전 검사: 오류 <strong>{report.summary.errors}건</strong> · 경고{' '}
              <strong>{report.summary.warnings}건</strong> · 통과{' '}
              <strong>{report.summary.passedChecks}건</strong>
            </span>
          </div>

          {/* iOS Card */}
          <div className="rounded-xl border border-slate-200 p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                  <Smartphone className="h-4 w-4" />
                  <span>iOS 카카오톡 테마 (.ktheme)</span>
                </div>
                <p className="mt-1 text-xs text-slate-600">
                  KakaoTalkTheme.css + Images/(@2x/@3x PNG, 162×162 아이콘)를 루트 구조로 바로
                  패키징합니다.
                </p>
                <p className="mt-1 text-[11px] text-slate-500">
                  적용: iPhone Safari 다운로드 → 공유 → 카카오톡 &lsquo;나와의 채팅&rsquo; 전송 후
                  탭하여 적용
                </p>
              </div>
              <button
                type="button"
                disabled={busy !== null}
                onClick={handleDownloadIos}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {busy === 'ios' ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Download className="h-4 w-4" />
                )}
                <span>.ktheme 받기</span>
              </button>
            </div>
          </div>

          {/* Android Card */}
          <div className="rounded-xl border border-slate-200 p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                  <Smartphone className="h-4 w-4" />
                  <span>Android Gradle 테마 프로젝트 (.zip)</span>
                </div>
                <p className="mt-1 text-xs text-slate-600">
                  AndroidManifest.xml, colors.xml, strings.xml, xhdpi/xxhdpi 리소스 및 1px 패치
                  라인이 반영된 .9.png 말풍선 포함
                </p>
                <label className="mt-2.5 inline-flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={includeWorkflow}
                    onChange={(e) => setIncludeWorkflow(e.target.checked)}
                    className="h-3.5 w-3.5 rounded accent-slate-900"
                  />
                  <span>
                    <code className="font-mono text-[11px]">.github/workflows/build-apk.yml</code>{' '}
                    자동 APK 빌드 워크플로우 포함
                  </span>
                </label>
              </div>
              <button
                type="button"
                disabled={busy !== null}
                onClick={handleDownloadAndroid}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-amber-400 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-amber-300 disabled:opacity-50"
              >
                {busy === 'android' ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Download className="h-4 w-4" />
                )}
                <span>프로젝트 ZIP</span>
              </button>
            </div>
          </div>

          {/* JSON Backup */}
          <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
            <div className="flex items-center gap-2 text-xs text-slate-700">
              <FileJson className="h-4 w-4 text-slate-500" />
              <span>스튜디오 작업 상태 JSON 백업</span>
            </div>
            <button
              type="button"
              onClick={handleDownloadJson}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100"
            >
              JSON 저장
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
