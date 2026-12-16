import { checkHeaderChipAndPushContrast } from './headerPushContrast';
import { checkInputContrast } from './inputContrast';
import { glassSamples, hasCompleteGlassSamples, sampleGlassBackdrop, type GlassSample } from './glassBackdrop';
import JSZip from 'jszip';
import {
  ANDROID_THEME_ACTION,
  LEGACY_ANDROID_THEME_ACTION,
  hasApkSigningBlockMagic,
  parseAndroidXml,
  parseBinaryAxml,
} from './androidParsers';
import {
  getContrastRatio,
  getDeltaE,
  getRelativeLuminance,
  isSuspiciousAndroidAlphaOrder,
  isValidCssHex,
  parseAndroidHex,
  parseCssHex,
  suggestAccessibleForeground,
  suggestDistinctState,
  type RgbaColor,
} from './colorUtils';
import { chatBackgroundImage, iosImageBase, parseKakaoCss } from './iosCssParser';
import { THEME_PRESETS } from './presets';
import { BUBBLE_SLOTS, isBubbleStretchSeamless } from './bubbleImage';
import { bytesToDataUrl, decodePngRgba, inspectNinePatchRgba, inspectPngBytes, samplePngCenterHex } from './pngUtils';
import {
  ANDROID_REQUIRED_COLOR_KEYS,
  ANDROID_REQUIRED_STRING_KEYS,
  IOS_IMAGE_SPECS,
  IOS_KNOWN_SELECTORS,
  IOS_REQUIRED_MANIFEST_KEYS,
  MAX_SINGLE_ASSET_BYTES,
  MAX_TOTAL_THEME_BYTES,
  RESERVED_SAMPLE_THEME_IDS,
} from './specProfiles';
import type {
  AssetSlotId,
  DetectedArchiveKind,
  InspectedAssetEntry,
  PreviewScreen,
  ThemeColors,
  ThemeProject,
  ValidationIssue,
  ValidationReport,
} from './types';

const THEME_ID_REGEX = /^com\.kakao\.talk\.theme\.[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)*$/;
const REVERSE_DNS_REGEX = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*){2,}$/;
const VERSION_REGEX = /^\d+\.\d+(\.\d+)?$/;

export function validateAndroidColorsXml(
  colorsXml: string,
  colorsPath: string,
  issues: ValidationIssue[],
  manifestDeclaresDark: boolean | null = null,
  manifestPath?: string,
) {
  let passedChecks = 0;
  const parsed = parseAndroidXml<{
    resources?: { color?: Array<{ '@_name'?: string; '#text'?: string }> | { '@_name'?: string; '#text'?: string } };
  }>(colorsXml);
  if (!parsed.valid) {
    issues.push({
      id: 'android-colors-xml-err',
      severity: 'error',
      category: 'syntax',
      title: 'colors.xml 문법 오류',
      detail: `${parsed.errorMessage ?? 'XML 문법 오류'}${parsed.errorLine ? ` (${parsed.errorLine}행)` : ''}`,
      location: colorsPath,
      platform: 'android',
    });
  } else {
    passedChecks += 1;
    const rawColors = parsed.data?.resources?.color;
    const colorList = Array.isArray(rawColors) ? rawColors : rawColors ? [rawColors] : [];
    const colorMap = new Map<string, string>();
    for (const item of colorList) {
      const name = item['@_name'];
      const val = String(item['#text'] ?? '').trim();
      if (!name) continue;
      colorMap.set(name, val);
      if (!parseAndroidHex(val) && !val.startsWith('@color/')) {
        issues.push({
          id: `android-bad-color-${name}`,
          severity: 'error',
          category: 'syntax',
          title: `잘못된 Android 색상 형식: ${name}`,
          detail: `'${val}'은 #RRGGBB 또는 #AARRGGBB 형식이 아닙니다.`,
          location: colorsPath,
          platform: 'android',
        });
      } else if (isSuspiciousAndroidAlphaOrder(val)) {
        issues.push({
          id: `android-alpha-order-${name}`,
          severity: 'warning',
          category: 'syntax',
          title: `알파 채널 순서 주의: ${name} (${val})`,
          detail: 'Android colors.xml은 웹 CSS(#RRGGBBAA)와 달리 #AARRGGBB 순서를 사용합니다.',
          location: colorsPath,
          platform: 'android',
        });
      }
    }

    const chatColor = (key: string) => {
      let value = colorMap.get('theme_chatroom_' + key);
      const seen = new Set<string>();
      while (value?.startsWith('@color/') && !seen.has(value)) {
        seen.add(value);
        value = colorMap.get(value.slice('@color/'.length));
      }
      if (!value || !parseAndroidHex(value)) return undefined;
      return value.length === 9 ? '#' + value.slice(3) + value.slice(1, 3) : value;
    };
    passedChecks += checkInputContrast({
      inputText: chatColor('input_text_color'),
      barText: chatColor('input_bar_color'),
      inputFieldBg: chatColor('input_field_color'),
      inputBarBg: chatColor('input_bar_background_color'),
      chatBg: chatColor('background_color'),
    }, issues, 'android');

    // Dark background without the dark-style meta-data → black status bar icons on dark tabs
    const bgRgb = parseAndroidHex(colorMap.get('theme_background_color') ?? '');
    if (bgRgb && manifestDeclaresDark === false && getRelativeLuminance(bgRgb) < DARK_BACKGROUND_LUMINANCE) {
      issues.push({
        id: 'android-dark-style-missing',
        severity: 'warning',
        category: 'metadata',
        title: '배경이 어두운데 다크 모드 meta-data가 없습니다',
        detail:
          '친구·채팅·더보기 탭 상단의 시계·배터리 아이콘이 검은색으로 나와 보이지 않습니다. AndroidManifest.xml의 <application> 안에 <meta-data android:name="com.kakao.talk.theme_style" android:value="dark" />를 넣으세요.',
        location: manifestPath ?? colorsPath,
        platform: 'android',
      });
    }

    for (const reqKey of ANDROID_REQUIRED_COLOR_KEYS) {
      if (!colorMap.has(reqKey)) {
        issues.push({
          id: `android-missing-color-${reqKey}`,
          severity: 'warning',
          category: 'metadata',
          title: `주요 색상 키 누락: ${reqKey}`,
          detail: '누락 시 카카오톡 기본 테마 색상으로 폴백됩니다.',
          location: colorsPath,
          platform: 'android',
        });
      }
    }
  }
  return passedChecks;
}

export interface ContrastCheckRule {
  id: string;
  label: string;
  fgKey: keyof ThemeColors;
  bgKey: keyof ThemeColors;
  minRatio: number;
  screen: PreviewScreen;
}

export const CONTRAST_RULES: ContrastCheckRule[] = [
  {
    id: 'contrast-header-text',
    label: '헤더 제목 ↔ 헤더 배경',
    fgKey: 'headerText',
    bgKey: 'headerBg',
    minRatio: 4.5,
    screen: 'friends',
  },
  {
    id: 'contrast-main-primary',
    label: '목록 이름 텍스트 ↔ 메인 배경',
    fgKey: 'primaryText',
    bgKey: 'mainBg',
    minRatio: 4.5,
    screen: 'friends',
  },
  {
    id: 'contrast-main-secondary',
    label: '상태메시지/미리보기 ↔ 메인 배경',
    fgKey: 'secondaryText',
    bgKey: 'mainBg',
    minRatio: 4.5,
    screen: 'chats',
  },
  {
    id: 'contrast-tab-selected',
    label: '선택된 탭 아이콘 ↔ 탭바 배경',
    fgKey: 'tabIconSelected',
    bgKey: 'tabBarBg',
    minRatio: 3.0,
    screen: 'friends',
  },
  {
    id: 'contrast-send-bubble',
    label: '내 말풍선 텍스트 ↔ 내 말풍선 배경',
    fgKey: 'sendBubbleText',
    bgKey: 'sendBubbleBg',
    minRatio: 4.5,
    screen: 'chatroom',
  },
  {
    id: 'contrast-receive-bubble',
    label: '상대 말풍선 텍스트 ↔ 상대 말풍선 배경',
    fgKey: 'receiveBubbleText',
    bgKey: 'receiveBubbleBg',
    minRatio: 4.5,
    screen: 'chatroom',
  },
  {
    id: 'contrast-send-bubble-pressed',
    label: '내 말풍선 텍스트 ↔ 누른 내 말풍선 배경',
    fgKey: 'sendBubbleText',
    bgKey: 'sendBubblePressedBg',
    minRatio: 4.5,
    screen: 'chatroom',
  },
  {
    id: 'contrast-receive-bubble-pressed',
    label: '상대 말풍선 텍스트 ↔ 누른 상대 말풍선 배경',
    fgKey: 'receiveBubbleText',
    bgKey: 'receiveBubblePressedBg',
    minRatio: 4.5,
    screen: 'chatroom',
  },
  {
    id: 'contrast-chat-date',
    label: '대화방 시간/날짜 ↔ 대화방 배경',
    fgKey: 'dateText',
    bgKey: 'chatBg',
    minRatio: 3.0,
    screen: 'chatroom',
  },
  {
    id: 'contrast-chat-unread',
    label: '안읽음 숫자 ↔ 대화방 배경',
    fgKey: 'unreadCountText',
    bgKey: 'chatBg',
    minRatio: 3.0,
    screen: 'chatroom',
  },
  {
    id: 'contrast-passcode-title',
    label: '암호 안내 문구 ↔ 암호 화면 배경',
    fgKey: 'passcodeTitleText',
    bgKey: 'passcodeBg',
    minRatio: 4.5,
    screen: 'passcode',
  },
];

/** Minimum CIE76 ΔE between a normal color and its pressed/selected color. */
export const STATE_MIN_DELTA_E = 8;

export interface StateDistinctRule {
  id: string;
  label: string;
  /** Normal (unselected) color */
  baseKey: keyof ThemeColors;
  /** Pressed / selected color that must stand apart from baseKey */
  stateKey: keyof ThemeColors;
  /** Foreground that must stay readable on the state color (used for the suggested fix) */
  keep?: { key: keyof ThemeColors; minRatio: number };
  /** The colors are unused when every one of these slots has a custom image */
  imageSlots?: AssetSlotId[];
  screen: PreviewScreen;
}

export const STATE_RULES: StateDistinctRule[] = [
  {
    id: 'state-send-pressed',
    label: '누른 내 말풍선',
    baseKey: 'sendBubbleBg',
    stateKey: 'sendBubblePressedBg',
    keep: { key: 'sendBubbleText', minRatio: 4.5 },
    screen: 'chatroom',
  },
  {
    id: 'state-receive-pressed',
    label: '누른 상대 말풍선',
    baseKey: 'receiveBubbleBg',
    stateKey: 'receiveBubblePressedBg',
    keep: { key: 'receiveBubbleText', minRatio: 4.5 },
    screen: 'chatroom',
  },
  {
    id: 'state-list-pressed',
    label: '누른 목록 항목',
    baseKey: 'mainBg',
    stateKey: 'pressedCellBg',
    keep: { key: 'primaryText', minRatio: 4.5 },
    screen: 'chats',
  },
  {
    id: 'state-tab-selected',
    label: '선택한 탭 아이콘',
    baseKey: 'tabIconNormal',
    stateKey: 'tabIconSelected',
    keep: { key: 'tabBarBg', minRatio: 3.0 },
    imageSlots: ['tabFriends', 'tabChats', 'tabOpenChats', 'tabShopping', 'tabMore'],
    screen: 'friends',
  },
  {
    id: 'state-passcode-bullet',
    label: '입력한 암호 도트',
    baseKey: 'passcodeBulletEmpty',
    stateKey: 'passcodeBulletFilled',
    imageSlots: ['passcodeBullet1', 'passcodeBullet2', 'passcodeBullet3', 'passcodeBullet4'],
    screen: 'passcode',
  },
];

function stateIssue(
  rule: { id: string; label: string; screen: PreviewScreen },
  deltaE: number,
  platform: ValidationIssue['platform'],
  extra: Partial<ValidationIssue> = {},
): ValidationIssue {
  return {
    id: rule.id,
    severity: 'warning',
    category: 'contrast',
    title: `${rule.label} 상태가 평소와 거의 구분되지 않습니다 (ΔE ${deltaE.toFixed(1)})`,
    detail: `기본색과 상태색의 차이를 Studio 권장 기준인 ΔE ${STATE_MIN_DELTA_E} 이상으로 조정하세요.`,
    platform,
    focusScreen: rule.screen,
    ...extra,
  };
}

function buildSummary(issues: ValidationIssue[], passedChecks: number) {
  return {
    errors: issues.filter((i) => i.severity === 'error').length,
    warnings: issues.filter((i) => i.severity === 'warning').length,
    infos: issues.filter((i) => i.severity === 'info').length,
    passedChecks,
  };
}

/** Short deterministic suffix so a suggested replacement ID differs from the colliding one. */
function themeIdSuffix(input: string): string {
  let h = 0;
  for (const ch of input) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h.toString(36).slice(0, 4);
}

function uniqueThemeIdFor(theme: ThemeProject): string {
  return `com.kakao.talk.theme.${sanitizeThemeSlug(theme.meta.name)}${themeIdSuffix(theme.meta.name + theme.meta.author)}`;
}

/** Below this main-background luminance the status bar needs light (dark-style) icons. */
const DARK_BACKGROUND_LUMINANCE = 0.18;
/** Above this, dark-style (light) status bar icons would vanish on the background. */
const LIGHT_BACKGROUND_LUMINANCE = 0.45;

export interface ThemeValidationOptions {
  /** Themes already published (e.g. the public gallery) — used to catch theme ID collisions. */
  knownThemes?: Array<{ themeId: string; name: string }>;
}

/**
 * Finds a theme that already uses this ID under a different name. Same ID = KakaoTalk treats
 * both as one theme, so installing one replaces the other.
 */
function findThemeIdCollision(
  themeId: string,
  name: string,
  knownThemes: ThemeValidationOptions['knownThemes'] = [],
): { source: 'preset' | 'published'; name: string } | null {
  const id = themeId.trim().toLowerCase();
  if (!id) return null;
  const sameName = (other: string) => other.trim() === name.trim();
  const preset = THEME_PRESETS.find((p) => p.project.meta.themeId.toLowerCase() === id);
  if (preset && !sameName(preset.project.meta.name)) {
    return { source: 'preset', name: preset.project.meta.name };
  }
  const published = knownThemes.find((t) => t.themeId.trim().toLowerCase() === id && !sameName(t.name));
  return published ? { source: 'published', name: published.name } : null;
}

/** Status-bar style vs. main background: 'dark-bg' = needs dark style, 'light-bg' = needs light style. */
function styleModeMismatch(mainBg: RgbaColor | null, isDarkStyle: boolean): 'dark-bg' | 'light-bg' | null {
  if (!mainBg) return null;
  const lum = getRelativeLuminance(mainBg);
  if (!isDarkStyle && lum < DARK_BACKGROUND_LUMINANCE) return 'dark-bg';
  if (isDarkStyle && lum > LIGHT_BACKGROUND_LUMINANCE) return 'light-bg';
  return null;
}

function sanitizeThemeSlug(input: string): string {
  const cleaned = input
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '')
    .replace(/^[0-9_]+/, '');
  return cleaned.length >= 3 ? cleaned : 'mycustomtheme';
}

/**
 * Validates the live ThemeProject inside the Studio editor.
 */
export function validateThemeProject(
  theme: ThemeProject,
  options: ThemeValidationOptions = {},
): ValidationReport {
  const issues: ValidationIssue[] = [];
  let passedChecks = 0;

  // 1. Metadata checks
  if (!theme.meta.name.trim()) {
    issues.push({
      id: 'meta-empty-name',
      severity: 'error',
      category: 'metadata',
      title: '테마 이름이 비어 있습니다',
      detail: 'iOS ManifestStyle과 Android strings.xml에 표시할 테마 이름을 입력하세요.',
      platform: 'both',
      focusMetaField: 'name',
    });
  } else {
    passedChecks += 1;
  }

  const themeId = theme.meta.themeId.trim();
  if (!themeId) {
    issues.push({
      id: 'meta-empty-id',
      severity: 'error',
      category: 'metadata',
      title: '고유 테마 ID가 비어 있습니다',
      detail: 'com.kakao.talk.theme.<영문소문자> 형식의 고유 ID가 필요합니다.',
      platform: 'both',
      focusMetaField: 'themeId',
      autoFix: {
        type: 'fix-theme-id',
        suggestedId: `com.kakao.talk.theme.${sanitizeThemeSlug(theme.meta.name)}`,
      },
    });
  } else if (!THEME_ID_REGEX.test(themeId)) {
    const isValidReverse = REVERSE_DNS_REGEX.test(themeId);
    issues.push({
      id: 'meta-invalid-id',
      severity: isValidReverse ? 'warning' : 'error',
      category: 'metadata',
      title: isValidReverse
        ? 'Android 권장 패키지 접두사(com.kakao.talk.theme.)와 다릅니다'
        : '테마 ID 형식이 올바르지 않습니다',
      detail: isValidReverse
        ? `현재 ID('${themeId}')는 iOS에서는 동작할 수 있으나 Android 테마 관례인 com.kakao.talk.theme.<이름> 형식을 권장합니다.`
        : `영문 소문자·숫자·밑줄만 사용한 reverse-DNS 형식(예: com.kakao.talk.theme.mytheme)이어야 합니다.`,
      platform: 'both',
      focusMetaField: 'themeId',
      autoFix: {
        type: 'fix-theme-id',
        suggestedId: `com.kakao.talk.theme.${sanitizeThemeSlug(themeId.split('.').pop() || theme.meta.name)}`,
      },
    });
  } else if (RESERVED_SAMPLE_THEME_IDS.has(themeId.toLowerCase())) {
    issues.push({
      id: 'meta-sample-id-collision',
      severity: 'warning',
      category: 'metadata',
      title: '카카오 공식 샘플 기본 ID와 충돌합니다',
      detail: `'${themeId}'는 공식 샘플 ID입니다. 기존 테마와 충돌하지 않도록 고유 이름으로 변경하세요.`,
      platform: 'both',
      focusMetaField: 'themeId',
      autoFix: {
        type: 'fix-theme-id',
        suggestedId: `com.kakao.talk.theme.${sanitizeThemeSlug(theme.meta.name)}custom`,
      },
    });
  } else {
    passedChecks += 1;
  }

  // Same theme ID = KakaoTalk treats it as the same theme and replaces the installed one
  // (CS: "새 테마를 받으면 기존 테마가 사라져요").
  if (themeId) {
    const collision = findThemeIdCollision(themeId, theme.meta.name, options.knownThemes);
    if (collision?.source === 'preset') {
      issues.push({
        id: 'meta-preset-id-reused',
        severity: 'warning',
        category: 'metadata',
        title: '시작한 프리셋의 테마 ID를 그대로 쓰고 있습니다',
        detail: `'${themeId}'는 '${collision.name}' 프리셋의 ID입니다. 같은 프리셋에서 만든 다른 테마와 ID가 같으면, 설치할 때 먼저 깔린 테마가 교체되어 사라집니다.`,
        platform: 'both',
        focusMetaField: 'themeId',
        autoFix: { type: 'fix-theme-id', suggestedId: uniqueThemeIdFor(theme) },
      });
    } else if (collision) {
      issues.push({
        id: 'meta-published-id-collision',
        severity: 'warning',
        category: 'metadata',
        title: '갤러리의 다른 테마와 테마 ID가 같습니다',
        detail: `'${collision.name}' 테마가 이미 '${themeId}'를 쓰고 있습니다. 두 테마를 함께 설치하면 나중에 설치한 테마가 기존 테마를 교체합니다.`,
        platform: 'both',
        focusMetaField: 'themeId',
        autoFix: { type: 'fix-theme-id', suggestedId: uniqueThemeIdFor(theme) },
      });
    } else {
      passedChecks += 1;
    }
  }

  // Android status bar icons follow the dark-style meta-data, not the background
  // (CS: "어두운 테마인데 상단 시계가 안 보여요").
  const styleMismatch = styleModeMismatch(parseCssHex(theme.colors.mainBg), theme.meta.styleMode === 'dark');
  if (styleMismatch === 'dark-bg') {
    issues.push({
      id: 'style-mode-dark-background',
      severity: 'warning',
      category: 'metadata',
      title: '배경은 어두운데 테마 스타일이 라이트입니다',
      detail: 'Android에서 친구·채팅·더보기 탭 상단의 시계·배터리 아이콘이 검은색으로 나와 보이지 않습니다. 스타일을 다크로 바꾸면 AndroidManifest.xml에 다크 모드 meta-data가 들어가 흰색으로 바뀝니다.',
      platform: 'both',
      focusMetaField: 'styleMode',
      autoFix: { type: 'fix-style-mode', suggestedMode: 'dark' },
    });
  } else if (styleMismatch === 'light-bg') {
    issues.push({
      id: 'style-mode-light-background',
      severity: 'warning',
      category: 'metadata',
      title: '배경은 밝은데 테마 스타일이 다크입니다',
      detail: 'Android 상단의 시계·배터리 아이콘이 흰색으로 나와 밝은 배경에서 보이지 않습니다. 스타일을 라이트로 바꾸세요.',
      platform: 'both',
      focusMetaField: 'styleMode',
      autoFix: { type: 'fix-style-mode', suggestedMode: 'light' },
    });
  } else {
    passedChecks += 1;
  }

  if (!VERSION_REGEX.test(theme.meta.version.trim())) {
    issues.push({
      id: 'meta-version-format',
      severity: 'warning',
      category: 'metadata',
      title: '버전 형식이 표준(예: 1.0.0)과 다릅니다',
      detail: `현재 값 '${theme.meta.version}' 대신 X.Y.Z 형식을 권장합니다.`,
      platform: 'both',
      focusMetaField: 'version',
      autoFix: { type: 'fix-version', suggestedVersion: '1.0.0' },
    });
  } else {
    passedChecks += 1;
  }

  if (/['"]/.test(theme.meta.name)) {
    issues.push({
      id: 'meta-quote-info',
      severity: 'info',
      category: 'metadata',
      title: '테마 이름에 따옴표가 포함되어 있습니다',
      detail: '내보내기 시 Android strings.xml과 iOS CSS에 자동 이스케이프 처리됩니다.',
      platform: 'android',
      focusMetaField: 'name',
    });
  }

  // 2. Color HEX syntax
  let invalidHexFound = false;
  for (const [key, val] of Object.entries(theme.colors) as Array<[keyof ThemeColors, string]>) {
    if (!isValidCssHex(val)) {
      invalidHexFound = true;
      issues.push({
        id: `color-hex-${key}`,
        severity: 'error',
        category: 'syntax',
        title: `잘못된 색상 코드: ${key}`,
        detail: `'${val}'은 유효한 HEX(#RRGGBB 또는 #RRGGBBAA) 형식이 아닙니다.`,
        focusColorKey: key,
      });
    }
  }
  if (!invalidHexFound) passedChecks += 1;

  // 3. Bubble insets & geometry sanity
  const { top, left, bottom, right } = theme.bubbles.insets;
  // Bubble images that carry their own text insets (imported themes) don't use the shared insets
  const sharedInsetsUnused = BUBBLE_SLOTS.every((slot) => theme.assets[slot]?.bubbleTextInsets);
  if (sharedInsetsUnused) {
    passedChecks += 1;
  } else if (top < 6 || left < 8 || bottom < 6 || right < 8 || top > 20 || left > 24) {
    issues.push({
      id: 'bubble-insets-range',
      severity: 'warning',
      category: 'assets',
      title: '말풍선 여백(Inset)이 권장 범위를 벗어났습니다',
      detail: '1x 기준 상하 6~16px, 좌우 8~20px 범위를 벗어나면 텍스트가 말풍선 밖으로 넘치거나 잘릴 수 있습니다.',
      platform: 'both',
      focusScreen: 'chatroom',
      autoFix: { type: 'fix-insets' },
    });
  } else {
    passedChecks += 1;
  }

  // Bubble vs chatroom background separation (prevents invisible receive/send bubbles on dark themes)
  for (const pair of [
    { key: 'sendBubbleBg' as const, label: '내 말풍선 배경' },
    { key: 'receiveBubbleBg' as const, label: '상대 말풍선 배경' },
  ]) {
    const sep = getContrastRatio(theme.colors[pair.key], theme.colors.chatBg);
    if (sep !== null && sep < 1.25) {
      issues.push({
        id: `contrast-bubble-sep-${pair.key}`,
        severity: 'warning',
        category: 'contrast',
        title: `${pair.label}이 대화방 배경과 거의 구분되지 않습니다 (${sep.toFixed(2)}:1)`,
        detail: '대화방 배경과 말풍선 배경의 명암비가 1.25:1 미만이면 말풍선 윤곽이 흐려집니다.',
        platform: 'both',
        focusScreen: 'chatroom',
        focusColorKey: pair.key,
      });
    } else if (sep !== null) {
      passedChecks += 1;
    }
  }

  // Pressed / selected states must differ visibly from the normal color
  for (const rule of STATE_RULES) {
    if (rule.imageSlots?.every((slot) => theme.assets[slot])) continue;
    const deltaE = getDeltaE(theme.colors[rule.baseKey], theme.colors[rule.stateKey]);
    if (deltaE === null) continue;
    if (deltaE < STATE_MIN_DELTA_E) {
      const suggested = suggestDistinctState(
        theme.colors[rule.baseKey],
        STATE_MIN_DELTA_E,
        rule.keep ? { fgHex: theme.colors[rule.keep.key], minRatio: rule.keep.minRatio } : undefined,
      );
      const issue = stateIssue(rule, deltaE, 'both', { focusColorKey: rule.stateKey });
      if (suggested) {
        issue.detail += ` 추천 색: ${suggested}`;
        issue.autoFix = { type: 'fix-color', key: rule.stateKey, suggestedColor: suggested };
      }
      issues.push(issue);
    } else {
      passedChecks += 1;
    }
  }

  // 4. Custom asset checks
  const iconAsset = theme.assets.themeIcon;
  if (iconAsset) {
    if (iconAsset.width !== 162 || iconAsset.height !== 162) {
      issues.push({
        id: 'asset-theme-icon-size',
        severity: 'warning',
        category: 'assets',
        title: '테마 아이콘 크기가 162×162px와 다릅니다',
        detail: `현재 ${iconAsset.width}×${iconAsset.height}px입니다. iOS commonIcoTheme.png 권장 크기는 162×162px 정사각형입니다.`,
        platform: 'ios',
        focusScreen: 'themes',
      });
    } else {
      passedChecks += 1;
    }
  } else {
    passedChecks += 1;
  }

  for (const asset of Object.values(theme.assets)) {
    if (!asset) continue;
    if (asset.byteSize > MAX_SINGLE_ASSET_BYTES) {
      issues.push({
        id: `asset-size-${asset.slot}`,
        severity: 'warning',
        category: 'assets',
        title: `이미지 용량이 큽니다 (${asset.fileName})`,
        detail: `${(asset.byteSize / 1024 / 1024).toFixed(2)}MB입니다. 모바일 테마 로딩 지연을 줄이려면 2MB 이하로 압축하세요.`,
      });
    }
  }

  if (theme.assets.chatBgImage) {
    if (!hasCompleteGlassSamples(theme.assets.chatBgImage)) {
      issues.push({
        id: 'ios-glass-missing-background', severity: 'warning', category: 'assets', platform: 'ios',
        title: '리퀴드 글래스 입력창의 배경 표본이 부족합니다',
        detail: '일부 배율에서 글자 대비를 확인할 수 없습니다. 대화방 배경을 8비트 비인터레이스 PNG로 다시 불러오세요.',
        focusScreen: 'chatroom',
      });
    }
    issues.push({
      id: 'precedence-chat-bg-image',
      severity: 'info',
      category: 'syntax',
      title: '대화방 배경 이미지가 배경색보다 우선 적용됩니다',
      detail:
        '카카오톡 규칙상 배경 이미지와 배경색이 함께 지정되면 이미지가 표시됩니다. 이미지 위 날짜/안읽음 텍스트 가독성을 확인하세요.',
      focusScreen: 'chatroom',
    });
  }
  if (theme.assets.mainBgImage) {
    issues.push({
      id: 'precedence-main-bg-image',
      severity: 'info',
      category: 'syntax',
      title: '메인 배경 이미지가 메인 배경색보다 우선 적용됩니다',
      detail: '친구/채팅 목록 글자와 배경 이미지 간 명암을 미리보기에서 확인하세요.',
      focusScreen: 'friends',
    });
  }
  if (theme.assets.passcodeBgImage) {
    issues.push({
      id: 'precedence-passcode-bg-image',
      severity: 'info',
      category: 'syntax',
      title: '암호 잠금화면 배경 이미지가 배경색보다 우선 적용됩니다',
      detail: '키패드 위쪽 안전 영역에 피사체와 안내 문구가 잘 보이는지 확인하세요.',
      focusScreen: 'passcode',
    });
  }
  if (theme.assets.splashImage) {
    issues.push({
      id: 'platform-splash-android-only',
      severity: 'info',
      category: 'assets',
      title: '스플래시 이미지는 Android 패키지에만 포함됩니다',
      detail: 'iOS .ktheme 규격은 시작 화면 이미지를 지원하지 않으므로 iOS 내보내기에서는 제외됩니다.',
      platform: 'android',
      focusScreen: 'splash',
    });
  }

  // 5. Contrast checks (WCAG 2.1)
  const iosInputContrast = {};
  passedChecks += checkInputContrast(theme.colors, issues, 'studio', theme.meta.styleMode, glassSamples(theme.assets.chatBgImage), iosInputContrast);
  passedChecks += checkHeaderChipAndPushContrast(
    {
      styleMode: theme.meta.styleMode,
      mainBg: theme.colors.mainBg,
      headerBg: theme.colors.headerBg,
      headerText: theme.colors.headerText,
      headerIcon: theme.colors.headerIcon,
      pushBg: theme.colors.headerBg,
    },
    issues,
    'studio',
  );
  for (const rule of CONTRAST_RULES) {
    const fg = theme.colors[rule.fgKey];
    const bg = theme.colors[rule.bgKey];
    const ratio = getContrastRatio(fg, bg);
    if (ratio === null) continue;
    if (ratio < rule.minRatio) {
      const suggested = suggestAccessibleForeground(fg, bg, rule.minRatio);
      issues.push({
        id: rule.id,
        severity: 'warning',
        category: 'contrast',
        title: `색상 대비 부족: ${rule.label} (${ratio.toFixed(2)}:1)`,
        detail: `WCAG 권장 기준(${rule.minRatio.toFixed(1)}:1) 미만입니다. 추천 전경색: ${suggested}`,
        platform: 'both',
        focusScreen: rule.screen,
        focusColorKey: rule.fgKey,
        autoFix: {
          type: 'fix-color',
          key: rule.fgKey,
          suggestedColor: suggested,
        },
      });
    } else {
      passedChecks += 1;
    }
  }

  return {
    kind: 'studio-project',
    iosInputContrast,
    sourceName: theme.meta.name || '현재 스튜디오 테마',
    checkedAt: new Date().toISOString(),
    summary: buildSummary(issues, passedChecks),
    detectedMeta: {
      name: theme.meta.name,
      themeId: theme.meta.themeId,
      version: theme.meta.version,
      author: theme.meta.author,
      styleMode: theme.meta.styleMode,
    },
    issues,
  };
}

/**
 * Optional browser RGBA decoder for .9.png 1px border inspection.
 */
async function decodePngRgbaInBrowser(
  bytes: Uint8Array,
): Promise<{ width: number; height: number; rgba: Uint8ClampedArray } | null> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return null;
  }
  const url = bytesToDataUrl(bytes, 'image/png');
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0);
        const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
        resolve({ width: canvas.width, height: canvas.height, rgba: data.data });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

function inferScaleTag(path: string): InspectedAssetEntry['scaleTag'] {
  if (path.includes('@3x.')) return '@3x';
  if (path.includes('@2x.')) return '@2x';
  if (path.includes('drawable-xxhdpi')) return 'xxhdpi';
  if (path.includes('drawable-xhdpi')) return 'xhdpi';
  return 'other';
}

/**
 * Universal client-side archive validator for .ktheme, Android Gradle project .zip, and compiled .apk.
 */
export async function validateArchiveBytes(
  fileName: string,
  bytes: Uint8Array,
  options: ThemeValidationOptions = {},
): Promise<ValidationReport> {
  const issues: ValidationIssue[] = [];
  let passedChecks = 0;

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(bytes);
  } catch {
    return {
      kind: 'unknown',
      sourceName: fileName,
      checkedAt: new Date().toISOString(),
      summary: { errors: 1, warnings: 0, infos: 0, passedChecks: 0 },
      totalBytes: bytes.byteLength,
      issues: [
        {
          id: 'archive-invalid-zip',
          severity: 'error',
          category: 'structure',
          title: '유효한 ZIP/패키지 파일이 아닙니다',
          detail: '.ktheme, Android 프로젝트 .zip, 또는 .apk 파일은 표준 ZIP 형식이어야 합니다.',
        },
      ],
    };
  }

  const allPaths = Object.keys(zip.files).filter((p) => !zip.files[p].dir);
  const junkFiles = allPaths.filter(
    (p) => p.startsWith('__MACOSX/') || p.endsWith('/.DS_Store') || p === '.DS_Store',
  );
  const cleanPaths = allPaths.filter((p) => !junkFiles.includes(p));

  if (junkFiles.length > 0) {
    issues.push({
      id: 'archive-macos-junk',
      severity: 'warning',
      category: 'structure',
      title: `불필요한 macOS 시스템 파일이 ${junkFiles.length}개 포함되어 있습니다`,
      detail: '__MACOSX 또는 .DS_Store 파일은 패키징 시 제외하는 것을 권장합니다.',
      location: junkFiles[0],
    });
  } else {
    passedChecks += 1;
  }

  if (bytes.byteLength > MAX_TOTAL_THEME_BYTES) {
    issues.push({
      id: 'archive-total-size',
      severity: 'warning',
      category: 'assets',
      title: `전체 패키지 용량이 큽니다 (${(bytes.byteLength / 1024 / 1024).toFixed(2)}MB)`,
      detail: '15MB를 넘으면 카카오톡 전송 및 테마 적용 속도가 느려질 수 있습니다.',
    });
  } else {
    passedChecks += 1;
  }

  // Detect archive kind
  const hasIosCss = cleanPaths.some((p) => /(^|\/)KakaoTalkTheme\.css$/.test(p));
  const hasResourcesArsc = cleanPaths.includes('resources.arsc');
  const hasRootManifest = cleanPaths.includes('AndroidManifest.xml');
  const hasAndroidSourceXml = cleanPaths.some(
    (p) =>
      p.endsWith('src/main/AndroidManifest.xml') ||
      p.endsWith('/values/colors.xml') ||
      p.endsWith('colors.xml'),
  );

  let kind: DetectedArchiveKind = 'unknown';
  if (hasIosCss) {
    kind = 'ios-ktheme';
  } else if (fileName.toLowerCase().endsWith('.apk') || (hasResourcesArsc && hasRootManifest)) {
    kind = 'android-apk';
  } else if (hasAndroidSourceXml) {
    kind = 'android-project';
  }

  const assets: InspectedAssetEntry[] = [];
  const detectedMeta: ValidationReport['detectedMeta'] = {};
  const iosInputContrast = kind === 'ios-ktheme' ? {} : undefined;

  if (kind === 'unknown') {
    issues.push({
      id: 'archive-unknown-format',
      severity: 'error',
      category: 'structure',
      title: '카카오톡 iOS 또는 Android 테마 구조를 판별할 수 없습니다',
      detail:
        'iOS는 KakaoTalkTheme.css + Images/, Android는 AndroidManifest.xml + colors.xml 또는 컴파일된 APK 구조가 필요합니다.',
    });
    return {
      kind,
      sourceName: fileName,
      checkedAt: new Date().toISOString(),
      summary: buildSummary(issues, passedChecks),
      fileCount: cleanPaths.length,
      totalBytes: bytes.byteLength,
      issues,
    };
  }

  // ===== iOS .ktheme Validation =====
  if (kind === 'ios-ktheme') {
    const cssPath = cleanPaths.find((p) => /(^|\/)KakaoTalkTheme\.css$/.test(p))!;
    const rootPrefix = cssPath === 'KakaoTalkTheme.css' ? '' : cssPath.replace('KakaoTalkTheme.css', '');

    if (rootPrefix !== '') {
      issues.push({
        id: 'ios-nested-root',
        severity: 'error',
        category: 'structure',
        title: 'ZIP 최상위에 불필요한 상위 폴더가 감싸져 있습니다',
        detail: `KakaoTalkTheme.css가 '${cssPath}'에 위치합니다. iOS 카카오톡은 ZIP 루트에 KakaoTalkTheme.css와 Images/가 바로 있어야 인식합니다.`,
        location: cssPath,
        platform: 'ios',
      });
    } else {
      passedChecks += 1;
    }

    const imagePaths = cleanPaths.filter((p) => p.startsWith(`${rootPrefix}Images/`));
    if (imagePaths.length === 0) {
      issues.push({
        id: 'ios-missing-images-dir',
        severity: 'error',
        category: 'structure',
        title: 'Images/ 폴더에 리소스 파일이 없습니다',
        detail: 'iOS .ktheme 패키지에는 commonIcoTheme.png 및 UI PNG 파일이 포함된 Images/ 폴더가 필요합니다.',
        platform: 'ios',
      });
    } else {
      passedChecks += 1;
    }

    // Parse KakaoTalkTheme.css
    const cssText = await zip.files[cssPath].async('string');
    const parsedCss = parseKakaoCss(cssText);

    if (parsedCss.errors.length === 0) {
      passedChecks += 1;
    } else {
      for (const err of parsedCss.errors) {
        issues.push({
          id: `ios-css-syntax-${err.line}-${err.column}`,
          severity: 'error',
          category: 'syntax',
          title: `CSS 문법 오류 (${err.line}행 ${err.column}열)`,
          detail: err.message,
          location: `${cssPath}:${err.line}`,
          platform: 'ios',
        });
      }
    }

    // ManifestStyle metadata
    const hasManifestBlock = parsedCss.blocks.some((b) => b.selector === 'ManifestStyle');
    if (!hasManifestBlock) {
      issues.push({
        id: 'ios-missing-manifest',
        severity: 'error',
        category: 'metadata',
        title: 'ManifestStyle 블록이 누락되었습니다',
        detail: 'KakaoTalkTheme.css 상단에 테마 이름·버전·ID를 선언하는 ManifestStyle 블록이 필요합니다.',
        location: cssPath,
        platform: 'ios',
      });
    } else {
      passedChecks += 1;
      detectedMeta.name = parsedCss.manifest['-kakaotalk-theme-name'];
      detectedMeta.version = parsedCss.manifest['-kakaotalk-theme-version'];
      detectedMeta.author = parsedCss.manifest['-kakaotalk-author-name'];
      detectedMeta.themeId =
        parsedCss.manifest['-kakaotalk-theme-id'] || parsedCss.manifest['-kakaotalk-id'];
      detectedMeta.styleMode = parsedCss.manifest['-kakaotalk-theme-style'];

      for (const reqKey of IOS_REQUIRED_MANIFEST_KEYS) {
        const value =
          reqKey === '-kakaotalk-theme-id'
            ? parsedCss.manifest['-kakaotalk-theme-id'] || parsedCss.manifest['-kakaotalk-id']
            : parsedCss.manifest[reqKey];
        if (!value) {
          issues.push({
            id: `ios-manifest-missing-${reqKey}`,
            severity: 'error',
            category: 'metadata',
            title: `ManifestStyle 필수 속성 누락: ${reqKey}`,
            detail: `KakaoTalkTheme.css의 ManifestStyle 블록에 ${reqKey} 값을 지정하세요.`,
            location: cssPath,
            platform: 'ios',
          });
        }
      }

      if (detectedMeta.themeId && RESERVED_SAMPLE_THEME_IDS.has(detectedMeta.themeId.toLowerCase())) {
        issues.push({
          id: 'ios-sample-id',
          severity: 'warning',
          category: 'metadata',
          title: '공식 샘플 기본 ID가 그대로 사용되었습니다',
          detail: `'${detectedMeta.themeId}'는 다른 테마와 충돌할 수 있습니다. 고유 ID로 변경하세요.`,
          location: cssPath,
          platform: 'ios',
        });
      }

      // Main background vs. -kakaotalk-theme-style (missing style = light)
      const mainBgDecl = parsedCss.blocks
        .find((b) => b.selector === 'MainViewStyle-Primary')
        ?.declarations.find((d) => d.property === 'background-color');
      const iosMismatch = styleModeMismatch(
        mainBgDecl ? parseCssHex(mainBgDecl.value) : null,
        (detectedMeta.styleMode ?? '').trim().replace(/['"]/g, '').toLowerCase() === 'dark',
      );
      if (iosMismatch) {
        issues.push({
          id: iosMismatch === 'dark-bg' ? 'ios-style-dark-background' : 'ios-style-light-background',
          severity: 'warning',
          category: 'metadata',
          title:
            iosMismatch === 'dark-bg'
              ? '메인 배경은 어두운데 테마 스타일이 다크가 아닙니다'
              : '메인 배경은 밝은데 테마 스타일이 다크입니다',
          detail:
            iosMismatch === 'dark-bg'
              ? `MainViewStyle-Primary 배경색(${mainBgDecl?.value})이 어두운데 ManifestStyle에 -kakaotalk-theme-style: 'dark'가 없습니다. 상단 상태바와 시스템 요소가 어두운 글자로 나와 잘 안 보일 수 있습니다.`
              : `MainViewStyle-Primary 배경색(${mainBgDecl?.value})이 밝은데 -kakaotalk-theme-style이 'dark'입니다. 상단 상태바 글자가 흰색으로 나와 안 보일 수 있습니다.`,
          location: cssPath,
          platform: 'ios',
        });
      } else if (mainBgDecl) {
        passedChecks += 1;
      }
    }

    const BG_IMAGE_SELECTORS = new Set([
      'BackgroundStyle-ChatRoom',
      'BackgroundStyle-Passcode',
      'MainViewStyle-Primary',
      'TabBarStyle-Main',
    ]);
    const BUBBLE_SELECTORS = new Set(['MessageCellStyle-Send', 'MessageCellStyle-Receive']);
    const BUBBLE_IMAGE_PROPS = new Set([
      '-ios-background-image',
      '-ios-selected-background-image',
      '-ios-group-background-image',
      '-ios-group-selected-background-image',
    ]);
    const bubbleCapDeclarations: Array<{
      selector: string;
      property: string;
      fileName: string;
      caps: number[];
      line: number;
    }> = [];

    // Selector/HEX validation & color+image precedence info
    for (const block of parsedCss.blocks) {
      if (!IOS_KNOWN_SELECTORS.has(block.selector)) {
        issues.push({
          id: `ios-unknown-selector-${block.selector}-${block.line}`,
          severity: 'info',
          category: 'syntax',
          title: `프로파일 외 셀렉터 감지: ${block.selector}`,
          detail: '신규 카카오톡 버전 전용 셀렉터이거나 오타일 수 있습니다. 의도한 셀렉터인지 확인하세요.',
          location: `${cssPath}:${block.line}`,
          platform: 'ios',
        });
      }
      const hasBgColor = block.declarations.some(
        (d) => d.property === 'background-color' || d.property === '-ios-background-color',
      );
      const hasBgImage = block.declarations.some(
        (d) => d.property === 'background-image' || d.property === '-ios-background-image',
      );
      if (hasBgColor && hasBgImage) {
        issues.push({
          id: `ios-bg-precedence-${block.selector}`,
          severity: 'info',
          category: 'syntax',
          title: `${block.selector}: 배경 이미지가 배경색보다 우선 적용됩니다`,
          detail: 'background-image와 background-color가 함께 선언되어 이미지가 표시됩니다.',
          location: `${cssPath}:${block.line}`,
          platform: 'ios',
        });
      }

      for (const decl of block.declarations) {
        // Real-device iOS rule: bare `background-image:` is ignored by KakaoTalk iOS — must be `-ios-background-image:`
        if (BG_IMAGE_SELECTORS.has(block.selector) && decl.property === 'background-image') {
          issues.push({
            id: `ios-bg-image-property-${block.selector}-${decl.line}`,
            severity: 'error',
            category: 'syntax',
            title: `${block.selector}: background-image 대신 -ios-background-image를 사용해야 합니다`,
            detail:
              'iOS 카카오톡은 일반 CSS background-image 속성을 무시하므로 배경 이미지가 표시되지 않습니다.',
            location: `${cssPath}:${decl.line}`,
            platform: 'ios',
          });
        }

        // Real-device iOS rule: bubble background-image MUST specify exact 2 cap coordinates (<capX>px <capY>px)
        if (BUBBLE_SELECTORS.has(block.selector) && BUBBLE_IMAGE_PROPS.has(decl.property)) {
          const imgMatch = /['"]([A-Za-z0-9_@.-]+\.png)['"]/.exec(decl.value);
          const trailing = imgMatch
            ? decl.value.slice(imgMatch.index + imgMatch[0].length).trim()
            : '';
          const pxNums = Array.from(trailing.matchAll(/(-?\d+(?:\.\d+)?)px/gi)).map((m) =>
            Number(m[1]),
          );
          if (pxNums.length !== 2) {
            issues.push({
              id: `ios-bubble-cap-count-${block.selector}-${decl.property}-${decl.line}`,
              severity: 'error',
              category: 'syntax',
              title: `${block.selector} ${decl.property}: 늘림 기준점(cap)은 2개 값(<X>px <Y>px)이어야 합니다`,
              detail: `현재 ${pxNums.length}개 값이 지정되어 있습니다('${decl.value}'). 4개 CSS 인셋 등을 넣으면 iOS에서 말풍선이 타원형으로 찌그러집니다.`,
              location: `${cssPath}:${decl.line}`,
              platform: 'ios',
            });
          } else if (imgMatch) {
            passedChecks += 1;
            bubbleCapDeclarations.push({
              selector: block.selector,
              property: decl.property,
              fileName: imgMatch[1],
              caps: pxNums,
              line: decl.line,
            });
          }
        }

        // Validate -ios-title-edgeinsets / -ios-group-title-edgeinsets
        if (
          BUBBLE_SELECTORS.has(block.selector) &&
          (decl.property === '-ios-title-edgeinsets' ||
            decl.property === '-ios-group-title-edgeinsets')
        ) {
          const pxNums = Array.from(decl.value.matchAll(/(-?\d+(?:\.\d+)?)px/gi)).map((m) =>
            Number(m[1]),
          );
          if (pxNums.length !== 4) {
            issues.push({
              id: `ios-edgeinsets-count-${block.selector}-${decl.property}-${decl.line}`,
              severity: 'error',
              category: 'syntax',
              title: `${decl.property}는 4개 px 값이어야 합니다`,
              detail: `현재 값 '${decl.value}'에서 ${pxNums.length}개만 감지되었습니다.`,
              location: `${cssPath}:${decl.line}`,
              platform: 'ios',
            });
          } else if (pxNums.some((n) => n < 6)) {
            issues.push({
              id: `ios-edgeinsets-clip-${block.selector}-${decl.property}-${decl.line}`,
              severity: 'warning',
              category: 'assets',
              title: `${block.selector} ${decl.property} 여백이 너무 작습니다`,
              detail: `6px 미만 여백(${decl.value})은 한글 텍스트나 링크가 말풍선 테두리 밖으로 넘칠 수 있습니다.`,
              location: `${cssPath}:${decl.line}`,
              platform: 'ios',
            });
          } else {
            passedChecks += 1;
          }
        }

        if (decl.property.endsWith('color') && decl.value.startsWith('#')) {
          if (!isValidCssHex(decl.value)) {
            issues.push({
              id: `ios-bad-hex-${decl.line}`,
              severity: 'error',
              category: 'syntax',
              title: `잘못된 색상 값 (${decl.property})`,
              detail: `'${decl.value}'는 올바른 HEX 코드가 아닙니다.`,
              location: `${cssPath}:${decl.line}`,
              platform: 'ios',
            });
          }
        }
      }
    }

    // Inspect PNG assets & @2x/@3x pairing
    const fileMap = new Map<string, InspectedAssetEntry>();
    const bubbleRawMap = new Map<string, Uint8Array>();
    const chatImage = chatBackgroundImage(parsedCss);
    const glassBackdrop: GlassSample[] = [];
    const retinaGroups = new Map<string, { x2?: InspectedAssetEntry; x3?: InspectedAssetEntry }>();

    for (const imgPath of imagePaths) {
      const raw = await zip.files[imgPath].async('uint8array');
      const relName = imgPath.slice(`${rootPrefix}Images/`.length);
      const pngInfo = inspectPngBytes(raw);
      const entry: InspectedAssetEntry = {
        path: relName,
        width: pngInfo.width,
        height: pngInfo.height,
        byteSize: raw.byteLength,
        isPng: pngInfo.isPng,
        isNinePatch: false,
        scaleTag: inferScaleTag(relName),
        previewDataUrl:
          pngInfo.isPng && raw.byteLength < 400_000 ? bytesToDataUrl(raw, 'image/png') : undefined,
      };
      assets.push(entry);
      fileMap.set(relName, entry);
      if (/^chatroomBubble/i.test(relName) && pngInfo.isPng) bubbleRawMap.set(relName, raw);
      if (chatImage && pngInfo.isPng && iosImageBase(relName) === chatImage.base) {
        const samples = await sampleGlassBackdrop(raw, relName);
        glassBackdrop.push(...samples);
        if (!samples.length) {
          issues.push({
            id: `ios-glass-unreadable-${relName}`, severity: 'warning', category: 'assets', platform: 'ios',
            title: '리퀴드 글래스 입력창 배경을 검사할 수 없습니다',
            detail: `${relName}을 8비트 비인터레이스 PNG로 내보낸 뒤 다시 검사하세요.`,
            location: imgPath, focusScreen: 'chatroom',
          });
        }
      }

      if (relName.toLowerCase().endsWith('.png') && !pngInfo.isPng) {
        issues.push({
          id: `ios-corrupt-png-${relName}`,
          severity: 'error',
          category: 'assets',
          title: `손상되었거나 PNG 형식이 아닌 파일: ${relName}`,
          detail: '확장자는 .png이지만 PNG 시그니처가 일치하지 않습니다.',
          location: imgPath,
          platform: 'ios',
        });
      }

      if (raw.byteLength > MAX_SINGLE_ASSET_BYTES) {
        issues.push({
          id: `ios-large-asset-${relName}`,
          severity: 'warning',
          category: 'assets',
          title: `대용량 에셋: ${relName} (${(raw.byteLength / 1024 / 1024).toFixed(2)}MB)`,
          detail: '단일 이미지 2MB 이하를 권장합니다.',
          location: imgPath,
          platform: 'ios',
        });
      }

      const scaleMatch = /^(.+)@(2x|3x)\.png$/i.exec(relName);
      if (scaleMatch) {
        const base = scaleMatch[1];
        const group = retinaGroups.get(base) ?? {};
        if (scaleMatch[2] === '2x') group.x2 = entry;
        else group.x3 = entry;
        retinaGroups.set(base, group);
      }
    }

    // Check required images & commonIcoTheme 162x162
    for (const spec of IOS_IMAGE_SPECS) {
      if (spec.exactOnly) {
        const exact = fileMap.get(`${spec.baseName}.png`);
        if (!exact && spec.required) {
          issues.push({
            id: `ios-missing-req-${spec.baseName}`,
            severity: 'error',
            category: 'assets',
            title: `필수 이미지 누락: ${spec.baseName}.png`,
            detail: `${spec.label} (${spec.width1x}×${spec.height1x}px) 파일이 Images/에 없습니다.`,
            platform: 'ios',
          });
        } else if (exact && (exact.width !== spec.width1x || exact.height !== spec.height1x)) {
          issues.push({
            id: `ios-dim-mismatch-${spec.baseName}`,
            severity: 'warning',
            category: 'assets',
            title: `${spec.baseName}.png 크기 권장값 불일치`,
            detail: `현재 ${exact.width}×${exact.height}px이며 권장 크기는 ${spec.width1x}×${spec.height1x}px입니다.`,
            location: `Images/${spec.baseName}.png`,
            platform: 'ios',
          });
        } else if (exact) {
          passedChecks += 1;
        }
      } else if (spec.required) {
        const hasAny =
          fileMap.has(`${spec.baseName}.png`) ||
          fileMap.has(`${spec.baseName}@2x.png`) ||
          fileMap.has(`${spec.baseName}@3x.png`);
        if (!hasAny) {
          issues.push({
            id: `ios-missing-req-${spec.baseName}`,
            severity: 'warning',
            category: 'assets',
            title: `권장 핵심 이미지 누락: ${spec.baseName}`,
            detail: `${spec.label}(@2x/@3x)이 없으면 기본 카카오톡 이미지로 대체됩니다.`,
            platform: 'ios',
          });
        } else {
          passedChecks += 1;
        }
      }
    }

    // Check @2x/@3x pairing & 2:3 pixel ratio
    for (const [base, pair] of retinaGroups.entries()) {
      if (!pair.x2 || !pair.x3) {
        issues.push({
          id: `ios-retina-pair-${base}`,
          severity: 'warning',
          category: 'assets',
          title: `Retina 페어 누락: ${base}`,
          detail: pair.x2
            ? `${base}@2x.png만 있고 @3x.png가 없습니다. 고해상도 iPhone에서 흐려질 수 있습니다.`
            : `${base}@3x.png만 있고 @2x.png가 없습니다.`,
          platform: 'ios',
        });
      } else if (pair.x2.width && pair.x3.width && pair.x2.height && pair.x3.height) {
        const expectedW = Math.round((pair.x2.width * 3) / 2);
        const expectedH = Math.round((pair.x2.height * 3) / 2);
        if (Math.abs(pair.x3.width - expectedW) > 2 || Math.abs(pair.x3.height - expectedH) > 2) {
          issues.push({
            id: `ios-retina-ratio-${base}`,
            severity: 'warning',
            category: 'assets',
            title: `@2x/@3x 해상도 비율 불일치: ${base}`,
            detail: `@2x(${pair.x2.width}×${pair.x2.height}) 대비 @3x(${pair.x3.width}×${pair.x3.height})가 2:3 비율(권장 ${expectedW}×${expectedH})과 다릅니다.`,
            platform: 'ios',
          });
        } else {
          passedChecks += 1;
        }
      }
    }

    // Cross-check bubble cap-insets against actual decoded PNG 1x dimensions (prevents oval corner stretching)
    // A cap is safe when the stretched 1px column/row matches its neighbors in the decoded image.
    // Falls back to the center-band rule when the PNG can't be decoded.
    const isCapStretchSafe = async (
      fileName: string,
      capX: number,
      capY: number,
      w1x: number,
      h1x: number,
    ): Promise<boolean> => {
      const base = fileName.replace(/(@2x|@3x)?\.png$/i, '');
      for (const [suffix, scale] of [['@3x', 3], ['@2x', 2], ['', 1]] as const) {
        const raw = bubbleRawMap.get(`${base}${suffix}.png`);
        if (!raw) continue;
        const png = await decodePngRgba(raw);
        if (png) return isBubbleStretchSeamless(png, capX * scale, capY * scale);
      }
      return capX >= w1x * 0.35 && capX <= w1x * 0.65 && capY >= h1x * 0.35 && capY <= h1x * 0.65;
    };
    for (const capDecl of bubbleCapDeclarations) {
      const base = capDecl.fileName.replace(/(@2x|@3x)?\.png$/i, '');
      const x3 = fileMap.get(`${base}@3x.png`);
      const x2 = fileMap.get(`${base}@2x.png`);
      const x1 = fileMap.get(`${base}.png`);
      let w1x: number | undefined;
      let h1x: number | undefined;
      if (x3?.width && x3?.height) {
        w1x = x3.width / 3;
        h1x = x3.height / 3;
      } else if (x2?.width && x2?.height) {
        w1x = x2.width / 2;
        h1x = x2.height / 2;
      } else if (x1?.width && x1?.height) {
        w1x = x1.width;
        h1x = x1.height;
      }
      if (!w1x || !h1x) continue;

      const [capX, capY] = capDecl.caps;
      if (capX <= 0 || capY <= 0 || capX >= w1x - 1 || capY >= h1x - 1) {
        issues.push({
          id: `ios-bubble-cap-oob-${capDecl.fileName}-${capDecl.line}`,
          severity: 'error',
          category: 'assets',
          title: `말풍선 늘림 기준점(cap)이 이미지 범위를 벗어났습니다: ${capDecl.fileName}`,
          detail: `지정값(${capX}px, ${capY}px)이 1x 이미지 크기(${w1x.toFixed(1)}×${h1x.toFixed(1)}pt)를 초과합니다.`,
          location: `${cssPath}:${capDecl.line}`,
          platform: 'ios',
        });
      } else if (!(await isCapStretchSafe(capDecl.fileName, capX, capY, w1x, h1x))) {
        issues.push({
          id: `ios-bubble-cap-corner-${capDecl.fileName}-${capDecl.line}`,
          severity: 'error',
          category: 'assets',
          title: `말풍선 늘림 기준점(cap)이 모서리 곡률 영역을 침범합니다: ${capDecl.fileName}`,
          detail: `지정값(${capX}px, ${capY}px)에서 늘어나는 1px 줄이 이웃 픽셀과 달라 말풍선이 찌그러지거나 그림이 늘어납니다. 모양이 고른 구간(단순 말풍선은 중앙 ${Math.round(w1x / 2)}px ${Math.round(h1x / 2)}px)을 지정하세요.`,
          location: `${cssPath}:${capDecl.line}`,
          platform: 'ios',
        });
      } else {
        passedChecks += 1;
      }
    }

    if (chatImage && !glassBackdrop.length && !issues.some(i => i.id.startsWith('ios-glass-unreadable-'))) {
      issues.push({
        id: 'ios-glass-missing-background', severity: 'warning', category: 'assets', platform: 'ios',
        title: '리퀴드 글래스 입력창의 배경 표본이 없습니다',
        detail: '대화방의 -ios-background-image에 지정한 PNG 파일을 Images 폴더에서 확인하세요.',
        location: `${cssPath}:${chatImage.line}`, focusScreen: 'chatroom',
      });
    }

    // Check CSS dangling image references
    const pngBases = new Set([...fileMap.keys()].filter(name => /\.png$/i.test(name)).map(iosImageBase));
    for (const ref of parsedCss.referencedImages) {
      if (!pngBases.has(iosImageBase(ref.fileName))) {
        issues.push({
          id: `ios-dangling-ref-${ref.fileName}-${ref.line}`,
          severity: 'error',
          category: 'assets',
          title: `CSS에서 참조한 이미지가 없습니다: ${ref.fileName}`,
          detail: `${ref.selector} (${ref.line}행)에서 참조했지만 Images/에서 찾을 수 없습니다.`,
          location: `${cssPath}:${ref.line}`,
          platform: 'ios',
        });
      }
    }

    // Check key WCAG contrast pairs parsed from CSS
    const getBlockHex = (sel: string, prop: string) =>
      parsedCss.blocks
        .find((b) => b.selector === sel)
        ?.declarations.find((d) => d.property === prop)?.value;

    const manifestStyle = parsedCss.manifest['-kakaotalk-theme-style'];
    const iosStyleMode = manifestStyle === 'dark' || manifestStyle === 'light' ? manifestStyle : undefined;
    const input = (prop: string) => getBlockHex('InputBarStyle-Chat', prop);
    passedChecks += checkInputContrast({
      inputText: input('-ios-input-field-text-color'),
      inputAccent: input('-ios-button-text-color'),
      inputFieldBg: input('-ios-input-field-background-color'),
      inputBarBg: input('background-color'),
      chatBg: getBlockHex('BackgroundStyle-ChatRoom', 'background-color'),
    }, issues, 'ios', iosStyleMode, glassBackdrop, iosInputContrast);

    passedChecks += checkHeaderChipAndPushContrast(
      {
        styleMode: iosStyleMode,
        mainBg:
          getBlockHex('MainViewStyle-Primary', 'background-color') ??
          getBlockHex('MainViewStyle-Primary', '-ios-background-color'),
        headerBg: getBlockHex('HeaderStyle-Main', 'background-color'),
        headerText:
          getBlockHex('HeaderStyle-Main', '-ios-text-color') ??
          getBlockHex('HeaderStyle-Main', '-ios-title-color'),
        headerIcon: getBlockHex('HeaderStyle-Main', '-ios-icon-color'),
        chipText: getBlockHex('HeaderStyle-Main', '-ios-tab-text-color'),
        pushBg: getBlockHex('BackgroundStyle-MessageNotificationBar', 'background-color'),
        pushNameText: getBlockHex('LabelStyle-MessageNotificationBarName', '-ios-text-color'),
        pushMessageText: getBlockHex('LabelStyle-MessageNotificationBarMessage', '-ios-text-color'),
      },
      issues,
      'ios',
      cssPath,
    );

    // A group or @2x variant can differ even when the first @3x bubble passes.
    for (const side of ['Send', 'Receive'] as const) {
      const block = `MessageCellStyle-${side}`;
      const text = getBlockHex(block, '-ios-selected-text-color') ?? getBlockHex(block, '-ios-text-color');
      const label = side === 'Send' ? '누른 내 말풍선' : '누른 상대 말풍선';
      for (const variant of ['01', '02']) {
        const base = `${rootPrefix}Images/chatroomBubble${side}${variant}`;
        for (const suffix of ['@3x', '@2x', '']) {
          const normal = zip.files[`${base}${suffix}.png`];
          const location = `${base}Selected${suffix}.png`;
          const selected = zip.files[location];
          if (!normal || !selected) continue;
          const normalHex = await samplePngCenterHex(await normal.async('uint8array'));
          const selectedHex = await samplePngCenterHex(await selected.async('uint8array'));
          if (!normalHex || !selectedHex) continue;
          const id = `${side.toLowerCase()}-${variant}${suffix}`;
          const deltaE = getDeltaE(normalHex, selectedHex);
          if (deltaE !== null && deltaE < STATE_MIN_DELTA_E) {
            issues.push(stateIssue({ id: `ios-state-${id}`, label, screen: 'chatroom' }, deltaE, 'ios', { location }));
          } else if (deltaE !== null) passedChecks += 1;
          const ratio = text ? getContrastRatio(text, selectedHex) : null;
          if (ratio === null) continue;
          if (ratio < 4.5) {
            issues.push({
              id: `ios-contrast-pressed-${id}`, severity: 'warning', category: 'contrast',
              title: `${label}의 글자 대비가 낮습니다 (${ratio.toFixed(2)}:1)`,
              detail: '선택 상태의 글자와 말풍선 배경 대비를 4.5:1 이상으로 조정하세요.',
              platform: 'ios', focusScreen: 'chatroom', location,
            });
          } else passedChecks += 1;
        }
      }
    }

    const mainBg = getBlockHex('MainViewStyle-Primary', 'background-color');
    const mainText = getBlockHex('MainViewStyle-Primary', '-ios-text-color');
    if (mainBg && mainText) {
      const ratio = getContrastRatio(mainText, mainBg);
      if (ratio !== null && ratio < 4.5) {
        issues.push({
          id: 'ios-contrast-main',
          severity: 'warning',
          category: 'contrast',
          title: `메인 텍스트 대비 부족 (${ratio.toFixed(2)}:1)`,
          detail: `MainViewStyle-Primary 배경(${mainBg})과 텍스트(${mainText})의 대비가 WCAG 4.5:1 미만입니다.`,
          location: cssPath,
          platform: 'ios',
        });
      } else if (ratio !== null) {
        passedChecks += 1;
      }
    }
  }

  // ===== Android Source Project Validation =====
  if (kind === 'android-project') {
    const manifestPath = cleanPaths.find((p) => p.endsWith('AndroidManifest.xml'));
    const colorsPath = cleanPaths.find((p) => /(^|\/)values\/colors\.xml$/.test(p));
    let manifestDeclaresDark: boolean | null = null;
    const stringsPath = cleanPaths.find((p) => /(^|\/)values\/strings\.xml$/.test(p));
    const gradlePath = cleanPaths.find((p) => p.endsWith('app/build.gradle') || p.endsWith('app/build.gradle.kts'));

    if (!manifestPath) {
      issues.push({
        id: 'android-missing-manifest',
        severity: 'error',
        category: 'structure',
        title: 'AndroidManifest.xml이 없습니다',
        detail: '카카오톡 테마 인식 인텐트 필터와 패키지 선언을 위해 AndroidManifest.xml이 필요합니다.',
        platform: 'android',
      });
    } else {
      const manifestXml = await zip.files[manifestPath].async('string');
      manifestDeclaresDark =
        /android:name\s*=\s*["']com\.kakao\.talk\.theme[_.]style["'][^>]*android:value\s*=\s*["']dark["']/.test(manifestXml) ||
        /android:value\s*=\s*["']dark["'][^>]*android:name\s*=\s*["']com\.kakao\.talk\.theme[_.]style["']/.test(manifestXml);
      const parsed = parseAndroidXml(manifestXml);
      if (!parsed.valid) {
        issues.push({
          id: 'android-manifest-xml-err',
          severity: 'error',
          category: 'syntax',
          title: 'AndroidManifest.xml 문법 오류',
          detail: `${parsed.errorMessage ?? 'XML 형식이 올바르지 않습니다.'}${parsed.errorLine ? ` (${parsed.errorLine}행)` : ''}`,
          location: manifestPath,
          platform: 'android',
        });
      } else {
        passedChecks += 1;
        const hasExportedTrue = /android:exported\s*=\s*["']true["']/.test(manifestXml);
        const hasGuideAction = manifestXml.includes(ANDROID_THEME_ACTION);
        const hasLegacyAction = manifestXml.includes(LEGACY_ANDROID_THEME_ACTION);
        const hasThemeFilter =
          hasGuideAction || hasLegacyAction || manifestXml.includes('android:scheme="kakaotalk"');
        detectedMeta.exported = hasExportedTrue;
        detectedMeta.hasThemeIntentFilter = hasThemeFilter;

        if (!hasExportedTrue) {
          issues.push({
            id: 'android-exported-missing',
            severity: 'error',
            category: 'metadata',
            title: 'android:exported="true" 선언 누락',
            detail: 'Android 12(API 31) 이상에서는 intent-filter가 있는 Activity에 android:exported="true"가 필수입니다.',
            location: manifestPath,
            platform: 'android',
          });
        } else {
          passedChecks += 1;
        }

        if (!hasThemeFilter) {
          issues.push({
            id: 'android-theme-filter-missing',
            severity: 'warning',
            category: 'metadata',
            title: '카카오톡 테마 인식용 intent-filter가 감지되지 않았습니다',
            detail: `MainActivity에 <action android:name="${ANDROID_THEME_ACTION}" /> intent-filter가 있는지 확인하세요.`,
            location: manifestPath,
            platform: 'android',
          });
        } else if (!hasGuideAction && hasLegacyAction) {
          issues.push({
            id: 'android-theme-action-legacy',
            severity: 'warning',
            category: 'metadata',
            title: '예전 테마 인식 액션(THEME_BUNDLE)만 선언되어 있습니다',
            detail: `공식 가이드(26.9.0)의 intent-filter 액션은 ${ANDROID_THEME_ACTION}입니다. 스튜디오에서 다시 내보내면 바뀝니다.`,
            location: manifestPath,
            platform: 'android',
          });
        } else {
          passedChecks += 1;
        }

        if (!manifestXml.includes('com.kakao.talk.v2.theme')) {
          issues.push({
            id: 'android-theme-permission-missing',
            severity: 'warning',
            category: 'metadata',
            title: 'uses-permission com.kakao.talk.v2.theme 선언 누락',
            detail: '공식 가이드(26.9.0)는 <uses-permission android:name="com.kakao.talk.v2.theme" />와 <queries><package android:name="com.kakao.talk" /></queries>를 요구합니다.',
            location: manifestPath,
            platform: 'android',
          });
        } else {
          passedChecks += 1;
        }

        if (/android:name\s*=\s*["']com\.kakao\.talk\.theme\.style["']/.test(manifestXml)) {
          issues.push({
            id: 'android-theme-style-legacy-name',
            severity: 'warning',
            category: 'metadata',
            title: '다크 모드 meta-data 이름이 가이드와 다릅니다',
            detail: '공식 가이드의 이름은 com.kakao.talk.theme_style(밑줄)입니다. com.kakao.talk.theme.style(점)은 인식되지 않을 수 있습니다.',
            location: manifestPath,
            platform: 'android',
          });
        }
      }
    }

    if (gradlePath) {
      const gradleText = await zip.files[gradlePath].async('string');
      const idMatch = /applicationId\s*=?\s*['"]([^'"]+)['"]/.exec(gradleText);
      const verMatch = /versionName\s*=?\s*['"]([^'"]+)['"]/.exec(gradleText);
      if (idMatch) {
        detectedMeta.themeId = idMatch[1];
        if (!THEME_ID_REGEX.test(idMatch[1])) {
          issues.push({
            id: 'android-gradle-appid',
            severity: 'warning',
            category: 'metadata',
            title: `applicationId가 com.kakao.talk.theme.* 규칙과 다릅니다`,
            detail: `감지된 값: '${idMatch[1]}'`,
            location: gradlePath,
            platform: 'android',
          });
        } else {
          passedChecks += 1;
        }
      }
      if (verMatch) detectedMeta.version = verMatch[1];
    }

    if (!colorsPath) {
      issues.push({
        id: 'android-missing-colors',
        severity: 'error',
        category: 'structure',
        title: 'values/colors.xml이 없습니다',
        detail: 'Android 테마 색상을 정의하는 colors.xml 파일이 필요합니다.',
        platform: 'android',
      });
    } else {
      const colorsXml = await zip.files[colorsPath].async('string');
      passedChecks += validateAndroidColorsXml(colorsXml, colorsPath, issues, manifestDeclaresDark, manifestPath);
    }

    // 3rd main tab icon: file name differs by KakaoTalk version (≤25.7 openchat, later now)
    const drawableNames = new Set(
      cleanPaths
        .filter((p) => /(^|\/)(res|theme)\/drawable[^/]*\//.test(p))
        .map((p) => p.split('/').pop()!.replace(/\.9\.png$|\.png$/, '')),
    );
    const hasTabNow = drawableNames.has('theme_maintab_ico_now_image');
    const hasTabOpenchat = drawableNames.has('theme_maintab_ico_openchat_image');
    if (hasTabOpenchat && !hasTabNow) {
      issues.push({
        id: 'android-tab-now-missing',
        severity: 'warning',
        category: 'assets',
        title: '3번째 탭 아이콘이 예전 이름(openchat)만 있습니다',
        detail:
          '카카오톡 25.8 이후는 theme_maintab_ico_now_image.png / theme_maintab_ico_now_focused_image.png를 읽습니다. 지금 이름만으로는 최신 버전에서 3번째 탭이 기본 아이콘으로 나옵니다. 같은 그림을 now 이름으로도 넣으세요.',
        platform: 'android',
      });
    } else if (hasTabNow && !hasTabOpenchat) {
      issues.push({
        id: 'android-tab-openchat-legacy-missing',
        severity: 'info',
        category: 'assets',
        title: '구버전(25.7 이하)용 3번째 탭 아이콘 이름이 없습니다',
        detail:
          '카카오톡 25.7 이하 사용자는 theme_maintab_ico_openchat_image.png를 읽어서 3번째 탭이 기본 아이콘으로 나옵니다. 구버전도 지원하려면 같은 그림을 openchat 이름으로도 넣으세요.',
        platform: 'android',
      });
    }
    if (drawableNames.has('theme_maintab_cell_image')) {
      issues.push({
        id: 'android-tabbar-image-unsupported',
        severity: 'info',
        category: 'assets',
        title: '하단 탭바 이미지(theme_maintab_cell_image)는 26.9부터 쓰이지 않습니다',
        detail: '하단 탭바는 theme_navigationbar_background_color 색만 적용됩니다. 이미지는 무시됩니다.',
        platform: 'android',
      });
    }

    if (!stringsPath) {
      issues.push({
        id: 'android-missing-strings',
        severity: 'warning',
        category: 'structure',
        title: 'values/strings.xml이 없습니다',
        detail: 'theme_title 및 app_name 정의를 위해 strings.xml을 포함하세요.',
        platform: 'android',
      });
    } else {
      const stringsXml = await zip.files[stringsPath].async('string');
      const parsed = parseAndroidXml<{
        resources?: { string?: Array<{ '@_name'?: string; '#text'?: string }> | { '@_name'?: string; '#text'?: string } };
      }>(stringsXml);
      if (!parsed.valid) {
        issues.push({
          id: 'android-strings-xml-err',
          severity: 'error',
          category: 'syntax',
          title: 'strings.xml 문법 오류',
          detail: parsed.errorMessage ?? 'XML 문법 오류',
          location: stringsPath,
          platform: 'android',
        });
      } else {
        passedChecks += 1;
        const rawStrings = parsed.data?.resources?.string;
        const list = Array.isArray(rawStrings) ? rawStrings : rawStrings ? [rawStrings] : [];
        const strMap = new Map<string, string>();
        for (const s of list) {
          if (s['@_name']) {
            const val = String(s['#text'] ?? '');
            strMap.set(s['@_name'], val);
            if (/(?<!\\)'/.test(val)) {
              issues.push({
                id: `android-unescaped-quote-${s['@_name']}`,
                severity: 'error',
                category: 'syntax',
                title: `strings.xml 작은따옴표 미이스케이프: ${s['@_name']}`,
                detail: "Android 리소스 문자열의 작은따옴표는 \\'로 이스케이프해야 빌드가 통과합니다.",
                location: stringsPath,
                platform: 'android',
              });
            }
          }
        }
        detectedMeta.name = strMap.get('theme_title') || strMap.get('app_name');
        for (const reqKey of ANDROID_REQUIRED_STRING_KEYS) {
          if (!strMap.has(reqKey)) {
            issues.push({
              id: `android-missing-str-${reqKey}`,
              severity: 'warning',
              category: 'metadata',
              title: `strings.xml 필수 키 누락: ${reqKey}`,
              detail: '카카오톡 테마 목록 표시 이름에 필요합니다.',
              location: stringsPath,
              platform: 'android',
            });
          }
        }
      }
    }

    // Inspect drawables & .9.png borders
    const drawablePaths = cleanPaths.filter((p) => /\.png$/i.test(p));
    for (const dPath of drawablePaths) {
      const raw = await zip.files[dPath].async('uint8array');
      const pngInfo = inspectPngBytes(raw);
      const isNinePatch = dPath.toLowerCase().endsWith('.9.png');
      let ninePatchBorderValid: boolean | undefined;

      if (isNinePatch && pngInfo.isPng) {
        const decoded = await decodePngRgbaInBrowser(raw);
        if (decoded) {
          const border = inspectNinePatchRgba(decoded.rgba, decoded.width, decoded.height);
          ninePatchBorderValid = border.valid;
          if (!border.valid) {
            issues.push({
              id: `android-bad-9patch-${dPath}`,
              severity: 'error',
              category: 'assets',
              title: `9-patch 1px 테두리 규칙 위반: ${dPath.split('/').pop()}`,
              detail: `모서리 오류 ${border.invalidCornerCount}개, 경계 픽셀 오류 ${border.invalidBorderPixelCount}개, X늘림=${border.hasStretchX}, Y늘림=${border.hasStretchY}`,
              location: dPath,
              platform: 'android',
            });
          } else {
            passedChecks += 1;
          }
        }
      }

      assets.push({
        path: dPath,
        width: pngInfo.width,
        height: pngInfo.height,
        byteSize: raw.byteLength,
        isPng: pngInfo.isPng,
        isNinePatch,
        hasCompiledNinePatchChunk: pngInfo.hasNinePatchChunk,
        ninePatchBorderValid,
        scaleTag: inferScaleTag(dPath),
        previewDataUrl:
          pngInfo.isPng && raw.byteLength < 300_000 ? bytesToDataUrl(raw, 'image/png') : undefined,
      });
    }
  }

  // ===== Compiled Android APK Static Validation =====
  if (kind === 'android-apk') {
    const manifestEntry = zip.files['AndroidManifest.xml'];
    if (!manifestEntry) {
      issues.push({
        id: 'apk-missing-manifest',
        severity: 'error',
        category: 'structure',
        title: 'APK 루트에 AndroidManifest.xml이 없습니다',
        detail: '손상된 APK 파일이거나 유효한 Android 패키지가 아닙니다.',
        platform: 'android',
      });
    } else {
      const manifestBytes = await manifestEntry.async('uint8array');
      const axml = parseBinaryAxml(manifestBytes);
      if (!axml.isBinaryAxml) {
        issues.push({
          id: 'apk-manifest-not-binary',
          severity: 'error',
          category: 'syntax',
          title: 'AndroidManifest.xml이 컴파일된 바이너리(AXML) 형식이 아닙니다',
          detail: 'aapt2로 정상 빌드된 APK인지 확인하세요.',
          location: 'AndroidManifest.xml',
          platform: 'android',
        });
      } else {
        passedChecks += 1;
        detectedMeta.themeId = axml.packageName;
        detectedMeta.hasThemeIntentFilter = axml.hasThemeAction;
        detectedMeta.exported = axml.hasExportedTrueHint;

        if (!axml.packageName || !THEME_ID_REGEX.test(axml.packageName)) {
          issues.push({
            id: 'apk-pkg-name',
            severity: 'warning',
            category: 'metadata',
            title: 'APK 패키지명이 com.kakao.talk.theme.* 규칙과 일치하지 않습니다',
            detail: `추출된 패키지명: ${axml.packageName ?? '(감지 실패)'}`,
            location: 'AndroidManifest.xml',
            platform: 'android',
          });
        } else {
          passedChecks += 1;
        }

        if (!axml.hasThemeAction) {
          issues.push({
            id: 'apk-theme-intent',
            severity: 'warning',
            category: 'metadata',
            title: '카카오톡 테마 인식 액션이 Manifest 문자열 풀에서 감지되지 않았습니다',
            detail: `${ANDROID_THEME_ACTION} 액션 intent-filter를 확인하세요.`,
            location: 'AndroidManifest.xml',
            platform: 'android',
          });
        } else {
          passedChecks += 1;
        }
      }
    }

    if (!hasResourcesArsc) {
      issues.push({
        id: 'apk-missing-arsc',
        severity: 'error',
        category: 'structure',
        title: 'resources.arsc 리소스 테이블이 누락되었습니다',
        detail: '컴파일된 리소스 테이블이 없어 Android에 설치할 수 없습니다.',
        platform: 'android',
      });
    } else {
      passedChecks += 1;
    }

    // Check v1 (META-INF/*.SF + RSA/DSA/EC) or v2/v3 APK Signing Block magic
    const hasV1Sig =
      cleanPaths.some((p) => /^META-INF\/.+\.SF$/i.test(p)) &&
      cleanPaths.some((p) => /^META-INF\/.+\.(RSA|DSA|EC)$/i.test(p));
    const hasV2Block = hasApkSigningBlockMagic(bytes);
    detectedMeta.signedBlockDetected = hasV1Sig || hasV2Block;

    if (!hasV1Sig && !hasV2Block) {
      issues.push({
        id: 'apk-unsigned',
        severity: 'error',
        category: 'metadata',
        title: 'APK 서명 정보가 감지되지 않았습니다',
        detail: '미서명 APK는 Android 기기에 설치할 수 없습니다. Debug 또는 Release 키로 서명하세요.',
        platform: 'android',
      });
    } else {
      passedChecks += 1;
      issues.push({
        id: 'apk-sig-static-note',
        severity: 'info',
        category: 'metadata',
        title: `서명 구조 감지됨 (${hasV2Block ? 'v2/v3 Signing Block' : 'v1 META-INF'})`,
        detail:
          '브라우저 정적 검사는 서명 블록 존재 여부만 확인합니다. 암호학적 무결성 검증은 apksigner verify로 확인하세요.',
        platform: 'android',
      });
    }

    // Inspect compiled PNGs and npTc chunks
    const apkPngs = cleanPaths.filter((p) => p.startsWith('res/') && p.toLowerCase().endsWith('.png'));
    for (const p of apkPngs.slice(0, 80)) {
      const raw = await zip.files[p].async('uint8array');
      const pngInfo = inspectPngBytes(raw);
      const isNine = p.toLowerCase().endsWith('.9.png');
      if (isNine && pngInfo.isPng && !pngInfo.hasNinePatchChunk) {
        issues.push({
          id: `apk-uncompiled-9patch-${p}`,
          severity: 'error',
          category: 'assets',
          title: `컴파일되지 않은 9-patch 청크(npTc 누락): ${p.split('/').pop()}`,
          detail: 'aapt2로 컴파일된 APK의 .9.png에는 npTc 청크가 포함되어야 말풍선이 깨지지 않습니다.',
          location: p,
          platform: 'android',
        });
      }
      assets.push({
        path: p,
        width: pngInfo.width,
        height: pngInfo.height,
        byteSize: raw.byteLength,
        isPng: pngInfo.isPng,
        isNinePatch: isNine,
        hasCompiledNinePatchChunk: pngInfo.hasNinePatchChunk,
        scaleTag: inferScaleTag(p),
      });
    }
  }

  // Theme ID already used by a studio preset or a published gallery theme under another name
  if (detectedMeta.themeId) {
    const collision = findThemeIdCollision(
      detectedMeta.themeId,
      detectedMeta.name ?? '',
      options.knownThemes,
    );
    if (collision) {
      issues.push({
        id: collision.source === 'preset' ? 'archive-preset-id-reused' : 'archive-published-id-collision',
        severity: 'warning',
        category: 'metadata',
        title:
          collision.source === 'preset'
            ? '스튜디오 프리셋의 테마 ID를 그대로 쓰고 있습니다'
            : '갤러리의 다른 테마와 테마 ID가 같습니다',
        detail: `'${collision.name}' ${collision.source === 'preset' ? '프리셋' : '테마'}이 이미 '${detectedMeta.themeId}'를 쓰고 있습니다. 같은 ID의 테마를 설치하면 먼저 깔린 테마가 교체되어 사라집니다. 고유한 ID로 바꾸세요.`,
        platform: kind === 'ios-ktheme' ? 'ios' : 'android',
      });
    }
  }

  return {
    kind,
    sourceName: fileName,
    checkedAt: new Date().toISOString(),
    summary: buildSummary(issues, passedChecks),
    detectedMeta,
    iosInputContrast,
    fileCount: cleanPaths.length,
    totalBytes: bytes.byteLength,
    assets,
    issues,
    canImportToStudio: kind === 'ios-ktheme',
  };
}

export function formatReportMarkdown(report: ValidationReport): string {
  const lines: string[] = [
    `# KakaoTalk Theme Validation Report`,
    '',
    `- **대상**: \`${report.sourceName}\` (\`${report.kind}\`)`,
    `- **검사 시각**: ${report.checkedAt}`,
    `- **결과 요약**: 오류 ${report.summary.errors}건 / 경고 ${report.summary.warnings}건 / 안내 ${report.summary.infos}건 / 통과 ${report.summary.passedChecks}건`,
    '',
  ];

  if (report.detectedMeta?.themeId || report.detectedMeta?.name) {
    lines.push('## 메타데이터');
    if (report.detectedMeta.name) lines.push(`- 이름: ${report.detectedMeta.name}`);
    if (report.detectedMeta.themeId) lines.push(`- ID: \`${report.detectedMeta.themeId}\``);
    if (report.detectedMeta.version) lines.push(`- 버전: ${report.detectedMeta.version}`);
    if (report.detectedMeta.author) lines.push(`- 제작자: ${report.detectedMeta.author}`);
    lines.push('');
  }

  lines.push('## 진단 상세');
  if (report.issues.length === 0) {
    lines.push('발견된 문제가 없습니다.');
  } else {
    for (const issue of report.issues) {
      const badge =
        issue.severity === 'error' ? '[ERROR]' : issue.severity === 'warning' ? '[WARN]' : '[INFO]';
      const loc = issue.location ? ` (\`${issue.location}\`)` : '';
      lines.push(`- ${badge} **${issue.title}**${loc}: ${issue.detail}`);
    }
  }

  return lines.join('\n');
}
