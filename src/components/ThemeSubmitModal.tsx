import {
  AlertCircle,
  BookmarkPlus,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  GitPullRequest,
  Loader2,
  Send,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  buildLocalGalleryEntry,
  buildShareableRepoUrl,
  buildThemeRegistrationIssueUrl,
  type LocalGalleryThemeEntry,
} from '../core/localGallery';
import { loadProjectFromGithubRepo } from '../core/remoteThemeLoader';
import type { ValidationReport } from '../core/types';
import { validateArchiveBytes, validateThemeProject } from '../core/validator';
import { useKnownGalleryThemes } from '../hooks/useKnownGalleryThemes';
import { DistributionPolicyNotice } from './DistributionPolicyNotice';

interface PreflightResult {
  entry: LocalGalleryThemeEntry;
  archiveReport: ValidationReport;
  liveReport: ValidationReport;
  alreadyPublic: boolean;
}

export function ThemeSubmitModal({
  publicRepos,
  onAddLocalEntry,
  onClose,
}: {
  publicRepos: string[];
  onAddLocalEntry: (entry: LocalGalleryThemeEntry) => void;
  onClose: () => void;
}) {
  const knownThemes = useKnownGalleryThemes();
  const [repoInput, setRepoInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preflight, setPreflight] = useState<PreflightResult | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [addedLocal, setAddedLocal] = useState(false);
  const [policyAgreed, setPolicyAgreed] = useState(false);

  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const raf = requestAnimationFrame(() => inputRef.current?.focus());
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKeyDown);
      prev?.focus?.();
    };
  }, [onClose]);

  const handleCheckRepo = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = repoInput.trim();
    if (!trimmed) return;

    setLoading(true);
    setError(null);
    setPreflight(null);
    setPolicyAgreed(false);
    setAddedLocal(false);
    setCopiedLink(false);

    try {
      const loaded = await loadProjectFromGithubRepo(trimmed);
      const archiveReport = await validateArchiveBytes(loaded.fileName, loaded.kthemeBytes, {
        knownThemes,
      });
      const liveReport = validateThemeProject(loaded.project, { knownThemes });
      const entry = buildLocalGalleryEntry({
        repoFullName: loaded.repoFullName,
        branch: loaded.branch,
        rawBase: loaded.rawBase,
        kthemeUrl: loaded.kthemeUrl,
        kthemeBytesLength: loaded.kthemeBytes.byteLength,
        project: loaded.project,
        archiveReport,
        liveReport,
        manifest: loaded.manifest,
      });

      const alreadyPublic = publicRepos.some(
        (r) => r.toLowerCase() === loaded.repoFullName.toLowerCase(),
      );

      setPreflight({ entry, archiveReport, liveReport, alreadyPublic });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : '저장소에서 테마 파일을 불러오지 못했어요.',
      );
    } finally {
      setLoading(false);
    }
  };

  const handleCopyShareUrl = async () => {
    if (!preflight) return;
    try {
      await navigator.clipboard.writeText(buildShareableRepoUrl(preflight.entry.repo));
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      setError('클립보드 복사를 지원하지 않는 환경입니다.');
    }
  };

  const handleAddToLocalGallery = () => {
    if (!preflight) return;
    onAddLocalEntry(preflight.entry);
    setAddedLocal(true);
  };

  const totalErrors = preflight ? preflight.entry.validation.errors : 0;
  const totalWarnings = preflight ? preflight.entry.validation.warnings : 0;
  const passesGate = Boolean(
    preflight && !preflight.alreadyPublic && totalErrors === 0 && totalWarnings === 0,
  );
  const canRequestPublic = passesGate && policyAgreed;

  const blockingIssues = preflight
    ? [
        ...preflight.archiveReport.issues.filter((i) => i.severity !== 'info'),
        ...preflight.liveReport.issues.filter((i) => i.severity !== 'info'),
      ].slice(0, 4)
    : [];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="theme-submit-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="safe-bottom max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-border bg-white shadow-2xl sm:rounded-2xl">
        {/* Mobile grabber */}
        <div className="flex justify-center pt-2.5 sm:hidden">
          <div className="h-1.5 w-10 rounded-full bg-border" />
        </div>

        <div className="flex items-center justify-between border-b border-border px-5 py-3.5 sm:py-4">
          <div className="min-w-0 pr-2">
            <h2 id="theme-submit-title" className="text-base font-extrabold text-text-primary">
              테마 등록
            </h2>
            <p className="mt-0.5 text-xs text-text-secondary">
              저장소 주소만 입력하면 자동 검사 후 내 갤러리 추가 또는 공개 등록을 바로 신청합니다.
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
          {/* Step 1: Repo URL input + live preflight validation */}
          <form onSubmit={(e) => void handleCheckRepo(e)} className="space-y-2">
            <label
              htmlFor="submit-repo-input"
              className="block text-xs font-bold text-text-primary"
            >
              공개 GitHub 테마 저장소
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                ref={inputRef}
                id="submit-repo-input"
                type="text"
                value={repoInput}
                onChange={(e) => setRepoInput(e.target.value)}
                placeholder="owner/repo 또는 https://github.com/owner/repo"
                className="min-h-[44px] flex-1 rounded-xl border border-border bg-white px-3 py-2 font-mono text-base text-text-primary outline-none focus:border-accent sm:min-h-0 sm:rounded-lg sm:text-xs"
              />
              <button
                type="submit"
                disabled={!repoInput.trim() || loading}
                className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-xs font-bold text-accent-foreground hover:bg-black disabled:opacity-45 sm:min-h-0 sm:rounded-lg"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>검사 중…</span>
                  </>
                ) : (
                  <span>불러와 검사</span>
                )}
              </button>
            </div>
          </form>

          {/* Error state with direct retry */}
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-900"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="min-w-0 flex-1 space-y-2">
                <div className="font-bold">테마를 확인하지 못했어요</div>
                <p className="leading-relaxed">{error}</p>
                <button
                  type="button"
                  onClick={() => void handleCheckRepo()}
                  className="inline-flex min-h-[34px] items-center rounded-lg border border-rose-300 bg-white px-2.5 py-1 font-semibold text-rose-900 hover:bg-rose-100"
                >
                  다시 검사
                </button>
              </div>
            </div>
          )}

          {/* Preflight result + registration options */}
          {preflight && (
            <div className="space-y-3">
              {/* Theme preview summary card */}
              <div className="rounded-2xl border border-border bg-canvas p-3.5">
                <div className="flex items-center gap-3">
                  {preflight.entry.urls.iconPreview ? (
                    <img
                      src={preflight.entry.urls.iconPreview}
                      alt={`${preflight.entry.name} 아이콘`}
                      className="h-12 w-12 shrink-0 rounded-xl border border-border object-cover"
                    />
                  ) : (
                    <div
                      className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-xs font-black text-white"
                      style={{ backgroundColor: preflight.entry.palette.sendBubbleBg }}
                    >
                      KT
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-extrabold text-text-primary">
                      {preflight.entry.name}
                    </div>
                    <div className="truncate font-mono text-[11px] text-text-secondary">
                      {preflight.entry.repo} · v{preflight.entry.version}
                    </div>
                  </div>
                </div>

                {/* Validation pill */}
                <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                  {totalErrors === 0 && totalWarnings === 0 ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-emerald-900">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>
                        ✓ 등록 기준 통과 · 오류 0 · 경고 0 · 통과{' '}
                        {preflight.entry.validation.passedChecks}
                      </span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-1 text-rose-900">
                      <AlertCircle className="h-3.5 w-3.5" />
                      <span>
                        ⚠ 수정 필요 · 오류 {totalErrors} · 경고 {totalWarnings}
                      </span>
                    </span>
                  )}
                  {preflight.alreadyPublic && (
                    <span className="rounded-full bg-white px-2.5 py-1 text-text-secondary ring-1 ring-border">
                      ✓ 이미 공개 갤러리에 등록됨
                    </span>
                  )}
                </div>

                {blockingIssues.length > 0 && (
                  <ul className="mt-2.5 space-y-1 rounded-xl border border-rose-200 bg-white p-2.5 text-[11px] text-rose-900">
                    {blockingIssues.map((iss) => (
                      <li key={iss.id} className="leading-snug">
                        • <strong>{iss.title}</strong>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Action 1: Instant Public Gallery Submission via Issue (NO manual PR!) */}
              <div className="rounded-2xl border border-border bg-white p-3.5">
                <div className="text-xs font-bold text-text-primary">
                  1. 공개 갤러리 등록 신청 (PR 작성 불필요)
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-text-secondary">
                  신청 버튼을 누르면 저장소 주소가 채워진 등록 화면이 열립니다. 제출하면 자동 검사
                  후 갤러리 반영 요청이 자동으로 생성됩니다.
                </p>
                {passesGate && (
                  <div className="mt-2.5">
                    <DistributionPolicyNotice agreed={policyAgreed} onAgreeChange={setPolicyAgreed} />
                  </div>
                )}
                {canRequestPublic ? (
                  <a
                    href={buildThemeRegistrationIssueUrl(
                      preflight.entry.repo,
                      preflight.entry.name,
                    )}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-2.5 inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-xs font-bold text-accent-foreground hover:bg-black"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>공개 갤러리 등록 신청하기</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                ) : (
                  <button
                    type="button"
                    disabled
                    className="mt-2.5 inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-canvas px-4 py-2 text-xs font-bold text-text-secondary opacity-70"
                  >
                    <span>
                      {preflight.alreadyPublic
                        ? '이미 공개 갤러리에 등록된 테마입니다'
                        : passesGate
                          ? '배포 안내를 확인하면 신청할 수 있어요'
                          : '오류·경고 0건 통과 후 공개 등록 신청 가능'}
                    </span>
                  </button>
                )}
              </div>

              {/* Action 2: Add immediately to this browser's Gallery (Zero GitHub login) + Share URL */}
              <div className="rounded-2xl border border-border bg-white p-3.5">
                <div className="text-xs font-bold text-text-primary">
                  2. 로그인 없이 바로 쓰기 (내 기기 갤러리 · 링크 공유)
                </div>
                <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={handleAddToLocalGallery}
                    className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition-colors ${
                      addedLocal
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                        : 'border-border bg-canvas text-text-primary hover:bg-white'
                    }`}
                  >
                    {addedLocal ? (
                      <>
                        <Check className="h-4 w-4" />
                        <span>내 갤러리에 추가됨</span>
                      </>
                    ) : (
                      <>
                        <BookmarkPlus className="h-4 w-4" />
                        <span>내 기기 갤러리에 추가</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleCopyShareUrl()}
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-border bg-white px-3 py-2 text-xs font-semibold text-text-primary hover:bg-canvas"
                  >
                    {copiedLink ? (
                      <>
                        <Check className="h-4 w-4 text-success" />
                        <span>공유 링크 복사됨</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-4 w-4" />
                        <span>바로 열기 링크 복사</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Secondary direct options when user hasn't run preflight yet or prefers direct GitHub */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-[11px] text-text-secondary">
            <a
              href="https://github.com/FroGrizzly/KakaoTalkThemeStudio/issues/new?template=register-theme.yml"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-text-primary hover:underline"
            >
              <Send className="h-3 w-3" />
              <span>이슈 폼 바로 열기</span>
            </a>
            <a
              href="https://github.com/FroGrizzly/KakaoTalkThemeStudio/edit/main/registry/themes.json"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 hover:text-text-primary hover:underline"
            >
              <GitPullRequest className="h-3 w-3" />
              <span>직접 PR로 등록 (개발자용)</span>
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
