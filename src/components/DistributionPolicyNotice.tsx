import { Scale } from 'lucide-react';

/** What a theme maker must follow to share a user theme (KakaoTalk's answer on free distribution). */
export const DISTRIBUTION_RULES = [
  '판매하지 말고 무료로만 나눠 주세요(비영리).',
  '카카오 캐릭터·로고·이모티콘 등 카카오 리소스는 넣지 마세요.',
  '“카카오 공식 테마가 아니며 이 스튜디오도 카카오 공식 도구가 아님”을 함께 적어 주세요.',
  '사진·그림은 직접 찍었거나 사용 허락(라이선스)을 받은 것만 쓰고 출처를 밝혀 주세요.',
];

export function DistributionPolicyNotice({
  agreed,
  onAgreeChange,
}: {
  /** When given, shows a confirmation checkbox. */
  agreed?: boolean;
  onAgreeChange?: (agreed: boolean) => void;
}) {
  return (
    <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5 text-[11px] leading-relaxed text-amber-950">
      <div className="flex items-center gap-1.5 text-xs font-bold">
        <Scale className="h-3.5 w-3.5" />
        <span>테마를 나눠 줄 때 지켜 주세요</span>
      </div>
      <ul className="mt-1.5 list-disc space-y-0.5 pl-4">
        {DISTRIBUTION_RULES.map((rule) => (
          <li key={rule}>{rule}</li>
        ))}
      </ul>
      {onAgreeChange && (
        <label className="mt-2 flex cursor-pointer items-start gap-2 font-semibold">
          <input
            type="checkbox"
            checked={Boolean(agreed)}
            onChange={(e) => onAgreeChange(e.target.checked)}
            className="mt-0.5 h-4 w-4 shrink-0 rounded accent-accent"
          />
          <span>위 내용을 확인했고 이 테마는 이를 지킵니다.</span>
        </label>
      )}
    </div>
  );
}
