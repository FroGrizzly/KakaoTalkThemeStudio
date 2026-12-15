import JSZip from 'jszip';
import { expect, it } from 'vitest';
import { extractThemeFromIosCss, generateIosCss } from './iosCssParser';
import { cloneThemeProject, THEME_PRESETS } from './presets';
import { validateAndroidColorsXml, validateArchiveBytes, validateThemeProject } from './validator';
import { buildAndroidProjectUint8Array } from './packagers';

it('warns about pale iOS input accents even when the declared text passes', async () => {
  const theme = cloneThemeProject(THEME_PRESETS[0].project);
  Object.assign(theme.colors, {
    inputFieldBg: '#FFF8E9', inputText: '#3B161E', inputAccent: '#FFDB97', chatBg: '#F4D9BE',
  });
  const zip = new JSZip().file('KakaoTalkTheme.css', generateIosCss(theme));
  const archive = await validateArchiveBytes('test.ktheme', await zip.generateAsync({ type: 'uint8array' }));
  for (const report of [validateThemeProject(theme), archive]) {
    expect(report.issues).toContainEqual(expect.objectContaining({
      id: 'contrast-input-accent', severity: 'warning', platform: 'ios',
    }));
    expect(report.issues.some(i => i.id === 'contrast-input-text')).toBe(false);
  }
  theme.colors.inputAccent = theme.colors.inputText;
  expect(validateThemeProject(theme).issues.some(i => i.id === 'contrast-input-accent')).toBe(false);
});

it('checks the translucent chat backdrop and the actual alpha of the input field', () => {
  const theme = cloneThemeProject(THEME_PRESETS[0].project);
  // iOS draws the input text with -ios-button-text-color (inputAccent).
  Object.assign(theme.colors, { inputFieldBg: '#FFFFFF', chatBg: '#000000', inputAccent: '#666666' });
  const warning = () => validateThemeProject(theme).issues.find(i => i.id === 'contrast-input-accent');
  expect(warning()?.title).toContain('반투명');
  theme.colors.chatBg = '#FFFFFF';
  expect(warning()).toBeUndefined();
  theme.colors.inputFieldBg = '#FFFFFF20';
  theme.colors.inputBarBg = '#000000';
  expect(warning()?.severity).toBe('warning');
});

it('checks Android input bar text separately from field text', async () => {
  const theme = cloneThemeProject(THEME_PRESETS[0].project);
  theme.colors.inputBarBg = theme.colors.inputText;
  const report = await validateArchiveBytes('theme.zip', await buildAndroidProjectUint8Array(theme));
  expect(report.issues).toContainEqual(expect.objectContaining({
    id: 'contrast-input-bar', platform: 'android', severity: 'warning',
  }));
});

it('does not suggest a light Android bar text fix that would disappear in the light field', () => {
  const theme = cloneThemeProject(THEME_PRESETS[0].project);
  Object.assign(theme.colors, { inputBarBg: '#111111', inputFieldBg: '#FFFFFF', inputText: '#111111' });
  const issue = validateThemeProject(theme).issues.find(i => i.id === 'contrast-input-bar');
  expect(issue).toBeDefined();
  expect(issue?.autoFix).toBeUndefined();
});

it('keeps the tab bar accent independent of the iOS input color on import', () => {
  const theme = cloneThemeProject(THEME_PRESETS[0].project);
  Object.assign(theme.colors, {
    headerBg: '#660E23', headerIcon: '#FFDB97', tabBarBg: '#660E23', inputAccent: '#3B161E',
  });
  expect(extractThemeFromIosCss(generateIosCss(theme)).colors).toMatchObject({
    tabIconSelected: '#FFDB97', inputAccent: '#3B161E',
  });
});

it('finds low-contrast Android text through color references in the gallery XML check', () => {
  const issues: ReturnType<typeof validateThemeProject>['issues'] = [];
  validateAndroidColorsXml(`<resources>
    <color name="gold">#FFF9DC9E</color>
    <color name="theme_chatroom_input_text_color">@color/gold</color>
    <color name="theme_chatroom_input_field_color">#FBE5C6</color>
  </resources>`, 'colors.xml', issues);
  expect(issues.find(i => i.id === 'contrast-input-text')?.title).toContain('1.09:1');
});
