import JSZip from 'jszip';
import { expect, it } from 'vitest';
import { extractThemeFromIosCss, generateIosCss } from './iosCssParser';
import { cloneThemeProject, THEME_PRESETS } from './presets';
import { validateAndroidColorsXml, validateArchiveBytes, validateThemeProject } from './validator';
import { buildAndroidProjectUint8Array, buildKthemeUint8Array, importKthemeFromBytes } from './packagers';

it('catches white input on light iOS glass even when the declared field and 50% blend pass', async () => {
  const theme = cloneThemeProject(THEME_PRESETS[0].project);
  Object.assign(theme.colors, {
    chatBg: '#D5DFE5', inputBarBg: '#293C46', inputFieldBg: '#020B12',
    inputText: '#FBFDFE', inputAccent: '#FFFFFF',
  });
  const ios = await buildKthemeUint8Array(theme);
  for (const report of [
    await validateArchiveBytes('light.ktheme', ios),
    validateThemeProject(await importKthemeFromBytes(ios)),
  ]) {
    const issue = report.issues.find(i => i.id === 'contrast-input-accent');
    expect(issue).toMatchObject({ platform: 'ios', severity: 'warning', focusColorKey: 'inputAccent' });
    expect(issue?.title).toContain('리퀴드 글래스');
    expect(issue?.autoFix).toBeUndefined();
  }
  const android = await validateArchiveBytes('light.zip', await buildAndroidProjectUint8Array(theme));
  expect(android.issues.some(i => i.id.startsWith('contrast-input'))).toBe(false);

  Object.assign(theme.colors, {
    inputBarBg: '#DCE5EB', inputFieldBg: '#FBFDFE', inputText: '#10212B', inputAccent: '#10212B',
  });
  const fixed = await validateArchiveBytes('fixed.ktheme', await buildKthemeUint8Array(theme));
  expect(fixed.issues.some(i => i.id.startsWith('contrast-input'))).toBe(false);
});

it('keeps dark glass dark and checks the iOS glass surface even without a field declaration', async () => {
  const theme = cloneThemeProject(THEME_PRESETS[1].project);
  theme.colors.inputAccent = '#FFFFFF';
  const check = async () => {
    const css = generateIosCss(theme).replace(/-ios-input-field-background-color:[^;]+;/, '');
    const zip = new JSZip().file('KakaoTalkTheme.css', css);
    const report = await validateArchiveBytes('glass.ktheme', await zip.generateAsync({ type: 'uint8array' }));
    return report.issues.find(i => i.id === 'contrast-input-accent');
  };
  expect(await check()).toBeUndefined();
  theme.colors.inputAccent = '#111111';
  expect((await check())?.title).toContain('리퀴드 글래스');
});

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

it('still checks the half-transparent field when both opaque and glass backgrounds pass', () => {
  const theme = cloneThemeProject(THEME_PRESETS[0].project);
  Object.assign(theme.colors, { inputFieldBg: '#000000', chatBg: '#FFFFFF', inputAccent: '#767676' });
  const issue = validateThemeProject(theme).issues.find(i => i.id === 'contrast-input-accent');
  expect(issue?.detail).toContain('50%');
  expect(issue?.autoFix).toBeUndefined();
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
