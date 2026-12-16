/**
 * KakaoTalk app-version notes that change how user themes behave.
 * Sources: official user-theme guide 26.9.0 (Figma) and behaviour observed in the app.
 * Versions marked `approx` are not from an official changelog.
 */
export type CompatPlatform = 'ios' | 'android' | 'both';
/** guide = official guide; observed = behaviour seen in the app, no official changelog. */
export type CompatSource = 'guide' | 'observed';

export interface VersionCompatNote {
  id: string;
  platform: CompatPlatform;
  /** First KakaoTalk version the note applies to (inclusive). */
  since?: string;
  /** Last KakaoTalk version the note applies to (inclusive). */
  until?: string;
  /** The boundary version is approximate, not from an official changelog. */
  approx?: boolean;
  area: string;
  summary: string;
  detail: string;
  source: CompatSource;
}

export const VERSION_COMPAT_NOTES: VersionCompatNote[] = [
  {
    id: 'android-tab3-openchat-name',
    platform: 'android',
    until: '25.7.99',
    approx: true,
    area: '3번째 탭(지금 탭) 아이콘',
    summary: '이름이 theme_maintab_ico_openchat_*',
    detail:
      'theme_maintab_ico_openchat_image.png / theme_maintab_ico_openchat_focused_image.png를 읽습니다. 최신 가이드 이름(now)만 넣은 테마는 3번째 탭만 기본 아이콘으로 나옵니다.',
    source: 'observed',
  },
  {
    id: 'android-tab3-now-name',
    platform: 'android',
    since: '25.8.0',
    approx: true,
    area: '3번째 탭(지금 탭) 아이콘',
    summary: '이름이 theme_maintab_ico_now_* (지금 탭)',
    detail:
      'theme_maintab_ico_now_image.png / theme_maintab_ico_now_focused_image.png를 읽습니다. 예전 샘플(openchat 이름)로 만든 테마는 3번째 탭만 기본 아이콘으로 나옵니다.',
    source: 'observed',
  },
  {
    id: 'ios-tab3-file-name',
    platform: 'ios',
    area: '3번째 탭(지금 탭) 아이콘',
    summary: 'CSS가 가리키는 파일 이름을 그대로 사용',
    detail:
      "iOS는 TabBarStyle-Main의 -ios-openchats-normal-icon-image가 가리키는 파일을 읽으므로 파일 이름(maintabIcoNow / maintabIcoOpenChats)과 관계없이 동작합니다. 가이드 26.9.0 이름은 maintabIcoNow.png입니다.",
    source: 'guide',
  },
  {
    id: 'both-input-bar-2650',
    platform: 'both',
    since: '26.5.0',
    area: '대화방 입력바',
    summary: '입력창 모양 변경',
    detail: '가이드 26.5.0부터 입력바 안의 입력창 영역 구분이 바뀌었습니다. 입력바 배경·글자 색은 입력 전/후 두 상태로 확인하세요.',
    source: 'guide',
  },
  {
    id: 'android-bg-image-tabs',
    platform: 'android',
    since: '26.6.0',
    area: '메인 배경 이미지',
    summary: 'theme_background_image는 친구·채팅 탭에만',
    detail: '배경 이미지는 친구·채팅 탭에만 나오고, 웹 화면으로 된 탭(더보기·쇼핑 등)에는 배경색만 나옵니다.',
    source: 'observed',
  },
  {
    id: 'both-shopping-header',
    platform: 'both',
    since: '26.8.0',
    area: '쇼핑 탭 상단',
    summary: '사용자 테마 미지원',
    detail: '쇼핑 탭 상단은 카카오 공식 테마 색상만 지원합니다. 사용자 테마로는 바꿀 수 없습니다.',
    source: 'observed',
  },
  {
    id: 'android-tabbar-image-removed',
    platform: 'android',
    since: '26.9.0',
    area: '하단 탭바 배경',
    summary: '탭바 이미지(theme_maintab_cell_image) 미지원',
    detail:
      '하단 탭바에는 이미지를 쓸 수 없고 theme_navigationbar_background_color 색만 적용됩니다. 예전 샘플의 theme_maintab_cell_image.9.png는 무시됩니다.',
    source: 'observed',
  },
  {
    id: 'android-manifest-2690',
    platform: 'android',
    since: '26.9.0',
    area: 'AndroidManifest.xml',
    summary: '테마 인식 action·permission 변경',
    detail:
      'intent-filter action은 com.kakao.talk.theme.action.MAIN, <uses-permission android:name="com.kakao.talk.v2.theme" />와 <queries><package android:name="com.kakao.talk" /></queries>가 필요합니다. 빠지면 사용자 테마 목록에 안 보일 수 있습니다.',
    source: 'guide',
  },
  {
    id: 'android-dark-style',
    platform: 'android',
    area: '상단 상태바(시계) 색',
    summary: '다크 테마는 theme_style meta-data 필수',
    detail:
      'AndroidManifest.xml <application> 안에 <meta-data android:name="com.kakao.talk.theme_style" android:value="dark" />가 없으면 어두운 배경에서도 시계·배터리 아이콘이 검은색으로 나옵니다(대화방 안은 흰색).',
    source: 'guide',
  },
  {
    id: 'ios-liquid-glass',
    platform: 'ios',
    since: '26.8.4',
    approx: true,
    area: '대화방 상단과 입력창',
    summary: 'iOS 26 리퀴드 글래스와 입력 글자 대비',
    detail: '상단과 입력창 뒤의 그림이 흐려지고, 입력창에는 테마에 지정한 배경색 대신 대화방 배경이 비칠 수 있습니다. 스튜디오에서 iOS 26 리퀴드 글래스를 켜고 끄면서 입력 전후의 글자색을 확인하세요.',
    source: 'observed',
  },
  {
    id: 'both-bubble-spacing-2512',
    platform: 'both',
    since: '25.12.0',
    approx: true,
    area: '말풍선 간격',
    summary: '말풍선 상하 간격이 넓어짐',
    detail: '25년 12월 대규모 업데이트 이후 기존 테마의 말풍선 상하 간격이 넓어졌습니다. CSS로 조정하는 항목은 없습니다(앱 쪽 변경).',
    source: 'observed',
  },
];

/** Parses "26.5.2" / "v26.5.2" / "26.10.0.492" into comparable numbers; null if not a version. */
export function parseKakaoVersion(input: string): number[] | null {
  const m = /(\d+)\.(\d+)(?:\.(\d+))?/.exec(input.trim());
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3] ?? 0)];
}

export function compareKakaoVersions(a: number[], b: number[]): number {
  for (let i = 0; i < 3; i += 1) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

/** Whether a note applies to the given KakaoTalk version (notes without bounds always apply). */
export function noteAppliesTo(note: VersionCompatNote, version: number[]): boolean {
  const since = note.since ? parseKakaoVersion(note.since) : null;
  const until = note.until ? parseKakaoVersion(note.until) : null;
  if (since && compareKakaoVersions(version, since) < 0) return false;
  if (until && compareKakaoVersions(version, until) > 0) return false;
  return true;
}

export function compatNotesFor(
  versionInput: string,
  platform: 'ios' | 'android' | 'all' = 'all',
): VersionCompatNote[] {
  const version = parseKakaoVersion(versionInput);
  return VERSION_COMPAT_NOTES.filter(
    (n) =>
      (platform === 'all' || n.platform === 'both' || n.platform === platform) &&
      (!version || noteAppliesTo(n, version)),
  );
}

/** "26.5.0부터", "25.7.x까지" — human-readable range of a note, empty when unbounded. */
export function compatRangeLabel(note: VersionCompatNote): string {
  return [note.since ? `${note.since}부터` : '', note.until ? `${note.until.replace(/\.99$/, '.x')}까지` : '']
    .filter(Boolean)
    .join(' ');
}

/** Legacy (≤ 25.7.x) Android file base for the 3rd main tab, exported next to the guide name. */
export const ANDROID_LEGACY_TAB3_BASE = 'theme_maintab_ico_openchat';
