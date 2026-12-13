import { Check, ClipboardCopy, LifeBuoy } from 'lucide-react';
import { useMemo, useState } from 'react';
import { compatRangeLabel } from '../core/kakaoVersionCompat';
import { THEME_SYMPTOMS, troubleshootReport, type SymptomId } from '../core/themeTroubleshoot';
import type { ValidationReport } from '../core/types';

/** "What looks wrong?" helper for theme makers and theme users, shown under the file validator summary. */
export function ThemeTroubleshootPanel({ report }: { report: ValidationReport }) {
  const [symptomId, setSymptomId] = useState<SymptomId | undefined>(undefined);
  const [appVersion, setAppVersion] = useState('');
  const [copied, setCopied] = useState(false);
  const result = useMemo(
    () => troubleshootReport(report, symptomId, appVersion),
    [report, symptomId, appVersion],
  );

  const copyShareText = async () => {
    try {
      await navigator.clipboard.writeText(result.shareText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };

  const chip = (active: boolean) =>
    `rounded-full border px-3 py-1 text-xs font-semibold ${
      active ? 'border-sky-700 bg-sky-700 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
    }`;

  return (
    <section aria-labelledby="troubleshoot-title" className="rounded-2xl border border-sky-200 bg-sky-50/40 p-5 shadow-2xs">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 id="troubleshoot-title" className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
            <LifeBuoy className="h-4 w-4 text-sky-700" />
            어떤 문제가 있나요?
          </h2>
          <p className="mt-0.5 text-xs text-slate-600">
            카카오톡에서 보이는 증상을 고르면, 이 파일에서 찾은 원인과 고치는 방법을 알려 드려요.
          </p>
        </div>
        <label className="flex items-center gap-1.5 text-xs text-slate-700">
          <span>내 카카오톡 버전</span>
          <input
            value={appVersion}
            onChange={(e) => setAppVersion(e.target.value)}
            placeholder="예: 26.9.0"
            inputMode="decimal"
            className="w-24 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs"
          />
        </label>
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5" role="radiogroup" aria-label="증상">
        <button
          type="button"
          role="radio"
          aria-checked={symptomId === undefined}
          onClick={() => setSymptomId(undefined)}
          className={chip(symptomId === undefined)}
        >
          모든 문제 보기
        </button>
        {THEME_SYMPTOMS.map((s) => {
          const count = report.issues.filter((i) => s.matchers.some((m) => m.test(i.id))).length;
          const active = symptomId === s.id;
          return (
            <button
              key={s.id}
              type="button"
              role="radio"
              aria-checked={active}
              title={s.hint}
              onClick={() => setSymptomId(s.id)}
              className={chip(active)}
            >
              {s.label}
              {count > 0 && (
                <span className={`ml-1 rounded-full px-1.5 text-[10px] ${active ? 'bg-white/25' : 'bg-rose-100 text-rose-700'}`}>
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>
      {result.symptom && <p className="mt-2 text-[11px] text-slate-500">{result.symptom.hint}</p>}

      <div className="mt-4">
        {result.problems.length === 0 ? (
          <p className="rounded-lg bg-white px-3 py-2.5 text-xs leading-relaxed text-slate-700">
            {result.symptom ? result.symptom.whenFileIsFine : '오류나 경고가 없어요. 이 파일은 카카오톡에 바로 적용할 수 있어요.'}
          </p>
        ) : (
          <ol className="space-y-2">
            {result.problems.map((p, i) => (
              <li key={p.issue.id} className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-xs">
                <div className="flex items-start gap-1.5">
                  <span className="font-bold text-sky-800">{i + 1}.</span>
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900">{p.problem}</p>
                    <p className="mt-1.5 whitespace-pre-wrap text-slate-700">
                      <span className="font-semibold text-emerald-700">고치는 방법 </span>
                      {p.fix}
                    </p>
                  </div>
                </div>
              </li>
            ))}
          </ol>
        )}

        {result.compatNotes.length > 0 && (
          <>
            <h3 className="mt-3 text-xs font-bold text-slate-800">카카오톡 버전에 따라 달라요</h3>
            <ul className="mt-1.5 space-y-1.5">
              {result.compatNotes.map((n) => (
                <li key={n.id} className="rounded-lg bg-white px-3 py-2 text-xs text-slate-700">
                  <span className="font-semibold">{n.area}</span>
                  {compatRangeLabel(n) && (
                    <span className="ml-1 text-slate-500">
                      ({compatRangeLabel(n)}
                      {n.approx ? ', 대략적인 버전' : ''})
                    </span>
                  )}
                  <p className="mt-0.5 text-slate-600">{n.detail}</p>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-sky-100 pt-3">
        <p className="text-[11px] text-slate-600">
          받은 테마라면 이 내용을 테마 제작자에게 보내 수정을 부탁해 보세요.
        </p>
        <button
          type="button"
          onClick={() => void copyShareText()}
          className="inline-flex items-center gap-1 rounded-md bg-sky-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-sky-800"
        >
          {copied ? <Check className="h-3.5 w-3.5" /> : <ClipboardCopy className="h-3.5 w-3.5" />}
          {copied ? '복사했어요' : '제작자에게 보낼 내용 복사'}
        </button>
      </div>
    </section>
  );
}
