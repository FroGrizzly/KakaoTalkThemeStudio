import JSZip from 'jszip';
import { expect, it } from 'vitest';
import { getContrastRatio, getDeltaE, suggestDistinctState } from './colorUtils';
import { buildKthemeUint8Array, importKthemeFromBytes } from './packagers';
import { cloneThemeProject, THEME_PRESETS } from './presets';
import { STATE_MIN_DELTA_E, STATE_RULES, validateArchiveBytes, validateThemeProject } from './validator';

it('measures CIE76 distance after alpha compositing and ignores malformed hex', () => {
  expect(getDeltaE('#000', '#fff')).toBeCloseTo(100, 2);
  expect(getDeltaE('#00000000', '#fff')).toBe(0);
  expect(getDeltaE('invalid', '#fff')).toBeNull();
  expect(getDeltaE('#253352', '#2E3E63')).toBeCloseTo(6, 1);
  expect(suggestDistinctState('#fff', 8, { fgHex: '#fff', minRatio: 4.5 })).not.toBeNull();
  expect(suggestDistinctState('#fff', 8, { fgHex: '#000', minRatio: 21 })).toBeNull();
});

it.each(STATE_RULES)('warns and suggests a distinguishable state for $id', (rule) => {
  const theme = cloneThemeProject(THEME_PRESETS[0].project);
  const colors = theme.colors;
  colors[rule.stateKey] = colors[rule.baseKey];
  const issue = validateThemeProject(theme).issues.find((item) => item.id === rule.id);
  expect(issue?.severity).toBe('warning');
  const fix = issue?.autoFix;
  if (fix?.type !== 'fix-color') throw new Error('Missing state color fix');
  expect(fix.key).toBe(rule.stateKey);
  expect(getDeltaE(colors[rule.baseKey], fix.suggestedColor)).toBeGreaterThanOrEqual(STATE_MIN_DELTA_E);
  if (rule.keep) {
    expect(getContrastRatio(colors[rule.keep.key], fix.suggestedColor)).toBeGreaterThanOrEqual(rule.keep.minRatio);
  }
  colors[fix.key] = fix.suggestedColor;
  expect(validateThemeProject(theme).issues.some((i) => i.id === rule.id)).toBe(false);
});

it('checks text on pressed bubbles separately from the normal fill', async () => {
  const theme = cloneThemeProject(THEME_PRESETS[0].project);
  theme.colors.receiveBubblePressedBg = theme.colors.receiveBubbleText;
  expect(validateThemeProject(theme).issues.map((i) => i.id)).toContain('contrast-receive-bubble-pressed');
  const bytes = await buildKthemeUint8Array(theme);
  const report = await validateArchiveBytes('contrast.ktheme', bytes);
  expect(report.issues.some((i) => i.id.startsWith('ios-contrast-pressed-receive'))).toBe(true);
});

it('detects a single indistinguishable grouped bubble at 2x', async () => {
  const zip = await JSZip.loadAsync(await buildKthemeUint8Array(THEME_PRESETS[0].project));
  const location = 'Images/chatroomBubbleSend02Selected@2x.png';
  zip.file(location, await zip.file('Images/chatroomBubbleSend02@2x.png')!.async('uint8array'));
  const report = await validateArchiveBytes('group.ktheme', await zip.generateAsync({ type: 'uint8array' }));
  expect(report.issues).toContainEqual(expect.objectContaining({ severity: 'warning', location }));
});

it.each(THEME_PRESETS)('keeps $id accessible through iOS export and reimport', async ({ project }) => {
  const bytes = await buildKthemeUint8Array(project);
  const archive = await validateArchiveBytes('preset.ktheme', bytes);
  const restored = validateThemeProject(await importKthemeFromBytes(bytes));
  for (const r of [archive, restored]) {
    expect(r.issues.filter((i) => i.severity !== 'info')).toEqual([]);
  }
});
