import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Download,
  FileJson,
  Loader2,
  Share,
  Smartphone,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { shareOrDownloadKtheme, supportsNativeFileShare } from '../core/iosShare';
import {
  buildAndroidProjectBlob,
  buildKthemeBlob,
  triggerBlobDownload,
} from '../core/packagers';
import { validateThemeProject } from '../core/validator';
import { useStudioStore } from '../store/useStudioStore';
import { useKnownGalleryThemes } from '../hooks/useKnownGalleryThemes';
import { DistributionPolicyNotice } from './DistributionPolicyNotice';

export function ExportModal({ onClose }: { onClose: () => void }) {
  const { project, setStatusMessage } = useStudioStore();
  const [busy, setBusy] = useState<'ios' | 'android' | null>(null);
  const [includeWorkflow, setIncludeWorkflow] = useState(true);
  const [includeLegacyTabs, setIncludeLegacyTabs] = useState(true);

  const knownThemes = useKnownGalleryThemes();
  const report = useMemo(
    () => validateThemeProject(project, { knownThemes }),
    [project, knownThemes],
  );
  const safeSlug = project.meta.themeId.split('.').pop() || 'kakaotalk-theme';
  const canNativeShare = useMemo(() => supportsNativeFileShare(), []);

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
      const outcome = await shareOrDownloadKtheme(blob, fileName, project.meta.name);
      if (outcome === 'shared') {
        setStatusMessage({
          kind: 'success',
          text: `${fileName} 공유 시트를 열었어요. 카카오톡 ‘나와의 채팅’으로 전송해 적용하세요.`,
        });
      } else if (outcome === 'downloaded') {
        setStatusMessage({
          kind: 'success',
          text: `${fileName} (${(blob.size / 1024).toFixed(1)} KB)을 다운로드했어요.`,
        });
      }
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
        includeLegacyTabAliases: includeLegacyTabs,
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
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="safe-bottom max-h-[90dvh] w-full max-w-xl overflow-y-auto rounded-t-3xl border border-border bg-white shadow-2xl sm:rounded-2xl">
        {/* Mobile sheet grabber */}
        <div className="flex justify-center pt-2.5 sm:hidden">
          <div className="h-1.5 w-10 rounded-full bg-border" />
        </div>
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5 sm:py-4">
          <div className="min-w-0 pr-2">
            <h2 id="export-modal-title" className="text-base font-bold text-text-primary">
              테마 패키지 내보내기
            </h2>
            <p className="mt-0.5 truncate font-mono text-xs text-text-secondary">
              {project.meta.name} · {project.meta.themeId} (v{project.meta.version})
            </p>
          </div>
          <button
            type="button"
            aria-label="닫기"
            onClick={onClose}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-text-secondary hover:bg-canvas hover:text-text-primary"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 p-4 sm:p-5">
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
          <div className="rounded-2xl border border-border p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <div className="flex items-center gap-1.5 text-sm font-bold text-text-primary">
                  <Smartphone className="h-4 w-4" />
                  <span>iOS 카카오톡 테마 (.ktheme)</span>
                </div>
                <p className="mt-1 text-xs text-text-secondary">
                  KakaoTalkTheme.css + Images/(@2x/@3x PNG, 162×162 아이콘)를 루트 구조로 바로
                  패키징합니다.
                </p>
                <p className="mt-1 text-[11px] text-text-secondary">
                  {canNativeShare
                    ? '적용: 아래 버튼 탭 → iOS 공유 시트에서 카카오톡 ‘나와의 채팅’ 선택'
                    : '적용: iPhone Safari 다운로드 → 공유 → 카카오톡 ‘나와의 채팅’ 전송 후 탭하여 적용'}
                </p>
              </div>
              <button
                type="button"
                disabled={busy !== null}
                onClick={handleDownloadIos}
                className="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-xs font-bold text-accent-foreground hover:bg-black disabled:opacity-50 sm:min-h-0 sm:w-auto sm:rounded-lg"
              >
                {busy === 'ios' ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : canNativeShare ? (
                  <Share className="h-4 w-4" />
                ) : (
                  <Download className="h-4 w-4" />
                )}
                <span>{canNativeShare ? '카톡으로 바로 공유' : '.ktheme 받기'}</span>
              </button>
            </div>
          </div>

          {/* Android Card */}
          <div className="rounded-2xl border border-border p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <div className="flex items-center gap-1.5 text-sm font-bold text-text-primary">
                  <Smartphone className="h-4 w-4" />
                  <span>Android Gradle 테마 프로젝트 (.zip)</span>
                </div>
                <p className="mt-1 text-xs text-text-secondary">
                  AndroidManifest.xml, colors.xml, strings.xml, xhdpi/xxhdpi 리소스 및 1px 패치
                  라인이 반영된 .9.png 말풍선 포함
                </p>
                <label className="mt-2.5 inline-flex cursor-pointer items-center gap-2 text-xs text-text-primary">
                  <input
                    type="checkbox"
                    checked={includeWorkflow}
                    onChange={(e) => setIncludeWorkflow(e.target.checked)}
                    className="h-4 w-4 rounded accent-accent"
                  />
                  <span>
                    <code className="font-mono text-[11px]">.github/workflows/build-apk.yml</code>{' '}
                    자동 APK 빌드 워크플로우 포함
                  </span>
                </label>
                <label className="mt-1.5 flex cursor-pointer items-start gap-2 text-xs text-text-primary">
                  <input
                    type="checkbox"
                    checked={includeLegacyTabs}
                    onChange={(e) => setIncludeLegacyTabs(e.target.checked)}
                    className="mt-0.5 h-4 w-4 shrink-0 rounded accent-accent"
                  />
                  <span>
                    구버전(카카오톡 25.7 이하) 3번째 탭 아이콘 이름도 함께 넣기{' '}
                    <code className="font-mono text-[11px]">theme_maintab_ico_openchat_*</code>
                  </span>
                </label>
              </div>
              <button
                type="button"
                disabled={busy !== null}
                onClick={handleDownloadAndroid}
                className="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-1.5 rounded-xl bg-amber-300 px-4 py-2 text-xs font-bold text-text-primary hover:bg-amber-300 disabled:opacity-50 sm:min-h-0 sm:w-auto sm:rounded-lg"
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

          <DistributionPolicyNotice />

          {/* JSON Backup */}
          <div className="flex items-center justify-between gap-2 rounded-2xl border border-border bg-canvas px-4 py-3">
            <div className="flex items-center gap-2 text-xs text-text-primary">
              <FileJson className="h-4 w-4 text-text-secondary" />
              <span>스튜디오 작업 상태 JSON 백업</span>
            </div>
            <button
              type="button"
              onClick={handleDownloadJson}
              className="min-h-[38px] rounded-xl border border-border bg-white px-3 py-1.5 text-xs font-semibold text-text-primary hover:bg-canvas sm:min-h-0 sm:rounded-lg"
            >
              JSON 저장
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
