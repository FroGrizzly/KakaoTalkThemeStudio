import { blendOver, getContrastRatio, parseCssHex, suggestAccessibleForeground, type RgbaColor } from './colorUtils';
import type { ThemeColors, ThemeStyleMode, ValidationIssue } from './types';

type InputPalette = Partial<Pick<ThemeColors, 'chatBg' | 'inputBarBg' | 'inputFieldBg' | 'inputText' | 'inputAccent'>> & {
  barText?: string;
};

function hex(color: RgbaColor) {
  return '#' + [color.r, color.g, color.b].map(v => v.toString(16).padStart(2, '0')).join('');
}

type Surface = { bg: string; label?: string; detail?: string };

export function resolveInputSurfaces(colors: InputPalette, styleMode: ThemeStyleMode = 'light') {
  const chat = parseCssHex(colors.chatBg ?? '');
  const bar = parseCssHex(colors.inputBarBg ?? '');
  const field = parseCssHex(colors.inputFieldBg ?? '');
  const backdrop = chat && blendOver(chat, { r: 255, g: 255, b: 255, a: 1 });
  const barBg = bar && (backdrop ? blendOver(bar, backdrop) : bar);
  const underField = barBg ?? backdrop;
  const fieldBg = field && underField ? blendOver(field, underField) : field;
  const ios: Surface[] = [];
  if (fieldBg) ios.push({ bg: hex(fieldBg) });
  if (fieldBg && backdrop) {
    ios.push({
      bg: hex(blendOver({ ...fieldBg, a: .5 }, backdrop)),
      label: '반투명 배경 가정',
      detail: '입력창 배경을 대화방 배경색 위에 불투명도 50%로 합성한 예상값입니다.',
    });
  }

  // On iOS 26 the glass can replace both themed surfaces. Approximate a tint
  // over the chat, independent of the CSS field. Actual wallpaper and blur vary.
  const channel = styleMode === 'dark' ? 0 : 255;
  const tint = { r: channel, g: channel, b: channel, a: .45 };
  const glass = backdrop && {
    bg: hex(blendOver(tint, backdrop)),
    overlay: `rgba(${channel}, ${channel}, ${channel}, ${tint.a})`,
  };
  if (glass) {
    ios.push({
      bg: glass.bg,
      label: '리퀴드 글래스 반투명 배경 예상',
      detail: `대화방 배경색에 ${styleMode === 'dark' ? '검은색' : '흰색'}을 불투명도 45%로 합성한 예상값입니다. 배경 이미지와 기기 설정에 따라 달라질 수 있습니다.`,
    });
  }
  return { bar: barBg && hex(barBg), field: fieldBg && hex(fieldBg), ios, glass };
}

export function lowestInputContrast(fg: string, surfaces: Surface[]) {
  let lowest: (Surface & { ratio: number }) | undefined;
  for (const surface of surfaces) {
    const ratio = getContrastRatio(fg, surface.bg);
    if (ratio !== null && (!lowest || ratio < lowest.ratio)) lowest = { ...surface, ratio };
  }
  return lowest;
}

export function checkInputContrast(colors: InputPalette, issues: ValidationIssue[], source: 'studio' | 'ios' | 'android',
  styleMode?: ThemeStyleMode) {
  const { bar, field, ios } = resolveInputSurfaces(colors, styleMode);
  let passed = 0;

  function check(id: string, label: string, fg: string | undefined, key: 'inputText' | 'inputAccent',
    platform: ValidationIssue['platform'], surfaces: Surface[]) {
    if (!fg) return;
    const worst = lowestInputContrast(fg, surfaces);
    if (!worst) return;
    if (worst.ratio >= 4.5) {
      passed++;
      return;
    }
    const suggestion = suggestAccessibleForeground(fg, worst.bg, 4.5);
    // A fix must work on every surface that uses this color, including both Android keys.
    const backgrounds = source === 'studio' && key === 'inputText' ? [bar, field] : surfaces.map(s => s.bg);
    const safe = backgrounds.every(b => !b || (getContrastRatio(suggestion, b) ?? 0) >= 4.5);
    issues.push({
      id, category: 'contrast', severity: 'warning', platform,
      title: `입력창 대비 부족: ${label}${worst.label ? ` (${worst.label})` : ''} ${worst.ratio.toFixed(2)}:1`,
      detail: [
        key === 'inputAccent' && 'iOS 앱은 이 버튼색으로 입력 글자와 안내 문구(메시지 입력)를 그립니다.',
        worst.detail,
        `글자색 ${fg}과 배경색 ${worst.bg}의 대비가 4.5:1 미만입니다.`,
        safe && `추천 글자색: ${suggestion}`,
        !safe && key === 'inputAccent' && '일반 입력창과 리퀴드 글래스에서 모두 잘 보이도록 입력창 배경과 글자색을 함께 조정하세요.',
      ].filter(Boolean).join(' '),
      focusScreen: 'chatroom', focusColorKey: key,
      autoFix: source === 'studio' && safe ? { type: 'fix-color', key, suggestedColor: suggestion } : undefined,
    });
  }

  if (source !== 'ios' && field) {
    check('contrast-input-text', 'Android 입력 글자와 입력란', colors.inputText, 'inputText', 'android', [{ bg: field }]);
  }
  if (source !== 'android') {
    check('contrast-input-accent', 'iOS 입력 글자(버튼색)와 입력란', colors.inputAccent, 'inputAccent', 'ios', ios);
  }
  const barBg = bar ?? field;
  if (source !== 'ios' && barBg) {
    check('contrast-input-bar', 'Android 입력바 글자와 배경',
      source === 'studio' ? colors.inputText : colors.barText, 'inputText', 'android', [{ bg: barBg }]);
  }
  return passed;
}
