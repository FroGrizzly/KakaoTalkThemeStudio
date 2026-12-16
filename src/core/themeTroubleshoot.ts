/**
 * Troubleshooting for theme makers and theme users: pick what looks wrong in KakaoTalk, see
 * which problems the validator found in the file, what each one means, and how to fix it.
 * Symptoms and their issue matchers are shared by every troubleshooting view.
 */
import { VERSION_COMPAT_NOTES, compatNotesFor, compatRangeLabel, type VersionCompatNote } from './kakaoVersionCompat';
import type { ValidationIssue, ValidationReport } from './types';

export type SymptomId =
  | 'not-listed'
  | 'status-bar'
  | 'theme-replaced'
  | 'tab3-icon'
  | 'bubble'
  | 'text-invisible'
  | 'images'
  | 'blank-screen';

export interface ThemeSymptom {
  id: SymptomId;
  /** What the user sees, in their words. */
  label: string;
  hint: string;
  /** Validator issue ids that can cause it. */
  matchers: RegExp[];
  /** KakaoTalk version notes worth knowing for it. */
  compatNoteIds: string[];
  /** What to try when the file has none of the matching problems. */
  whenFileIsFine: string;
}

export const THEME_SYMPTOMS: ThemeSymptom[] = [
  {
    id: 'not-listed',
    label: '테마 목록에 안 보여요 · 적용이 안 돼요',
    hint: '다운로드가 안 되거나, 사용자 테마 목록에 없거나, 적용해도 그대로일 때',
    matchers: [
      /^archive-(invalid-zip|unknown-format)$/,
      /^ios-(nested-root|missing-manifest|missing-images-dir|css-syntax-)/,
      /^ios-manifest-missing-/,
      /^android-(missing-manifest|manifest-xml-err|theme-filter-missing|theme-permission-missing|theme-action-legacy|exported-missing|gradle-appid)/,
      /^apk-(theme-intent|unsigned|missing-manifest|missing-arsc|pkg-name)/,
      /^meta-(empty-id|invalid-id|empty-name)$/,
    ],
    compatNoteIds: ['android-manifest-2690'],
    whenFileIsFine:
      '파일 구조와 설정에는 적용을 막는 문제가 없어요. 카카오톡을 최신 버전으로 업데이트한 뒤 다시 적용해 보세요. iPhone은 .ktheme 파일을 카카오톡 ‘나와의 채팅’으로 보내 열면 적용할 수 있어요.',
  },
  {
    id: 'status-bar',
    label: '상단 시계·배터리가 안 보여요',
    hint: '어두운 테마인데 맨 위 시계·배터리 아이콘이 검은색일 때',
    matchers: [
      /^android-dark-style-missing$/,
      /^android-theme-style-legacy-name$/,
      /^style-mode-(dark|light)-background$/,
      /^ios-style-(dark|light)-background$/,
    ],
    compatNoteIds: [],
    whenFileIsFine:
      '테마의 라이트/다크 설정은 배경색과 맞게 되어 있어요. 기기의 다크 모드나 제조사 화면 설정에 따라 상단 아이콘 색이 달라질 수 있어요.',
  },
  {
    id: 'theme-replaced',
    label: '새 테마를 받았더니 전에 쓰던 테마가 사라졌어요',
    hint: '다른 테마가 덮어써지거나 제작자 이름이 다른 사람으로 보일 때',
    matchers: [
      /^ios-sample-id$/,
      /^meta-(sample-id-collision|preset-id-reused|published-id-collision)$/,
      /^archive-(preset-id-reused|published-id-collision)$/,
    ],
    compatNoteIds: [],
    whenFileIsFine:
      '이 테마의 테마 ID는 샘플이나 갤러리의 다른 테마와 겹치지 않아요. 사라진 테마 파일도 검사해서 두 테마의 ID가 같은지 확인해 보세요.',
  },
  {
    id: 'tab3-icon',
    label: '3번째 탭(지금) 아이콘만 안 바뀌어요',
    hint: '다른 탭 아이콘은 바뀌는데 가운데 탭만 기본 아이콘일 때',
    matchers: [/^android-tab-(now-missing|openchat-legacy-missing)$/, /^ios-missing-req-maintabIco/, /^ios-dangling-ref-maintabIco/],
    compatNoteIds: ['android-tab3-openchat-name', 'android-tab3-now-name', 'ios-tab3-file-name'],
    whenFileIsFine:
      '3번째 탭 아이콘이 최신 이름과 예전 이름으로 모두 들어 있어요. 카카오톡을 최신 버전으로 업데이트한 뒤 테마를 다시 적용해 보세요.',
  },
  {
    id: 'bubble',
    label: '말풍선이 깨지거나 이상하게 늘어나요',
    hint: '두 줄 이상일 때 모양이 깨지거나 글자가 말풍선 밖으로 나갈 때',
    matchers: [
      /^ios-bubble-cap-/,
      /^ios-edgeinsets-/,
      /^android-bad-9patch-/,
      /^apk-uncompiled-9patch-/,
      /^ios-retina-(pair|ratio)-chatroomBubble/,
      /^ios-dim-mismatch-chatroomBubble/,
      /^bubble-insets-range$/,
    ],
    compatNoteIds: ['both-bubble-spacing-2512'],
    whenFileIsFine:
      '말풍선 이미지와 늘어나는 기준점, 글자 여백 설정에는 문제가 없어요. 말풍선 위아래 간격이 예전보다 넓어진 것은 카카오톡 앱 쪽 변경이라 테마로 조정할 수 없어요.',
  },
  {
    id: 'text-invisible',
    label: '글자가 안 보이거나 색이 다르게 나와요',
    hint: '글자가 배경에 묻히거나, 정한 색과 다른 색으로 보일 때',
    matchers: [/^contrast-/, /^ios-contrast-/, /^ios-bad-hex-/, /^android-bad-color-/, /^android-alpha-order-/, /^color-hex-/],
    compatNoteIds: ['both-input-bar-2650', 'ios-liquid-glass'],
    whenFileIsFine:
      '글자색과 배경색은 서로 잘 구분되게 되어 있어요. Android에서 말풍선 글자색이 이상하면 theme_chatroom_bubble_me_color / _you_color가 말풍선 배경이 아니라 “글자색” 키라는 점을 확인하세요.',
  },
  {
    id: 'images',
    label: '배경·이미지가 안 나오거나 어긋나요',
    hint: '배경 사진이 일부 탭에만 나오거나, 탭바 이미지가 사라졌거나, 상단 그림이 흐릴 때',
    matchers: [
      /^ios-(dangling-ref|missing-req|corrupt-png|dim-mismatch|bg-image-property|bg-precedence|large-asset|retina-pair|retina-ratio)-/,
      /^precedence-/,
      /^asset-/,
      /^android-tabbar-image-unsupported$/,
    ],
    compatNoteIds: ['android-bg-image-tabs', 'android-tabbar-image-removed', 'both-shopping-header', 'ios-liquid-glass'],
    whenFileIsFine:
      '이미지 파일은 모두 제대로 들어 있어요. 아래처럼 카카오톡 버전에 따라 이미지가 나오지 않는 영역이 있는데, 파일 문제가 아니라 앱의 정상 동작이에요. 스튜디오 미리보기의 “미지원 영역” 버튼으로 어디가 해당하는지 볼 수 있어요.',
  },
  {
    id: 'blank-screen',
    label: '더보기 같은 화면이 검정/흰색으로만 나와요',
    hint: '업데이트 뒤 일부 탭이 단색으로만 보일 때',
    matchers: [/^android-missing-color-/, /^ios-style-(dark|light)-background$/, /^style-mode-/, /^ios-unknown-selector-/],
    compatNoteIds: ['android-bg-image-tabs'],
    whenFileIsFine:
      '색 설정에는 문제가 없어요. 더보기처럼 웹 화면으로 된 탭은 배경 이미지 없이 배경색만 나와요. 최신 버전으로 업데이트해도 계속되면 카카오톡 앱 쪽 문제일 수 있어요.',
  },
];

/** Issue ids that can cause the symptom. */
export function symptomMatchers(id: SymptomId): RegExp[] {
  return THEME_SYMPTOMS.find((s) => s.id === id)?.matchers ?? [];
}

interface ProblemTemplate {
  match: RegExp;
  /** What is wrong, in plain words. */
  problem: string;
  /** How the theme maker fixes it. */
  fix: string;
}

const DARK_META_SNIPPET =
  '<meta-data android:name="com.kakao.talk.theme_style" android:value="dark" />';

const PROBLEM_TEMPLATES: ProblemTemplate[] = [
  {
    match: /^android-dark-style-missing$/,
    problem: '배경이 어두운데 “다크 테마” 설정이 빠져 있어서, 맨 위 시계·배터리 아이콘이 검은색으로 나와요.',
    fix: `AndroidManifest.xml의 <application> 안에 다음 한 줄을 넣고 다시 빌드하세요.\n${DARK_META_SNIPPET}\n스튜디오에서는 테마 정보의 스타일을 “다크”로 두면 자동으로 들어가요.`,
  },
  {
    match: /^android-theme-style-legacy-name$/,
    problem: '다크 테마 설정이 예전 이름으로 들어 있어 최신 카카오톡이 알아보지 못해요.',
    fix: `AndroidManifest.xml의 다크 설정을 다음으로 바꾸세요.\n${DARK_META_SNIPPET}`,
  },
  {
    match: /^(ios-style|style-mode)-dark-background$/,
    problem: '배경이 어두운데 테마 스타일이 “라이트”라서, 시계·배터리 같은 시스템 글자가 어둡게 나와 잘 안 보여요.',
    fix: 'iOS는 KakaoTalkTheme.css의 -kakaotalk-theme-style 값을 dark로, Android는 다크 테마 설정(meta-data)을 넣으세요. 스튜디오에서는 자동 수정 버튼으로 바로 고칠 수 있어요.',
  },
  {
    match: /^(ios-style|style-mode)-light-background$/,
    problem: '배경이 밝은데 테마 스타일이 “다크”라서, 시계·배터리 같은 시스템 글자가 흰색으로 나와 잘 안 보여요.',
    fix: 'iOS는 -kakaotalk-theme-style 값을 light로 바꾸고, Android는 다크 테마 설정(meta-data)을 빼세요. 스튜디오에서는 자동 수정 버튼으로 바로 고칠 수 있어요.',
  },
  {
    match: /^(ios-sample-id|meta-sample-id-collision|meta-preset-id-reused|archive-preset-id-reused)$/,
    problem:
      '가이드 샘플(또는 스튜디오 프리셋) 테마의 테마 ID를 그대로 쓰고 있어요. 카카오톡은 ID가 같으면 같은 테마로 보고 덮어써서, 같은 샘플로 만든 다른 테마를 받으면 기존 테마가 사라지고 이름·제작자도 바뀌어 보여요.',
    fix: '테마 ID를 겹치지 않는 값(예: com.kakao.talk.theme.내영문이름테마이름)으로 바꿔 다시 배포하세요. iOS는 -kakaotalk-theme-id, Android는 패키지 이름(applicationId)이에요.',
  },
  {
    match: /^(meta|archive)-published-id-collision$/,
    problem: '테마 ID가 갤러리에 이미 있는 다른 테마와 같아요. 두 테마를 같이 쓰면 한쪽이 다른 쪽을 덮어써요.',
    fix: '테마 ID를 겹치지 않는 값으로 바꿔 다시 배포하세요.',
  },
  {
    match: /^android-tab-now-missing$/,
    problem: '3번째 탭 아이콘이 예전(25.7 이하) 이름으로만 들어 있어서, 최신 카카오톡에서는 3번째 탭만 기본 아이콘으로 나와요.',
    fix: '같은 그림을 theme_maintab_ico_now_image.png / theme_maintab_ico_now_focused_image.png 이름으로도 넣으세요. 스튜디오로 내보내면 두 이름이 모두 들어가요.',
  },
  {
    match: /^android-tab-openchat-legacy-missing$/,
    problem: '3번째 탭 아이콘이 최신 이름으로만 들어 있어서, 카카오톡 25.7 이하에서는 3번째 탭이 기본 아이콘으로 나와요. 최신 버전에서는 정상이에요.',
    fix: '예전 버전도 지원하려면 같은 그림을 theme_maintab_ico_openchat_image.png / theme_maintab_ico_openchat_focused_image.png 이름으로도 넣으세요.',
  },
  {
    match: /^android-tabbar-image-unsupported$/,
    problem: '카카오톡 26.9부터 Android 하단 탭바에는 이미지를 쓸 수 없고 색만 나와요. 탭바 이미지가 안 보이는 건 정상이에요.',
    fix: '탭바 배경은 theme_navigationbar_background_color 색으로 지정하세요.',
  },
  {
    match: /^ios-nested-root$/,
    problem: '.ktheme 파일 안에 폴더가 한 겹 더 들어가 있어서 카카오톡이 테마 파일을 찾지 못해요.',
    fix: 'KakaoTalkTheme.css와 Images 폴더를 직접 골라 압축하세요(폴더째 압축하지 않기).',
  },
  {
    match: /^(archive-invalid-zip|archive-unknown-format)$/,
    problem: '카카오톡 테마 형식(.ktheme 또는 테마 앱)이 아니거나 파일이 손상되었어요.',
    fix: '테마를 다시 내보내거나 다시 내려받으세요.',
  },
  {
    match: /^ios-(missing-manifest|missing-images-dir|manifest-missing-)/,
    problem: '테마에 꼭 필요한 파일이나 설정 항목이 빠져서 카카오톡이 테마로 알아보지 못해요.',
    fix: 'KakaoTalkTheme.css, Images 폴더, 테마 정보 항목(이름·ID·버전)이 모두 있는지 확인하세요.',
  },
  {
    match: /^ios-css-syntax-/,
    problem: '테마 설정 파일(KakaoTalkTheme.css)에 문법 오류가 있어서 일부 또는 전체 설정이 적용되지 않아요.',
    fix: '아래 진단 결과에 나온 줄의 괄호·세미콜론·따옴표를 고치세요.',
  },
  {
    match: /^android-(theme-filter-missing|theme-action-legacy|theme-permission-missing|exported-missing|missing-manifest|manifest-xml-err)/,
    problem: 'Android 테마 앱 설정(AndroidManifest.xml)에 카카오톡이 테마를 찾는 데 필요한 항목이 없거나 예전 방식이라, 사용자 테마 목록에 나타나지 않아요.',
    fix: '가이드 26.9.0 기준으로 다음 항목을 넣으세요.\n- intent-filter action: com.kakao.talk.theme.action.MAIN\n- <uses-permission android:name="com.kakao.talk.v2.theme" />\n- <queries><package android:name="com.kakao.talk" /></queries>\n- 테마 Activity의 android:exported="true"\n스튜디오로 내보낸 Android 프로젝트에는 모두 들어 있어요.',
  },
  {
    match: /^apk-/,
    problem: '설치 파일(APK)이 테마 앱으로 인식되는 조건(서명, 테마 설정 등)을 갖추지 못했어요.',
    fix: '서명된 APK로 다시 빌드하고, AndroidManifest.xml의 테마 설정을 가이드 26.9.0 기준으로 확인하세요.',
  },
  {
    match: /^meta-(empty-id|invalid-id|empty-name)$/,
    problem: '테마 이름이나 테마 ID가 비어 있거나 형식에 맞지 않아요.',
    fix: '테마 이름과 테마 ID(예: com.kakao.talk.theme.내영문이름테마이름)를 채우세요.',
  },
  {
    match: /^ios-bubble-cap-/,
    problem: '말풍선이 늘어나는 기준점이 말풍선 그림(모서리·장식)을 지나가서, 글이 길거나 여러 줄이면 모양이 깨져요.',
    fix: 'KakaoTalkTheme.css의 -ios-background-image 뒤 두 숫자(가로·세로 기준점)를 그림이 없는 평평한 부분으로 옮기세요.',
  },
  {
    match: /^ios-edgeinsets-|^bubble-insets-range$/,
    problem: '말풍선 안 글자 여백이 말풍선 이미지와 맞지 않아서 글자가 밖으로 나가거나 한쪽으로 치우쳐요.',
    fix: '-ios-title-edgeinsets(위 왼쪽 아래 오른쪽) 값을 말풍선 이미지 크기 안으로 줄이세요.',
  },
  {
    match: /^(android-bad-9patch-|apk-uncompiled-9patch-)/,
    problem: 'Android 말풍선 이미지(.9.png)의 늘어나는 영역 표시가 잘못되어 말풍선이 이상하게 늘어나요.',
    fix: '.9.png 테두리 1px 검은 선(늘어나는 영역·글자 영역)을 다시 그리세요. 스튜디오로 내보내면 자동으로 그려져요.',
  },
  {
    match: /^(contrast-|ios-contrast-)/,
    problem: '글자색과 배경색이 너무 비슷해서 글자가 잘 안 보여요(누르고 있을 때의 색 포함).',
    fix: '진단 결과에 나온 항목의 글자색이나 배경색을 더 밝게·어둡게 바꾸세요. 스튜디오로 불러오면 추천 색으로 자동 수정할 수 있어요.',
  },
  {
    match: /^(ios-)?state-/,
    problem: '누르거나 선택했을 때의 색이 평소 색과 거의 같아서, 눌렀는지·선택됐는지 알아보기 어려워요.',
    fix: '선택(누름) 상태 색을 평소 색보다 눈에 띄게 진하거나 밝게 바꾸세요. 스튜디오 미리보기의 “선택 상태” 버튼으로 확인할 수 있어요.',
  },
  {
    match: /^(ios-bad-hex-|android-bad-color-|color-hex-)/,
    problem: '색 값의 형식이 잘못되어 그 색이 적용되지 않고 기본 색으로 나와요.',
    fix: '색 값을 #RRGGBB(Android는 #RRGGBB 또는 #AARRGGBB) 형식으로 고치세요.',
  },
  {
    match: /^android-alpha-order-/,
    problem: '색 값의 투명도 순서가 Android 방식과 달라 의도와 다른 색으로 보일 수 있어요.',
    fix: 'Android colors.xml은 #AARRGGBB(투명도가 앞) 순서예요.',
  },
  {
    match: /^android-missing-color-/,
    problem: '일부 화면의 색 설정이 빠져서 그 화면은 카카오톡 기본 색으로 나와요.',
    fix: '진단 결과에 나온 colors.xml 색 키를 추가하세요.',
  },
  {
    match: /^ios-(dangling-ref|missing-req|corrupt-png)-/,
    problem: '테마 설정이 가리키는 이미지 파일이 없거나 손상되어 그 이미지가 나오지 않아요.',
    fix: '진단 결과에 나온 이미지를 Images 폴더에 @2x/@3x 이름으로 넣으세요.',
  },
  {
    match: /^ios-(retina-pair|retina-ratio|dim-mismatch)-/,
    problem: '이미지의 @2x/@3x 크기가 맞지 않아 기기에 따라 흐리거나 크기가 달라 보여요.',
    fix: '@3x 이미지를 @2x의 1.5배 크기로 맞추세요.',
  },
  {
    match: /^(ios-bg-image-property|ios-bg-precedence|precedence-)/,
    problem: '배경색과 배경 이미지가 함께 지정되어 있어 의도한 쪽이 안 보일 수 있어요.',
    fix: '배경 이미지가 있으면 이미지가 먼저 적용돼요. 진단 결과에 나온 영역의 설정을 확인하세요.',
  },
  {
    match: /^ios-large-asset-/,
    problem: '이미지 파일이 너무 커서 테마를 받거나 적용하는 데 오래 걸리거나 실패할 수 있어요.',
    fix: '이미지를 규격 크기로 줄이거나 압축하세요.',
  },
];

export interface FoundProblem {
  issue: ValidationIssue;
  problem: string;
  fix: string;
}

export interface TroubleshootResult {
  symptom?: ThemeSymptom;
  problems: FoundProblem[];
  compatNotes: VersionCompatNote[];
  /** Plain text a theme user can send to the theme maker. */
  shareText: string;
}

function templateFor(issue: ValidationIssue): ProblemTemplate {
  return (
    PROBLEM_TEMPLATES.find((t) => t.match.test(issue.id)) ?? {
      match: /.*/,
      problem: issue.title,
      fix: issue.detail,
    }
  );
}

function platformOf(report: ValidationReport): 'ios' | 'android' | 'all' {
  if (report.kind === 'ios-ktheme') return 'ios';
  if (report.kind === 'android-project' || report.kind === 'android-apk') return 'android';
  return 'all';
}

/**
 * Problems in the file that can cause the symptom (all errors and warnings when no symptom is
 * picked), one entry per kind of problem, plus the version notes that apply.
 */
export function troubleshootReport(
  report: ValidationReport,
  symptomId?: SymptomId,
  appVersion = '',
): TroubleshootResult {
  const symptom = THEME_SYMPTOMS.find((s) => s.id === symptomId);
  const relevant = report.issues.filter((i) =>
    symptom ? symptom.matchers.some((m) => m.test(i.id)) : i.severity !== 'info',
  );
  const rank = { error: 0, warning: 1, info: 2 } as const;
  relevant.sort((a, b) => rank[a.severity] - rank[b.severity]);

  // Ten contrast warnings are one problem to explain.
  const seen = new Set<ProblemTemplate | string>();
  const problems: FoundProblem[] = [];
  for (const issue of relevant) {
    const t = templateFor(issue);
    // Untemplated issues: the same title from several files is still one problem.
    const key = t.match.source === '.*' ? issue.title.replace(/[\d.:]+/g, '#') : t;
    if (seen.has(key)) continue;
    seen.add(key);
    problems.push({ issue, problem: t.problem, fix: t.fix });
  }

  const versioned = compatNotesFor(appVersion, platformOf(report));
  const compatNotes = symptom
    ? VERSION_COMPAT_NOTES.filter((n) => symptom.compatNoteIds.includes(n.id) && versioned.includes(n))
    : [];

  return { symptom, problems, compatNotes, shareText: buildShareText(report, symptom, problems, compatNotes) };
}

function buildShareText(
  report: ValidationReport,
  symptom: ThemeSymptom | undefined,
  problems: FoundProblem[],
  compatNotes: VersionCompatNote[],
): string {
  const name = report.detectedMeta?.name ? `‘${report.detectedMeta.name}’` : '이';
  const lines: string[] = [];
  if (symptom) lines.push(`증상: ${symptom.label}`, '');
  if (problems.length === 0) {
    lines.push(`${name} 테마 파일을 검사했는데 이 증상과 관련된 문제는 없었어요.`);
    if (symptom) lines.push(symptom.whenFileIsFine);
  } else {
    lines.push(`${name} 테마 파일을 검사해 보니 다음 문제가 있었어요.`);
    problems.forEach((p, i) => {
      lines.push('', `${i + 1}. ${p.problem}`, `   고치는 방법: ${p.fix.replace(/\n/g, '\n   ')}`);
    });
  }
  if (compatNotes.length > 0) {
    lines.push('', '카카오톡 버전에 따라 이렇게 동작해요.');
    for (const n of compatNotes) {
      const range = compatRangeLabel(n);
      lines.push(`- ${n.area}${range ? ` (${range})` : ''}: ${n.detail}`);
    }
  }
  lines.push('', '— KakaoTalk Theme Studio 파일 검증기로 확인');
  return lines.join('\n');
}
