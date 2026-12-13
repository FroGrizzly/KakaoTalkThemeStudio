import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { generateIosCss } from './iosCssParser';
import { cloneThemeProject, THEME_PRESETS } from './presets';
import { validateArchiveBytes, validateThemeProject } from './validator';

async function validateCssArchive(css: string) {
  const zip = new JSZip();
  zip.file('KakaoTalkTheme.css', css);
  return validateArchiveBytes('sample.ktheme', await zip.generateAsync({ type: 'uint8array' }));
}

describe('header, filter chip, and in-app push contrast lint', () => {
  it('catches invisible iOS header, unselected chip, and dark in-app push banner on light theme (Zena Trot v1.0.1 regression)', async () => {
    const project = cloneThemeProject(THEME_PRESETS[0].project);
    project.meta.styleMode = 'light';
    project.colors.mainBg = '#FFF8E9';
    project.colors.headerBg = '#660E23';
    project.colors.headerText = '#FFF8E9';
    project.colors.headerIcon = '#FFDB97';

    const studioReport = validateThemeProject(project);
    const studioIds = studioReport.issues.map((i) => i.id);
    expect(studioIds).toContain('contrast-header-main-bg');
    expect(studioIds).toContain('contrast-header-icon-main-bg');
    expect(studioIds).toContain('contrast-header-chip');
    expect(studioIds).toContain('contrast-inapp-push-fallback');

    const legacyCss = `
ManifestStyle {
  -kakaotalk-theme-name: 'Zena Trot Legacy';
  -kakaotalk-theme-version: '1.0.1';
  -kakaotalk-theme-id: 'com.kakao.talk.theme.rescenezenatrot';
  -kakaotalk-theme-style: 'light';
}
HeaderStyle-Main {
  background-color: #660E23;
  -ios-text-color: #FFF8E9;
  -ios-title-color: #FFF8E9;
  -ios-icon-color: #FFDB97;
}
MainViewStyle-Primary {
  background-color: #FFF8E9;
  -ios-text-color: #3B161E;
}
BackgroundStyle-MessageNotificationBar {
  background-color: #660E23;
}
`;
    const iosReport = await validateCssArchive(legacyCss);
    const iosIds = iosReport.issues.map((i) => i.id);
    expect(iosIds).toContain('contrast-header-main-bg');
    expect(iosIds).toContain('contrast-header-icon-main-bg');
    expect(iosIds).toContain('contrast-header-chip');
    expect(iosIds).toContain('contrast-inapp-push-fallback');
  });

  it('catches low-contrast explicit -ios-tab-text-color and LabelStyle-MessageNotificationBar* in iOS CSS', async () => {
    const css = `
ManifestStyle {
  -kakaotalk-theme-name: 'Explicit Bad Chip & Push';
  -kakaotalk-theme-version: '1.0.0';
  -kakaotalk-theme-id: 'com.kakao.talk.theme.explicitbad';
  -kakaotalk-theme-style: 'light';
}
HeaderStyle-Main {
  -ios-text-color: #2B3035;
  -ios-tab-text-color: #EAEAEA;
}
MainViewStyle-Primary {
  background-color: #FFFFFF;
  -ios-text-color: #2B3035;
}
BackgroundStyle-MessageNotificationBar {
  background-color: #660E23;
}
LabelStyle-MessageNotificationBarName {
  -ios-text-color: #221014;
}
LabelStyle-MessageNotificationBarMessage {
  -ios-text-color: #3B161E;
}
`;
    const report = await validateCssArchive(css);
    const ids = report.issues.map((i) => i.id);
    expect(ids).toContain('contrast-header-chip');
    expect(ids).toContain('contrast-inapp-push-name');
    expect(ids).toContain('contrast-inapp-push-message');
  });

  it('emits official tab-text and MessageNotificationBar label selectors and passes cleanly when header matches light mainBg', async () => {
    const project = cloneThemeProject(THEME_PRESETS[0].project);
    project.meta.styleMode = 'light';
    project.colors.mainBg = '#FFF8E9';
    project.colors.headerBg = '#FFF8E9';
    project.colors.headerText = '#3B161E';
    project.colors.headerIcon = '#8E1935';

    const css = generateIosCss(project);
    expect(css).toContain('-ios-tab-text-color: #3B161E;');
    expect(css).toContain('LabelStyle-MessageNotificationBarName');
    expect(css).toContain('LabelStyle-MessageNotificationBarMessage');

    const studioReport = validateThemeProject(project);
    expect(studioReport.issues.filter((i) => i.id.startsWith('contrast-header') || i.id.startsWith('contrast-inapp-push'))).toEqual([]);

    const iosReport = await validateCssArchive(css);
    expect(iosReport.issues.filter((i) => i.id.startsWith('contrast-header') || i.id.startsWith('contrast-inapp-push'))).toEqual([]);
    expect(iosReport.issues.filter((i) => i.id.startsWith('ios-unknown-selector'))).toEqual([]);
  });

  it('passes cleanly for all built-in studio presets (light and dark)', () => {
    for (const preset of THEME_PRESETS) {
      const report = validateThemeProject(cloneThemeProject(preset.project));
      const newWarnings = report.issues.filter(
        (i) => i.id.startsWith('contrast-header') || i.id.startsWith('contrast-inapp-push'),
      );
      expect(newWarnings, preset.id).toEqual([]);
    }
  });
});
