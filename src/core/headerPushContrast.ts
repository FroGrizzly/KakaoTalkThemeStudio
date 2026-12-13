import {
  blendOver,
  getContrastRatio,
  getRelativeLuminance,
  parseCssHex,
  suggestAccessibleForeground,
  type RgbaColor,
} from './colorUtils';
import type { ValidationIssue } from './types';

export interface HeaderPushPalette {
  styleMode?: 'light' | 'dark';
  mainBg?: string;
  headerBg?: string;
  headerText?: string;
  headerIcon?: string;
  /** HeaderStyle-Main -ios-tab-text-color (falls back to headerText when omitted). */
  chipText?: string;
  /** BackgroundStyle-MessageNotificationBar background-color (Studio uses headerBg). */
  pushBg?: string;
  /** LabelStyle-MessageNotificationBarName -ios-text-color. */
  pushNameText?: string;
  /** LabelStyle-MessageNotificationBarMessage -ios-text-color. */
  pushMessageText?: string;
}

const LIGHT_CHIP_PILL_BG = '#F5F5F5';
const LIGHT_SYSTEM_PUSH_NAME = '#191919';
const LIGHT_SYSTEM_PUSH_MSG = '#3C3C43';
const DARK_SYSTEM_PUSH_NAME = '#FFFFFF';
const DARK_SYSTEM_PUSH_MSG = '#EBEBF5';

function toHex(color: RgbaColor): string {
  return '#' + [color.r, color.g, color.b].map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase();
}

export function resolveChipPillBg(mainBg: string | undefined, styleMode?: 'light' | 'dark'): string {
  const parsed = mainBg ? parseCssHex(mainBg) : null;
  const isDark =
    styleMode === 'dark'
      ? true
      : styleMode === 'light'
        ? false
        : parsed
          ? getRelativeLuminance(parsed) < 0.35
          : false;
  if (!isDark) return LIGHT_CHIP_PILL_BG;
  const base = parsed ? blendOver(parsed, { r: 0, g: 0, b: 0, a: 1 }) : { r: 17, g: 24, b: 39, a: 1 };
  return toHex(blendOver({ r: 255, g: 255, b: 255, a: 0.14 }, base));
}

export function checkHeaderChipAndPushContrast(
  palette: HeaderPushPalette,
  issues: ValidationIssue[],
  source: 'studio' | 'ios',
  location?: string,
): number {
  let passed = 0;
  const mainParsed = palette.mainBg ? parseCssHex(palette.mainBg) : null;
  const isDark =
    palette.styleMode === 'dark'
      ? true
      : palette.styleMode === 'light'
        ? false
        : mainParsed
          ? getRelativeLuminance(mainParsed) < 0.35
          : false;

  const mainBgHex = mainParsed ? toHex(blendOver(mainParsed, { r: 255, g: 255, b: 255, a: 1 })) : undefined;
  const chipBgHex = resolveChipPillBg(palette.mainBg, palette.styleMode);
  const pushBgRaw = palette.pushBg ?? (source === 'studio' ? palette.headerBg : undefined);
  const pushBgParsed = pushBgRaw ? parseCssHex(pushBgRaw) : null;
  const pushBgHex = pushBgParsed
    ? toHex(blendOver(pushBgParsed, { r: isDark ? 0 : 255, g: isDark ? 0 : 255, b: isDark ? 0 : 255, a: 1 }))
    : undefined;

  const safeHeaderTextFix = (targetBg: string): string | undefined => {
    if (source !== 'studio' || !palette.headerText) return undefined;
    const suggestion = suggestAccessibleForeground(palette.headerText, targetBg, 4.5);
    const surfaces = [mainBgHex, chipBgHex, palette.headerBg].filter((v): v is string => Boolean(v));
    return surfaces.every((bg) => (getContrastRatio(suggestion, bg) ?? 0) >= 4.5) ? suggestion : undefined;
  };

  // 1. iOS main header title sits over MainViewStyle-Primary (mainBg), not HeaderStyle-Main background-color.
  if (palette.headerText && mainBgHex) {
    const ratio = getContrastRatio(palette.headerText, mainBgHex);
    if (ratio !== null) {
      if (ratio < 4.5) {
        const suggestion = safeHeaderTextFix(mainBgHex);
        issues.push({
          id: 'contrast-header-main-bg',
          severity: 'warning',
          category: 'contrast',
          platform: 'ios',
          title: `iOS 상단 헤더 제목 대비 부족: 헤더 제목 ↔ 메인 배경 (${ratio.toFixed(2)}:1)`,
          detail: [
            `iOS 카카오톡 메인 화면 헤더는 메인 배경(${mainBgHex}) 위에 그려집니다.`,
            `헤더 글자색(${palette.headerText})과의 대비가 4.5:1 미만입니다.`,
            suggestion && `추천 글자색: ${suggestion}`,
          ]
            .filter(Boolean)
            .join(' '),
          focusScreen: 'chats',
          focusColorKey: 'headerText',
          location,
          autoFix: suggestion ? { type: 'fix-color', key: 'headerText', suggestedColor: suggestion } : undefined,
        });
      } else {
        passed += 1;
      }
    }
  }

  // 2. iOS main header icons also sit over mainBg.
  if (palette.headerIcon && mainBgHex) {
    const ratio = getContrastRatio(palette.headerIcon, mainBgHex);
    if (ratio !== null) {
      if (ratio < 3.0) {
        const suggestion =
          source === 'studio' ? suggestAccessibleForeground(palette.headerIcon, mainBgHex, 3.0) : undefined;
        const safe =
          suggestion &&
          (!palette.headerBg || (getContrastRatio(suggestion, palette.headerBg) ?? 0) >= 3.0);
        issues.push({
          id: 'contrast-header-icon-main-bg',
          severity: 'warning',
          category: 'contrast',
          platform: 'ios',
          title: `iOS 상단 헤더 아이콘 대비 부족: 헤더 아이콘 ↔ 메인 배경 (${ratio.toFixed(2)}:1)`,
          detail: [
            `iOS 카카오톡 상단 아이콘(${palette.headerIcon})이 메인 배경(${mainBgHex}) 위에서 3.0:1 미만입니다.`,
            safe && `추천 색: ${suggestion}`,
          ]
            .filter(Boolean)
            .join(' '),
          focusScreen: 'chats',
          focusColorKey: 'headerIcon',
          location,
          autoFix: safe ? { type: 'fix-color', key: 'headerIcon', suggestedColor: suggestion } : undefined,
        });
      } else {
        passed += 1;
      }
    }
  }

  // 3. iOS top filter chips (전체/안읽음/가족/통화): unselected chip text comes from -ios-tab-text-color or -ios-text-color.
  const effectiveChipText = palette.chipText ?? palette.headerText;
  if (effectiveChipText) {
    const ratio = getContrastRatio(effectiveChipText, chipBgHex);
    if (ratio !== null) {
      if (ratio < 4.5) {
        const suggestion = safeHeaderTextFix(chipBgHex);
        issues.push({
          id: 'contrast-header-chip',
          severity: 'warning',
          category: 'contrast',
          platform: 'ios',
          title: `상단 필터 칩 대비 부족: 비선택 칩 글자 ↔ 칩 배경 (${ratio.toFixed(2)}:1)`,
          detail: [
            `iOS 상단 비선택 칩(안읽음·폴더 등)의 글자색(${effectiveChipText})과 칩 배경(${chipBgHex}) 대비가 4.5:1 미만입니다.`,
            suggestion && `추천 글자색: ${suggestion}`,
          ]
            .filter(Boolean)
            .join(' '),
          focusScreen: 'chats',
          focusColorKey: 'headerText',
          location,
          autoFix: suggestion ? { type: 'fix-color', key: 'headerText', suggestedColor: suggestion } : undefined,
        });
      } else {
        passed += 1;
      }
    }
  }

  // 4. In-app push notification banner (BackgroundStyle-MessageNotificationBar + Name/Message labels).
  if (pushBgHex) {
    if (source === 'ios') {
      if (palette.pushNameText) {
        const ratio = getContrastRatio(palette.pushNameText, pushBgHex);
        if (ratio !== null) {
          if (ratio < 4.5) {
            issues.push({
              id: 'contrast-inapp-push-name',
              severity: 'warning',
              category: 'contrast',
              platform: 'ios',
              title: `앱 내 푸시 발신자 대비 부족 (${ratio.toFixed(2)}:1)`,
              detail: `LabelStyle-MessageNotificationBarName(${palette.pushNameText})과 푸시 배경(${pushBgHex}) 대비가 4.5:1 미만입니다.`,
              focusScreen: 'banners',
              focusColorKey: 'headerText',
              location,
            });
          } else {
            passed += 1;
          }
        }
      }
      if (palette.pushMessageText) {
        const ratio = getContrastRatio(palette.pushMessageText, pushBgHex);
        if (ratio !== null) {
          if (ratio < 4.5) {
            issues.push({
              id: 'contrast-inapp-push-message',
              severity: 'warning',
              category: 'contrast',
              platform: 'ios',
              title: `앱 내 푸시 본문 대비 부족 (${ratio.toFixed(2)}:1)`,
              detail: `LabelStyle-MessageNotificationBarMessage(${palette.pushMessageText})과 푸시 배경(${pushBgHex}) 대비가 4.5:1 미만입니다.`,
              focusScreen: 'banners',
              focusColorKey: 'headerText',
              location,
            });
          } else {
            passed += 1;
          }
        }
      }
    }

    // Check system default push text fallback (critical when labels are omitted or iOS falls back to theme style).
    const fallbackName = isDark ? DARK_SYSTEM_PUSH_NAME : LIGHT_SYSTEM_PUSH_NAME;
    const fallbackMsg = isDark ? DARK_SYSTEM_PUSH_MSG : LIGHT_SYSTEM_PUSH_MSG;
    const nameRatio = getContrastRatio(fallbackName, pushBgHex);
    const msgRatio = getContrastRatio(fallbackMsg, pushBgHex);
    const minFallback = Math.min(nameRatio ?? Infinity, msgRatio ?? Infinity);
    const hasBothLabels = Boolean(palette.pushNameText && palette.pushMessageText);

    if (Number.isFinite(minFallback)) {
      if (minFallback < 4.5 && (source === 'studio' || !hasBothLabels)) {
        const modeLabel = isDark ? '다크' : '라이트';
        issues.push({
          id: 'contrast-inapp-push-fallback',
          severity: 'warning',
          category: 'contrast',
          platform: 'ios',
          title: `앱 내 푸시 배너 대비 부족: ${modeLabel} 기본 글자 ↔ 푸시 배경 (${minFallback.toFixed(2)}:1)`,
          detail: [
            `iOS ${modeLabel} 테마에서 앱 내 푸시 배너 배경(${pushBgHex})이 시스템 기본 글자(${fallbackName}/${fallbackMsg})와 4.5:1 미만입니다.`,
            source === 'ios' &&
              !hasBothLabels &&
              'LabelStyle-MessageNotificationBarName/Message가 선언되지 않아 기본 글자색으로 표시됩니다.',
            source === 'studio' &&
              '헤더·푸시 배경색을 메인 배경과 같은 명도 계열로 맞추면 상단 헤더·칩·푸시 가독성이 함께 안정됩니다.',
          ]
            .filter(Boolean)
            .join(' '),
          focusScreen: 'banners',
          focusColorKey: 'headerBg',
          location,
        });
      } else {
        passed += 1;
      }
    }
  }

  return passed;
}
