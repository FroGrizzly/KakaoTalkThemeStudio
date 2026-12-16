import JSZip from 'jszip';
import { expect, it } from 'vitest';
import { prepareGlassBackdrop, sampleGlassBackdrop } from './glassBackdrop';
import { resolveInputSurfaces } from './inputContrast';
import { generateIosCss } from './iosCssParser';
import { importKthemeFromBytes } from './packagers';
import { bytesToDataUrl, encodeRgbaToPng } from './pngUtils';
import { cloneThemeProject, THEME_PRESETS } from './presets';
import { validateArchiveBytes, validateThemeProject } from './validator';

function bands(start: number, end: number, alpha = 255) {
  const rgba = new Uint8Array(100 * 100 * 4).fill(255);
  for (let i = start * 100; i < end * 100; i++) rgba.set([0, 0, 0, alpha], i * 4);
  return encodeRgbaToPng(rgba, 100, 100);
}

it.each([
  ['keyboard', 51, 60, '키보드 열림', 'chatroomBgImage.png'],
  ['bottom', 84, 97, '키보드 닫힘', 'chatroomBgImage.png'],
  ['keyboard', 51, 60, '키보드 열림', 'sky.PNG'],
  ['bottom', 84, 97, '키보드 닫힘', '달 (1)+.png'],
] as const)('catches poor %s contrast at %i–%i on a 2x image (%s, %s)', async (mode, start, end, label, filename) => {
  const theme = cloneThemeProject(THEME_PRESETS[0].project);
  Object.assign(theme.colors, { inputAccent: '#555555', chatBg: '#FFFFFF' });
  const white = bands(0, 0);
  theme.assets.chatBgImage = {
    slot: 'chatBgImage', fileName: 'bg.png', width: 100, height: 100, byteSize: white.length,
    dataUrl: bytesToDataUrl(white, 'image/png'),
  };
  const css = generateIosCss(theme).replace('chatroomBgImage.png', filename);
  const zip = new JSZip().file('KakaoTalkTheme.css', css)
    .file('Images/chatroomBgImage@3x.png', white)
    .file('Images/' + filename.replace('.', '@2x.'), bands(start, end))
    .file('Images/' + filename.replace('.', '@3x.'), white);
  const bytes = await zip.generateAsync({ type: 'uint8array' });
  for (const report of [
    await validateArchiveBytes('theme.ktheme', bytes),
    validateThemeProject(await importKthemeFromBytes(bytes)),
  ]) {
    expect(report.issues.some(i => i.id.startsWith('ios-dangling-ref-' + filename))).toBe(false);
    expect(report.iosInputContrast?.off).toBeGreaterThan(4.5);
    expect(report.iosInputContrast?.glass).toBeGreaterThan(4.5);
    expect(report.iosInputContrast?.[mode]).toBeLessThan(4.5);
    const issue = report.issues.find(i => i.id === 'contrast-input-accent');
    expect(issue?.title).toContain(label);
    expect(issue?.detail).toContain('@2x');
  }
});

it('flags a declared wallpaper when no image can be sampled', async () => {
  const bytes = await new JSZip()
    .file('KakaoTalkTheme.css', "BackgroundStyle-ChatRoom { -ios-background-image: 'missing.jpg'; }")
    .generateAsync({ type: 'uint8array' });
  const report = await validateArchiveBytes('missing.ktheme', bytes);
  expect(report.issues.some(i => i.id === 'ios-glass-missing-background')).toBe(true);
});

it('does not silently skip an unreadable 2x wallpaper in a Studio project', async () => {
  const project = cloneThemeProject(THEME_PRESETS[0].project);
  const white = bands(0, 0);
  project.assets.chatBgImage = {
    slot: 'chatBgImage', fileName: 'bg.png', width: 100, height: 100, byteSize: white.length,
    dataUrl: bytesToDataUrl(white, 'image/png'), dataUrl2x: 'data:image/png;base64,AQID',
  };
  await prepareGlassBackdrop(project.assets.chatBgImage);
  const report = validateThemeProject(project);
  expect(report.iosInputContrast?.keyboard).toBeGreaterThan(4.5);
  expect(report.issues.some(i => i.id === 'ios-glass-missing-background')).toBe(true);
});

it('composites transparent pixels on the current chat background without changing the stored sample', async () => {
  const samples = await sampleGlassBackdrop(bands(0, 100, 0), 'transparent.png');
  expect(samples.length).toBeGreaterThan(0);
  for (const chatBg of ['#112233', '#FFFFFF']) {
    const { ios, glass } = resolveInputSurfaces({ chatBg }, 'light', samples);
    expect(ios.every(s => s.bg === glass?.bg)).toBe(true);
  }
});

it('still checks the ordinary field when the glass tint is readable', () => {
  const project = cloneThemeProject(THEME_PRESETS[0].project);
  Object.assign(project.colors, { inputAccent: '#111111', inputFieldBg: '#111111', chatBg: '#FFFFFF' });
  const report = validateThemeProject(project);
  expect(report.iosInputContrast?.off).toBe(1);
  expect(report.iosInputContrast?.glass).toBeGreaterThan(4.5);
  expect(report.issues.some(i => i.id === 'contrast-input-accent')).toBe(true);
});
