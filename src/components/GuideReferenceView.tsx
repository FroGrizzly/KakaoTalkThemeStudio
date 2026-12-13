import { BookOpen, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  buildColorEntries,
  buildImageEntries,
  buildVersionEntries,
  searchGuideEntries,
  type GuideEntry,
  type GuideEntryKind,
} from '../core/guideReference';
import { compatNotesFor, parseKakaoVersion } from '../core/kakaoVersionCompat';
import { COLOR_GROUPS } from './InspectorPanel';
import { RhythmText } from './RhythmText';

let cachedEntries: GuideEntry[] | null = null;
function getGuideEntries(): GuideEntry[] {
  if (!cachedEntries) {
    cachedEntries = [
      ...buildColorEntries(
        COLOR_GROUPS.flatMap((g) => g.fields.map((f) => ({ key: f.key, label: f.label, group: g.title }))),
      ),
      ...buildImageEntries(),
      ...buildVersionEntries(),
    ];
  }
  return cachedEntries;
}

const KIND_TABS: Array<{ id: GuideEntryKind | 'all'; label: string }> = [
  { id: 'all', label: '전체' },
  { id: 'color', label: '색상 키' },
  { id: 'image', label: '이미지 파일' },
  { id: 'version', label: '버전별 동작' },
];

const KIND_BADGE: Record<GuideEntryKind, string> = {
  color: 'bg-amber-100 text-amber-800',
  image: 'bg-sky-100 text-sky-800',
  version: 'bg-violet-100 text-violet-800',
};

const KIND_NAME: Record<GuideEntryKind, string> = { color: '색상', image: '이미지', version: '버전' };

export function GuideReferenceView() {
  const entries = useMemo(() => getGuideEntries(), []);
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<GuideEntryKind | 'all'>('all');
  const [version, setVersion] = useState('');

  const versionIds = useMemo(() => {
    if (!parseKakaoVersion(version)) return null;
    return new Set(compatNotesFor(version).map((n) => `version-${n.id}`));
  }, [version]);

  const results = useMemo(() => {
    const byKind = kind === 'all' ? entries : entries.filter((e) => e.kind === kind);
    const byVersion = versionIds ? byKind.filter((e) => e.kind !== 'version' || versionIds.has(e.id)) : byKind;
    return searchGuideEntries(byVersion, query);
  }, [entries, kind, query, versionIds]);

  return (
    <main className="min-h-0 flex-1 overflow-y-auto bg-canvas p-3 sm:p-6">
      <div className="mx-auto max-w-5xl space-y-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
          <h1 className="flex items-center gap-1.5 text-base font-bold text-slate-900">
            <BookOpen className="h-5 w-5" />
            <RhythmText text="테마 가이드 검색 (26.9.0 기준)" tier="title" />
          </h1>
          <p className="mt-1 text-xs text-slate-600">
            화면 이름이나 키·파일 이름으로 찾으면 iOS CSS 위치와 Android 키·파일 이름을 함께 보여 줍니다. 값은 스튜디오가 실제로 내보내는 파일에서 뽑았습니다.
          </p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <label className="relative flex-1">
              <span className="sr-only">검색어</span>
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="예: 지금 탭, 말풍선 글자, bubble_me, 상태바"
                className="w-full rounded-lg border border-slate-300 py-2 pr-3 pl-8 text-sm"
              />
            </label>
            <label className="flex items-center gap-1.5 text-xs text-slate-700">
              <span className="shrink-0">카카오톡 버전</span>
              <input
                value={version}
                onChange={(e) => setVersion(e.target.value)}
                placeholder="예: 25.7.2"
                inputMode="decimal"
                className="w-24 rounded-lg border border-slate-300 px-2 py-2 text-xs"
              />
            </label>
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {KIND_TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                aria-pressed={kind === t.id}
                onClick={() => setKind(t.id)}
                className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                  kind === t.id
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <RhythmText text={t.label} />
              </button>
            ))}
            <span className="ml-auto self-center text-xs text-slate-500"><RhythmText text={`${results.length}개`} /></span>
          </div>
          {versionIds && (
            <p className="mt-2 text-[11px] text-violet-700">
              버전별 동작은 {version}에 해당하는 항목만 보여 줍니다.
            </p>
          )}
        </div>

        <ul className="space-y-2">
          {results.map((e) => (
            <li key={e.id} className="guide-entry-card rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs shadow-2xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${KIND_BADGE[e.kind]}`}>{KIND_NAME[e.kind]}</span>
                <span className="text-[11px] text-slate-500">{e.group}</span>
                <span className="font-bold text-slate-900">{e.label}</span>
              </div>
              {(e.ios.length > 0 || e.android.length > 0) && (
                <dl className="mt-2 grid gap-2 sm:grid-cols-2">
                  <div>
                    <dt className="text-[10px] font-bold text-slate-500">iOS</dt>
                    <dd className="mt-0.5 space-y-0.5 font-mono text-[11px] break-all text-slate-800">
                      {e.ios.length > 0 ? e.ios.map((v) => <div key={v}>{v}</div>) : <div className="text-slate-400">없음</div>}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[10px] font-bold text-slate-500">Android</dt>
                    <dd className="mt-0.5 space-y-0.5 font-mono text-[11px] break-all text-slate-800">
                      {e.android.length > 0 ? e.android.map((v) => <div key={v}>{v}</div>) : <div className="text-slate-400">없음</div>}
                    </dd>
                  </div>
                </dl>
              )}
              {e.note && <p className="mt-2 text-slate-600">{e.note}</p>}
            </li>
          ))}
          {results.length === 0 && (
            <li className="rounded-xl border border-dashed border-slate-300 bg-white px-4 py-6 text-center text-xs text-slate-500">
              찾는 항목이 없습니다.
            </li>
          )}
        </ul>
      </div>
    </main>
  );
}
