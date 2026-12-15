import { blendOver, getContrastRatio, parseCssHex, suggestAccessibleForeground, type RgbaColor } from './colorUtils';
import type { ThemeColors, ValidationIssue } from './types';

type InputPalette = Partial<Pick<ThemeColors, 'chatBg' | 'inputBarBg' | 'inputFieldBg' | 'inputText' | 'inputAccent'>> & {
  barText?: string;
};

function hex(color: RgbaColor) {
  return '#' + [color.r, color.g, color.b].map(v => v.toString(16).padStart(2, '0')).join('');
}

export function checkInputContrast(colors: InputPalette, issues: ValidationIssue[], source: 'studio' | 'ios' | 'android') {
  const chat = parseCssHex(colors.chatBg ?? '');
  const bar = parseCssHex(colors.inputBarBg ?? '');
  const field = parseCssHex(colors.inputFieldBg ?? '');
  const backdrop = chat && blendOver(chat, { r: 255, g: 255, b: 255, a: 1 });
  const barBg = bar && (backdrop ? blendOver(bar, backdrop) : bar);
  const underField = barBg ?? backdrop;
  const fieldBg = field && underField ? blendOver(field, underField) : field;
  let passed = 0;

  function check(id: string, label: string, fg: string | undefined, key: 'inputText' | 'inputAccent',
    platform: ValidationIssue['platform'], bg: RgbaColor | null, translucent = false) {
    if (!fg || !bg) return;
    const backgrounds = [hex(bg)];
    // A stress test for glass-style iOS input fields, not a measured system opacity.
    if (translucent && backdrop) backgrounds.push(hex(blendOver({ ...bg, a: .5 }, backdrop)));
    const ratios = backgrounds.map(b => getContrastRatio(fg, b));
    if (ratios[0] === null) return;
    const index = (ratios[1] ?? Infinity) < ratios[0] ? 1 : 0;
    const ratio = ratios[index]!;
    if (ratio >= 4.5) {
      passed++;
      return;
    }
    const suggestion = suggestAccessibleForeground(fg, backgrounds[index], 4.5);
    // Studio writes inputText to both Android keys. A fix must not break the other surface.
    if (source === 'studio' && key === 'inputText') {
      if (barBg) backgrounds.push(hex(barBg));
      if (fieldBg) backgrounds.push(hex(fieldBg));
      if (fieldBg && backdrop) backgrounds.push(hex(blendOver({ ...fieldBg, a: .5 }, backdrop)));
    }
    const safe = backgrounds.every(b => (getContrastRatio(suggestion, b) ?? 0) >= 4.5);
    issues.push({
      id, category: 'contrast', severity: 'warning', platform: index ? 'ios' : platform,
      title: `입력창 대비 부족: ${label}${index ? ' (반투명 배경 가정)' : ''} ${ratio.toFixed(2)}:1`,
      detail: [
        key === 'inputAccent' && 'iOS 앱은 이 버튼색으로 입력 글자와 안내 문구(메시지 입력)를 그립니다.',
        index && '입력창 배경을 채팅방 배경색 위에 불투명도 50%로 합성한 예상값입니다.',
        `글자색 ${fg}과 배경색 ${backgrounds[index]}의 대비가 4.5:1 미만입니다.`,
        safe && `추천 글자색: ${suggestion}`,
      ].filter(Boolean).join(' '),
      focusScreen: 'chatroom', focusColorKey: key,
      autoFix: source === 'studio' && safe ? { type: 'fix-color', key, suggestedColor: suggestion } : undefined,
    });
  }

  // iOS never reads -ios-input-field-text-color: the input text uses -ios-button-text-color.
  if (source !== 'ios') {
    check('contrast-input-text', 'Android 입력 글자와 입력란', colors.inputText, 'inputText', 'android', fieldBg);
  }
  if (source !== 'android') {
    check('contrast-input-accent', 'iOS 입력 글자(버튼색)와 입력란', colors.inputAccent, 'inputAccent', 'ios', fieldBg, true);
  }
  if (source !== 'ios') {
    check('contrast-input-bar', 'Android 입력바 글자와 배경',
      source === 'studio' ? colors.inputText : colors.barText, 'inputText', 'android', barBg ?? fieldBg);
  }
  return passed;
}
