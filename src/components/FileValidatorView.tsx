import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Download,
  FileArchive,
  FileCode2,
  Info,
  Loader2,
  Upload,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import {
  buildAndroidProjectUint8Array,
  buildKthemeUint8Array,
  importKthemeFromBytes,
  triggerBlobDownload,
} from '../core/packagers';
import type { DetectedArchiveKind, IssueSeverity, ValidationReport } from '../core/types';
import { formatReportMarkdown, validateArchiveBytes } from '../core/validator';
import { useKnownGalleryThemes } from '../hooks/useKnownGalleryThemes';
import { CsDiagnosisPanel, CsFileRequestButton } from './CsDiagnosisSlot';
import { ThemeTroubleshootPanel } from './ThemeTroubleshootPanel';

/**
 * CS diagnosis is company-only: on in the local dev server when src/internal/ exists
 * (vite.config.ts swaps the slot for the real panel); public builds render nothing.
 */
const CS_MODE_ENABLED = import.meta.env.DEV || import.meta.env.VITE_ENABLE_CS_MODE === 'true';
import { useStudioStore } from '../store/useStudioStore';

const KIND_LABELS: Record<DetectedArchiveKind, string> = {
  'studio-project': '스튜디오 프로젝트',
  'ios-ktheme': 'iOS 카카오톡 테마 (.ktheme)',
  'android-project': 'Android 테마 소스 프로젝트 (ZIP)',
  'android-apk': 'Android 컴파일 패키지 (.apk)',
  unknown: '알 수 없는 형식',
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

export function FileValidatorView() {
  const {
    project,
    pendingValidatorFile,
    loadProject,
    clearPendingValidatorFile,
    setStatusMessage,
  } = useStudioStore();
  const knownThemes = useKnownGalleryThemes();
  const [dragging, setDragging] = useState(false);
  const [loading, setLoading] = useState(false);
  const [report, setReport] = useState<ValidationReport | null>(null);
  const [lastBytes, setLastBytes] = useState<Uint8Array | null>(null);
  const [severityFilter, setSeverityFilter] = useState<'all' | IssueSeverity>('all');

  const runValidation = useCallback(
    async (fileName: string, bytes: Uint8Array) => {
      setLoading(true);
      try {
        const res = await validateArchiveBytes(fileName, bytes, { knownThemes });
        setReport(res);
        setLastBytes(bytes);
        setSeverityFilter('all');
      } catch {
        setStatusMessage({ kind: 'error', text: '파일 검사 중 오류가 발생했어요.' });
      } finally {
        setLoading(false);
      }
    },
    [setStatusMessage, knownThemes],
  );

  useEffect(() => {
    if (!pendingValidatorFile) return;
    const { fileName, bytes } = pendingValidatorFile;
    clearPendingValidatorFile();
    void runValidation(fileName, bytes);
  }, [pendingValidatorFile, clearPendingValidatorFile, runValidation]);

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    const buf = await file.arrayBuffer();
    await runValidation(file.name, new Uint8Array(buf));
  };

  const handleSelfTestIos = async () => {
    setLoading(true);
    try {
      const bytes = await buildKthemeUint8Array(project);
      const slug = project.meta.themeId.split('.').pop() || 'theme';
      await runValidation(`${slug}.ktheme`, bytes);
    } finally {
      setLoading(false);
    }
  };

  const handleSelfTestAndroid = async () => {
    setLoading(true);
    try {
      const bytes = await buildAndroidProjectUint8Array(project, { includeGithubWorkflow: true });
      const slug = project.meta.themeId.split('.').pop() || 'theme';
      await runValidation(`${slug}-android.zip`, bytes);
    } finally {
      setLoading(false);
    }
  };

  const handleImportToStudio = async () => {
    if (!lastBytes || !report) return;
    try {
      const imported = await importKthemeFromBytes(lastBytes);
      loadProject(imported, report.sourceName);
    } catch (err) {
      setStatusMessage({
        kind: 'error',
        text: err instanceof Error ? err.message : '스튜디오로 가져오지 못했어요.',
      });
    }
  };

  const handleDownloadMarkdown = () => {
    if (!report) return;
    const md = formatReportMarkdown(report);
    triggerBlobDownload(
      new Blob([md], { type: 'text/markdown;charset=utf-8' }),
      `${report.sourceName}-validation-report.md`,
    );
  };

  const handleDownloadJson = () => {
    if (!report) return;
    const stripped = {
      ...report,
      assets: report.assets?.map(({ previewDataUrl: _omit, ...rest }) => rest),
    };
    triggerBlobDownload(
      new Blob([JSON.stringify(stripped, null, 2)], { type: 'application/json' }),
      `${report.sourceName}-validation-report.json`,
    );
  };

  const visibleIssues = report
    ? severityFilter === 'all'
      ? report.issues
      : report.issues.filter((i) => i.severity === severityFilter)
    : [];

  return (
    <main className="min-h-0 flex-1 overflow-y-auto bg-canvas p-3 sm:p-6">
      <div className="mx-auto max-w-6xl space-y-5 sm:space-y-6">
        {/* Dropzone card */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            void handleFile(e.dataTransfer.files?.[0]);
          }}
          className={`rounded-2xl border-2 border-dashed p-6 transition-colors ${
            dragging
              ? 'border-slate-900 bg-amber-50/70'
              : 'border-slate-300 bg-white hover:border-slate-400'
          }`}
        >
          <div className="flex flex-col items-center text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-slate-900 text-amber-300">
              {loading ? (
                <Loader2 className="h-6 w-6 animate-spin" />
              ) : (
                <FileArchive className="h-6 w-6" />
              )}
            </div>
            <h1 className="text-base font-bold text-slate-900">
              카카오톡 테마 파일 검증기 (.ktheme · Android ZIP · .apk)
            </h1>
            <p className="mt-1 max-w-xl text-xs text-slate-600">
              모든 검사는 브라우저 내부에서만 실행되며 파일은 외부 서버로 전송되지 않습니다.
            </p>

            <div className="mt-4 flex w-full flex-col items-stretch justify-center gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
              <label className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-xs font-bold text-accent-foreground hover:bg-black sm:min-h-0 sm:rounded-lg">
                <Upload className="h-4 w-4" />
                <span>파일 선택하기 (.ktheme / .zip / .apk)</span>
                <input
                  type="file"
                  accept=".ktheme,.zip,.apk"
                  className="sr-only"
                  onChange={(e) => {
                    void handleFile(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
              </label>

              <button
                type="button"
                disabled={loading}
                onClick={handleSelfTestIos}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-border bg-white px-3 py-2 text-xs font-semibold text-text-primary hover:bg-canvas disabled:opacity-50 sm:min-h-0 sm:rounded-lg"
              >
                <FileCode2 className="h-4 w-4" />
                <span>스튜디오 테마 → .ktheme 자가 검증</span>
              </button>

              <button
                type="button"
                disabled={loading}
                onClick={handleSelfTestAndroid}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-border bg-white px-3 py-2 text-xs font-semibold text-text-primary hover:bg-canvas disabled:opacity-50 sm:min-h-0 sm:rounded-lg"
              >
                <FileArchive className="h-4 w-4" />
                <span>스튜디오 테마 → Android ZIP 자가 검증</span>
              </button>
            </div>
            {CS_MODE_ENABLED && (
              <div className="mt-3">
                <CsFileRequestButton />
              </div>
            )}
          </div>
        </div>

        {/* Report Section */}
        {report && (
          <div className="space-y-5">
            {/* Summary header */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md bg-slate-900 px-2 py-0.5 text-[11px] font-bold text-white">
                      {KIND_LABELS[report.kind]}
                    </span>
                    <span className="font-mono text-sm font-bold text-slate-900">
                      {report.sourceName}
                    </span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
                    {report.fileCount !== undefined && <span>파일 {report.fileCount}개</span>}
                    {report.totalBytes !== undefined && <span>{formatBytes(report.totalBytes)}</span>}
                    {report.detectedMeta?.themeId && (
                      <span className="font-mono text-slate-800">{report.detectedMeta.themeId}</span>
                    )}
                    {report.detectedMeta?.version && <span>v{report.detectedMeta.version}</span>}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {report.canImportToStudio && (
                    <button
                      type="button"
                      onClick={handleImportToStudio}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-3 py-2 text-xs font-bold text-slate-950 hover:bg-amber-300"
                    >
                      <span>스튜디오에서 이어서 편집</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleDownloadMarkdown}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Markdown</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadJson}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>JSON</span>
                  </button>
                </div>
              </div>

              {/* Counts row */}
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-rose-200 bg-rose-50/70 px-3.5 py-2.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-rose-800">
                    <AlertCircle className="h-4 w-4" />
                    <span>오류</span>
                  </div>
                  <div className="mt-1 text-2xl font-bold text-rose-950">
                    {report.summary.errors}
                  </div>
                </div>
                <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-800">
                    <AlertTriangle className="h-4 w-4" />
                    <span>경고</span>
                  </div>
                  <div className="mt-1 text-2xl font-bold text-amber-950">
                    {report.summary.warnings}
                  </div>
                </div>
                <div className="rounded-xl border border-sky-200 bg-sky-50/70 px-3.5 py-2.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-sky-800">
                    <Info className="h-4 w-4" />
                    <span>안내</span>
                  </div>
                  <div className="mt-1 text-2xl font-bold text-sky-950">
                    {report.summary.infos}
                  </div>
                </div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-800">
                    <CheckCircle2 className="h-4 w-4" />
                    <span>통과</span>
                  </div>
                  <div className="mt-1 text-2xl font-bold text-emerald-950">
                    {report.summary.passedChecks}
                  </div>
                </div>
              </div>
            </div>

            <ThemeTroubleshootPanel report={report} />
            {CS_MODE_ENABLED && <CsDiagnosisPanel report={report} />}

            {/* Diagnostics list */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-slate-900">진단 결과</h2>
                <div className="flex gap-1">
                  {(
                    [
                      { id: 'all', label: `전체 ${report.issues.length}` },
                      { id: 'error', label: `오류 ${report.summary.errors}` },
                      { id: 'warning', label: `경고 ${report.summary.warnings}` },
                      { id: 'info', label: `안내 ${report.summary.infos}` },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      aria-pressed={severityFilter === f.id}
                      onClick={() => setSeverityFilter(f.id)}
                      className={`rounded-md border px-2.5 py-1 text-xs font-semibold ${
                        severityFilter === f.id
                          ? 'border-slate-900 bg-slate-900 text-white'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {visibleIssues.length === 0 ? (
                <div className="rounded-xl border border-dashed border-emerald-300 bg-emerald-50/50 py-8 text-center text-xs font-semibold text-emerald-900">
                  {report.issues.length === 0
                    ? '구조·문법·에셋·대비 검사에서 문제가 발견되지 않았습니다.'
                    : '선택한 등급에 해당하는 항목이 없습니다.'}
                </div>
              ) : (
                <ul className="space-y-2">
                  {visibleIssues.map((issue) => {
                    const Icon =
                      issue.severity === 'error'
                        ? AlertCircle
                        : issue.severity === 'warning'
                          ? AlertTriangle
                          : Info;
                    const cls =
                      issue.severity === 'error'
                        ? 'border-rose-200 bg-rose-50/50 text-rose-950'
                        : issue.severity === 'warning'
                          ? 'border-amber-200 bg-amber-50/50 text-amber-950'
                          : 'border-sky-200 bg-sky-50/50 text-sky-950';
                    return (
                      <li key={issue.id} className={`rounded-lg border p-3 ${cls}`}>
                        <div className="flex items-start gap-2.5">
                          <Icon className="mt-0.5 h-4 w-4 shrink-0" />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-xs font-bold">{issue.title}</span>
                              {issue.location && (
                                <code className="rounded bg-black/5 px-1.5 py-0.5 font-mono text-[10px]">
                                  {issue.location}
                                </code>
                              )}
                            </div>
                            <p className="mt-1 text-xs opacity-85">{issue.detail}</p>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            {/* Inspected assets table */}
            {report.assets && report.assets.length > 0 && (
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
                <h2 className="mb-3 text-sm font-bold text-slate-900">
                  검사된 이미지 에셋 ({report.assets.length}개)
                </h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-[11px] text-slate-500">
                        <th className="py-2 pr-3">미리보기</th>
                        <th className="py-2 pr-3">파일 경로</th>
                        <th className="py-2 pr-3">해상도</th>
                        <th className="py-2 pr-3">배율/밀도</th>
                        <th className="py-2 pr-3">9-Patch</th>
                        <th className="py-2 text-right">용량</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {report.assets.map((asset) => (
                        <tr key={asset.path} className="hover:bg-slate-50">
                          <td className="py-2 pr-3">
                            {asset.previewDataUrl ? (
                              <img
                                src={asset.previewDataUrl}
                                alt={asset.path}
                                className="h-8 w-8 rounded border border-slate-200 bg-slate-100 object-contain"
                              />
                            ) : (
                              <div className="flex h-8 w-8 items-center justify-center rounded border border-slate-200 bg-slate-100 text-[10px] text-slate-400">
                                PNG
                              </div>
                            )}
                          </td>
                          <td className="py-2 pr-3 font-mono text-[11px] text-slate-800">
                            {asset.path}
                          </td>
                          <td className="py-2 pr-3 font-mono text-[11px] text-slate-700">
                            {asset.width && asset.height ? `${asset.width}×${asset.height}` : '-'}
                          </td>
                          <td className="py-2 pr-3">
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-700">
                              {asset.scaleTag ?? 'other'}
                            </span>
                          </td>
                          <td className="py-2 pr-3 text-[11px]">
                            {asset.isNinePatch ? (
                              asset.ninePatchBorderValid === true ||
                              asset.hasCompiledNinePatchChunk ? (
                                <span className="font-semibold text-emerald-700">✓ 유효</span>
                              ) : asset.ninePatchBorderValid === false ? (
                                <span className="font-semibold text-rose-700">✕ 테두리 오류</span>
                              ) : (
                                <span className="text-slate-500">.9.png</span>
                              )
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="py-2 text-right font-mono text-[11px] text-slate-600">
                            {formatBytes(asset.byteSize)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </main>
  );
}
