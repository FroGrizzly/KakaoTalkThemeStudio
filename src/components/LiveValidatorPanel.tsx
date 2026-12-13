import { AlertCircle, AlertTriangle, CheckCircle2, Info, Sparkles, WandSparkles } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { AutoFixAction, IssueSeverity, ThemeProject } from '../core/types';
import { validateThemeProject } from '../core/validator';
import { useStudioStore } from '../store/useStudioStore';
import { useKnownGalleryThemes } from '../hooks/useKnownGalleryThemes';
import { RhythmText } from './RhythmText';

export function LiveValidatorPanel() {
  const { project, focusIssueTarget, applyAutoFix, applyAllAutoFixes } = useStudioStore();
  const [filter, setFilter] = useState<'all' | IssueSeverity>('all');

  const knownThemes = useKnownGalleryThemes();
  const report = useMemo(
    () => validateThemeProject(project, { knownThemes }),
    [project, knownThemes],
  );

  // "Fix all" appears once there are this many auto-fixable issues.
  const FIX_ALL_MIN = 4;
  const fixableCount = report.issues.filter((i) => i.autoFix).length;
  const fixesFor = (p: ThemeProject): AutoFixAction[] =>
    validateThemeProject(p, { knownThemes })
      .issues.map((i) => i.autoFix)
      .filter((f): f is AutoFixAction => Boolean(f));

  const filteredIssues = useMemo(
    () =>
      filter === 'all' ? report.issues : report.issues.filter((i) => i.severity === filter),
    [report.issues, filter],
  );

  return (
    <aside
      aria-label="실시간 검증 패널"
      className="flex min-h-0 w-full flex-1 flex-col bg-white xl:w-[320px] xl:border-l xl:border-border"
    >
      <div className="border-b border-slate-200 px-4 py-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-bold tracking-wide text-slate-900"><RhythmText text="실시간 검증기" tier="title" /></h2>
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
            <CheckCircle2 className="h-3 w-3" />
            <RhythmText text={`통과 ${report.summary.passedChecks}`} />
          </span>
        </div>

        {/* Severity filter buttons */}
        <div className="mt-2.5 grid grid-cols-4 gap-1">
          {(
            [
              { id: 'all', label: '전체', count: report.issues.length },
              { id: 'error', label: '오류', count: report.summary.errors },
              { id: 'warning', label: '경고', count: report.summary.warnings },
              { id: 'info', label: '안내', count: report.summary.infos },
            ] as const
          ).map((item) => {
            const active = filter === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={active}
                onClick={() => setFilter(item.id)}
                className={`min-h-11 rounded-lg border px-1.5 py-1 text-[11px] font-semibold transition-colors sm:rounded-md ${
                  active
                    ? 'border-accent bg-accent text-accent-foreground'
                    : 'border-border bg-canvas text-text-primary hover:bg-canvas'
                }`}
              >
                <RhythmText text={`${item.label} ${item.count}`} />
              </button>
            );
          })}
        </div>

        {fixableCount >= FIX_ALL_MIN && (
          <button
            type="button"
            onClick={() => applyAllAutoFixes(fixesFor)}
            className="mt-2 inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-black sm:min-h-0 sm:rounded-md"
          >
            <WandSparkles className="h-3.5 w-3.5" />
            <span>전체 자동 수정 ({fixableCount}개)</span>
          </button>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {filteredIssues.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-emerald-300 bg-emerald-50/50 px-4 py-8 text-center">
            <CheckCircle2 className="mb-2 h-7 w-7 text-emerald-600" />
            <div className="text-xs font-bold text-emerald-950">
              {report.issues.length === 0
                ? '모든 실시간 검사 항목을 통과했어요'
                : '선택한 등급의 항목이 없어요'}
            </div>
            <p className="mt-1 text-[11px] text-emerald-800/80">
              iOS 테마(.ktheme)나 Android 프로젝트(.zip)를 저장할 수 있어요.
            </p>
          </div>
        ) : (
          <ul className="space-y-2">
            {filteredIssues.map((issue) => {
              const Icon =
                issue.severity === 'error'
                  ? AlertCircle
                  : issue.severity === 'warning'
                    ? AlertTriangle
                    : Info;
              const tone =
                issue.severity === 'error'
                  ? 'border-rose-200 bg-rose-50/60 text-rose-900'
                  : issue.severity === 'warning'
                    ? 'border-amber-200 bg-amber-50/60 text-amber-950'
                    : 'border-sky-200 bg-sky-50/60 text-sky-950';

              return (
                <li key={issue.id} className={`rounded-lg border p-2.5 ${tone}`}>
                  <button
                    type="button"
                    onClick={() =>
                      focusIssueTarget({
                        screen: issue.focusScreen,
                        colorKey: issue.focusColorKey,
                        metaField: issue.focusMetaField,
                      })
                    }
                    className="w-full text-left"
                  >
                    <div className="flex items-start gap-2">
                      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold leading-snug">{issue.title}</div>
                        <p className="mt-1 text-[11px] leading-relaxed opacity-85">
                          {issue.detail}
                        </p>
                      </div>
                    </div>
                  </button>

                  {issue.autoFix && (
                    <div className="mt-2 flex justify-end">
                      <button
                        type="button"
                        onClick={() => applyAutoFix(issue.autoFix!)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-900/20 bg-white px-2 py-1 text-[11px] font-semibold text-slate-900 shadow-2xs hover:bg-slate-900 hover:text-white"
                      >
                        <Sparkles className="h-3 w-3" />
                        <span>자동 수정</span>
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </aside>
  );
}
