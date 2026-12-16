import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { generateAndroidColorsXml, generateAndroidManifestXml, parseBinaryAxml } from './androidParsers';
import { renderBubblePng } from './assetRenderer';
import { buildColorEntries, buildImageEntries, buildVersionEntries, searchGuideEntries } from './guideReference';
import { compatNotesFor } from './kakaoVersionCompat';
import { THEME_SYMPTOMS, troubleshootReport } from './themeTroubleshoot';
import {
  cssHexToAndroidHex,
  getContrastRatio,
  isSuspiciousAndroidAlphaOrder,
  suggestAccessibleForeground,
} from './colorUtils';
import {
  clampNormalizedPan,
  computeFaceAutoCrop,
  computeSalienceCentroid,
  getOrientedDimensions,
  mapOrientedPointToCropFrame,
  mergeFaceBoxes,
} from './cropMath';
import {
  isPublicGalleryEntry,
  isTrustedThemeUrl,
  parseGithubRepoSpec,
  validateRegistryList,
} from './galleryTypes';
import {
  extractIosBubbleImageMetrics,
  extractThemeFromIosCss,
  generateIosCss,
  parseKakaoCss,
} from './iosCssParser';
import {
  buildShareableRepoUrl,
  buildThemeRegistrationIssueUrl,
} from './localGallery';
import {
  buildAndroidProjectUint8Array,
  buildKthemeUint8Array,
  importKthemeFromBytes,
} from './packagers';
import {
  bytesToDataUrl,
  decodePngRgba,
  encodeRgbaToPng,
  inspectNinePatchRgba,
  inspectPngBytes,
  samplePngCenterHex,
} from './pngUtils';
import { cloneThemeProject, THEME_PRESETS } from './presets';
import { computePreviewFitScale } from './previewFit';
import { THEME_IMAGE_SPECS } from './themeImageSpecs';
import { formatReportMarkdown, validateArchiveBytes, validateThemeProject } from './validator';

describe('colorUtils', () => {
  it('computes accurate WCAG 2.1 contrast ratios', () => {
    expect(getContrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 1);
    expect(getContrastRatio('#191919', '#FEE500')).toBeGreaterThan(10);
    expect(getContrastRatio('#CCCCCC', '#FFFFFF')).toBeLessThan(2);
  });

  it('suggests accessible foreground color meeting target ratio', () => {
    const fixed = suggestAccessibleForeground('#CCCCCC', '#FFFFFF', 4.5);
    expect(getContrastRatio(fixed, '#FFFFFF') ?? 0).toBeGreaterThanOrEqual(4.5);
  });

  it('converts CSS #RRGGBBAA to Android #AARRGGBB and flags suspicious alpha order', () => {
    expect(cssHexToAndroidHex('#11223380')).toBe('#80112233');
    expect(cssHexToAndroidHex('#FEE500')).toBe('#FEE500');
    expect(isSuspiciousAndroidAlphaOrder('#FFFFFF80')).toBe(true);
    expect(isSuspiciousAndroidAlphaOrder('#80FFFFFF')).toBe(false);
  });
});

describe('iosCssParser', () => {
  it('parses generated KakaoTalkTheme.css with zero syntax errors', () => {
    const preset = THEME_PRESETS[0].project;
    const css = generateIosCss(preset);
    const parsed = parseKakaoCss(css);
    expect(parsed.errors).toEqual([]);
    expect(parsed.manifest['-kakaotalk-theme-id']).toBe(preset.meta.themeId);
    expect(parsed.manifest['-kakaotalk-theme-name']).toBe(preset.meta.name);
    expect(parsed.referencedImages.some((r) => r.fileName === 'chatroomBubbleSend01.png')).toBe(true);
  });

  it('reports line/column syntax errors for malformed CSS', () => {
    const broken = `ManifestStyle {\n  -kakaotalk-theme-name: 'Test'\n}\nHeaderStyle-Main {\n  background-color: #FFF;`;
    const parsed = parseKakaoCss(broken);
    expect(parsed.errors.length).toBeGreaterThanOrEqual(2);
  });

  it('round-trips ThemeProject via CSS extraction', () => {
    const src = THEME_PRESETS[1].project;
    const css = generateIosCss(src);
    const restored = extractThemeFromIosCss(css);
    expect(restored.meta.themeId).toBe(src.meta.themeId);
    expect(restored.meta.styleMode).toBe('dark');
    expect(restored.colors.chatBg).toBe(src.colors.chatBg);
    expect(restored.colors.sendBubbleText).toBe(src.colors.sendBubbleText);
  });
});

describe('pngUtils & 9-patch border checker', () => {
  it('encodes valid PNG and reads IHDR dimensions back', () => {
    const rgba = new Uint8ClampedArray(16 * 12 * 4).fill(255);
    const png = encodeRgbaToPng(rgba, 16, 12);
    const info = inspectPngBytes(png);
    expect(info.isPng).toBe(true);
    expect(info.width).toBe(16);
    expect(info.height).toBe(12);
    expect(info.hasNinePatchChunk).toBe(false);
  });

  it('validates 9-patch outer 1px border pixels accurately', () => {
    const w = 10;
    const h = 10;
    const validRgba = new Uint8ClampedArray(w * h * 4);
    // Top stretch marker (x=4..5, y=0)
    for (let x = 4; x <= 5; x += 1) {
      validRgba[(0 * w + x) * 4 + 3] = 255;
    }
    // Left stretch marker (x=0, y=4..5)
    for (let y = 4; y <= 5; y += 1) {
      validRgba[(y * w + 0) * 4 + 3] = 255;
    }
    expect(inspectNinePatchRgba(validRgba, w, h).valid).toBe(true);

    // Corrupt corner pixel (0,0) with non-zero alpha
    const brokenRgba = new Uint8ClampedArray(validRgba);
    brokenRgba[3] = 255;
    const res = inspectNinePatchRgba(brokenRgba, w, h);
    expect(res.valid).toBe(false);
    expect(res.invalidCornerCount).toBe(1);
  });
});

describe('Built-in presets & live ThemeProject validator', () => {
  it('passes all 4 built-in presets with zero errors and zero warnings', () => {
    for (const preset of THEME_PRESETS) {
      const report = validateThemeProject(preset.project);
      expect(report.summary.errors, `${preset.id} errors`).toBe(0);
      expect(report.summary.warnings, `${preset.id} warnings`).toBe(0);
    }
  });

  it('flags low contrast and provides an auto-fix that resolves the warning', () => {
    const theme = cloneThemeProject(THEME_PRESETS[0].project);
    theme.colors.sendBubbleText = '#FFF599'; // very low contrast on #FEE500
    const report = validateThemeProject(theme);
    const contrastIssue = report.issues.find((i) => i.id === 'contrast-send-bubble');
    expect(contrastIssue).toBeDefined();
    expect(contrastIssue?.autoFix?.type).toBe('fix-color');
    if (contrastIssue?.autoFix?.type === 'fix-color') {
      theme.colors[contrastIssue.autoFix.key] = contrastIssue.autoFix.suggestedColor;
    }
    const after = validateThemeProject(theme);
    expect(after.issues.find((i) => i.id === 'contrast-send-bubble')).toBeUndefined();
  });
});

describe('End-to-end packagers & archive validator', () => {
  it('builds a valid iOS .ktheme archive and validates it with 0 errors and 0 warnings', async () => {
    const theme = THEME_PRESETS[0].project;
    const bytes = await buildKthemeUint8Array(theme);
    const report = await validateArchiveBytes('classic-amber.ktheme', bytes);
    expect(report.kind).toBe('ios-ktheme');
    expect(report.summary.errors).toBe(0);
    expect(report.summary.warnings).toBe(0);
    expect(report.canImportToStudio).toBe(true);
    expect(report.detectedMeta?.themeId).toBe(theme.meta.themeId);

    // Reverse import back into Studio
    const imported = await importKthemeFromBytes(bytes);
    expect(imported.meta.name).toBe(theme.meta.name);
    expect(imported.assets.themeIcon?.width).toBe(162);
    expect(imported.assets.themeIcon?.height).toBe(162);
  });

  it('detects nested root folder, missing @3x pair, and dangling CSS image refs in .ktheme', async () => {
    const zip = new JSZip();
    zip.file('__MACOSX/._KakaoTalkTheme.css', 'junk');
    zip.file(
      'MyFolder/KakaoTalkTheme.css',
      `ManifestStyle {
  -kakaotalk-theme-name: 'Broken';
  -kakaotalk-theme-version: '1.0.0';
  -kakaotalk-theme-id: 'com.kakao.talk.theme.sample';
}
MessageCellStyle-Send {
  -ios-background-image: 'missingBubble.png' 8px 12px 8px 12px;
}`,
    );
    const tinyPng = encodeRgbaToPng(new Uint8ClampedArray(20 * 20 * 4).fill(255), 20, 20);
    zip.file('MyFolder/Images/commonIcoTheme.png', tinyPng);
    zip.file('MyFolder/Images/chatroomBubbleSend01@2x.png', tinyPng);

    const bytes = await zip.generateAsync({ type: 'uint8array' });
    const report = await validateArchiveBytes('broken.ktheme', bytes);
    expect(report.issues.some((i) => i.id === 'ios-nested-root')).toBe(true);
    expect(report.issues.some((i) => i.id === 'archive-macos-junk')).toBe(true);
    expect(report.issues.some((i) => i.id === 'ios-sample-id')).toBe(true);
    expect(report.issues.some((i) => i.id === 'ios-dim-mismatch-commonIcoTheme')).toBe(true);
    expect(report.issues.some((i) => i.id === 'ios-retina-pair-chatroomBubbleSend01')).toBe(true);
    expect(report.issues.some((i) => i.id.startsWith('ios-dangling-ref-missingBubble.png'))).toBe(
      true,
    );
  });

  it('builds a valid Android Gradle project ZIP and validates it with 0 errors and 0 warnings', async () => {
    const theme = THEME_PRESETS[2].project;
    const bytes = await buildAndroidProjectUint8Array(theme, { includeGithubWorkflow: true });
    const report = await validateArchiveBytes('sage-paper-android.zip', bytes);
    expect(report.kind).toBe('android-project');
    expect(report.summary.errors).toBe(0);
    expect(report.summary.warnings).toBe(0);
    expect(report.detectedMeta?.themeId).toBe(theme.meta.themeId);
    expect(report.detectedMeta?.exported).toBe(true);
    expect(report.detectedMeta?.hasThemeIntentFilter).toBe(true);

    const zip = await JSZip.loadAsync(bytes);
    expect(zip.files['.github/workflows/build-apk.yml']).toBeDefined();
    expect(zip.files['app/src/main/theme/drawable-xxhdpi/theme_chatroom_bubble_me_01_image.9.png']).toBeDefined();
  });

  it('validates a synthetic APK with binary AXML string pool and signing block detection', async () => {
    // Construct minimal valid RES_XML_TYPE (0x0003) + RES_STRING_POOL_TYPE (0x0001) UTF-8
    const strings = [
      'com.kakao.talk.theme.action.MAIN',
      'com.kakao.talk.theme.intent.action.THEME_BUNDLE',
      'exported',
      'manifest',
      'package',
      'com.kakao.talk.theme.other',
      'com.kakao.talk.theme.demoapk',
      'org.example.notatheme',
    ];
    const encodedStrings = strings.map((s) => {
      const b = new TextEncoder().encode(s);
      const out = new Uint8Array(2 + b.length + 1);
      out[0] = b.length;
      out[1] = b.length;
      out.set(b, 2);
      out[2 + b.length] = 0;
      return out;
    });
    const totalStrBytes = encodedStrings.reduce((acc, s) => acc + s.length, 0);
    const poolHeaderSize = 28;
    const offsetsSize = strings.length * 4;
    const stringsStart = poolHeaderSize + offsetsSize;
    const poolSize = Math.ceil((stringsStart + totalStrBytes) / 4) * 4;
    const root = 8 + poolSize;
    const totalAxmlSize = root + 56;

    const axml = new Uint8Array(totalAxmlSize);
    const view = new DataView(axml.buffer);
    view.setUint16(0, 0x0003, true); // RES_XML_TYPE
    view.setUint16(2, 8, true); // headerSize
    view.setUint32(4, totalAxmlSize, true);

    view.setUint16(8, 0x0001, true); // RES_STRING_POOL_TYPE
    view.setUint16(10, poolHeaderSize, true);
    view.setUint32(12, poolSize, true);
    view.setUint32(16, strings.length, true); // stringCount
    view.setUint32(20, 0, true); // styleCount
    view.setUint32(24, 1 << 8, true); // UTF-8 flag
    view.setUint32(28, stringsStart, true);
    view.setUint32(32, 0, true);

    let cursor = 0;
    for (let i = 0; i < encodedStrings.length; i += 1) {
      view.setUint32(8 + poolHeaderSize + i * 4, cursor, true);
      axml.set(encodedStrings[i], 8 + stringsStart + cursor);
      cursor += encodedStrings[i].length;
    }

    // RES_XML_START_ELEMENT_TYPE, one unqualified attribute with a typed string value.
    view.setUint16(root, 0x0102, true);
    view.setUint16(root + 2, 16, true);
    view.setUint32(root + 4, 56, true);
    view.setUint32(root + 16, 0xffffffff, true);
    view.setUint32(root + 20, strings.indexOf('manifest'), true);
    view.setUint16(root + 24, 20, true);
    view.setUint16(root + 26, 20, true);
    view.setUint16(root + 28, 1, true);
    view.setUint32(root + 36, 0xffffffff, true);
    view.setUint32(root + 40, strings.indexOf('package'), true);
    view.setUint32(root + 44, 0xffffffff, true);
    view.setUint16(root + 48, 8, true);
    view.setUint8(root + 51, 3);
    view.setUint32(root + 52, strings.indexOf('org.example.notatheme'), true);
    expect(parseBinaryAxml(axml).packageName).toBe('org.example.notatheme');
    view.setUint32(root + 52, strings.indexOf('com.kakao.talk.theme.demoapk'), true);

    const zip = new JSZip();
    zip.file('AndroidManifest.xml', axml);
    zip.file('resources.arsc', new Uint8Array([0x02, 0x00, 0x0c, 0x00]));
    zip.file('META-INF/CERT.SF', 'Signature-Version: 1.0');
    zip.file('META-INF/CERT.RSA', new Uint8Array([0x30, 0x82]));

    const apkBytes = await zip.generateAsync({ type: 'uint8array' });
    const report = await validateArchiveBytes('demo.apk', apkBytes);
    expect(report.kind).toBe('android-apk');
    expect(report.summary.errors).toBe(0);
    expect(report.detectedMeta?.themeId).toBe('com.kakao.talk.theme.demoapk');
    expect(report.detectedMeta?.signedBlockDetected).toBe(true);

    const md = formatReportMarkdown(report);
    expect(md).toContain('demo.apk');
    expect(md).toContain('com.kakao.talk.theme.demoapk');
  });
});

describe('cropMath & face-centering geometry', () => {
  it('computes oriented dimensions and clamps pan with zero blank margins', () => {
    expect(getOrientedDimensions(1200, 800, 0)).toEqual({ width: 1200, height: 800 });
    expect(getOrientedDimensions(1200, 800, 90)).toEqual({ width: 800, height: 1200 });

    const clamped = clampNormalizedPan(5.0, -5.0, 1200, 800, 360, 360, 1.0);
    // Cover scale on 1200x800 -> 360x360 gives drawW=540, drawH=360 => maxNormX=(540-360)/2/360=0.25, maxNormY=0
    expect(clamped.normOffsetX).toBeCloseTo(0.25, 4);
    expect(clamped.normOffsetY).toBeCloseTo(0, 4);
  });

  it('centers face eye-line onto slot safe anchor without exposing margins', () => {
    const spec = THEME_IMAGE_SPECS.passcodeBgImage;
    const face = {
      x: 0.62,
      y: 0.3,
      w: 0.18,
      h: 0.16,
      score: 0.95,
      rightEye: { x: 0.68, y: 0.36 },
      leftEye: { x: 0.74, y: 0.36 },
    };
    const safeRes = computeFaceAutoCrop({
      face,
      srcW: 2000,
      srcH: 2000,
      rotation: 0,
      targetW: spec.targetWidth,
      targetH: spec.targetHeight,
      safeX: spec.faceAnchor.safeX,
      safeEyeY: spec.faceAnchor.safeEyeY,
      targetFaceFill: spec.faceAnchor.targetFaceFill,
      alignMode: 'safe-zone',
    });

    const mappedEye = mapOrientedPointToCropFrame({
      u: 0.71,
      v: 0.36,
      srcW: 2000,
      srcH: 2000,
      rotation: 0,
      targetW: spec.targetWidth,
      targetH: spec.targetHeight,
      zoom: safeRes.zoom,
      normOffsetX: safeRes.normOffsetX,
      normOffsetY: safeRes.normOffsetY,
    });
    // iOS passcodeBgImage covers only the upper panel above the keypad (1170x1440, ratio ~1.23);
    // safeEyeY is 0.56 (below title & 4 bullets), keeping eyes cleanly in middle-lower safe zone
    expect(spec.targetHeight / spec.targetWidth).toBeLessThan(1.5);
    expect(mappedEye.y).toBeGreaterThan(0.42);
    expect(mappedEye.y).toBeLessThan(0.72);
    expect(mappedEye.x).toBeGreaterThan(0.35);
    expect(mappedEye.x).toBeLessThan(0.65);
  });

  it('merges multiple face bounding boxes cleanly', () => {
    const merged = mergeFaceBoxes([
      { x: 0.2, y: 0.3, w: 0.1, h: 0.15, score: 0.9 },
      { x: 0.6, y: 0.25, w: 0.15, h: 0.2, score: 0.8 },
    ]);
    expect(merged?.x).toBeCloseTo(0.2, 4);
    expect(merged?.y).toBeCloseTo(0.25, 4);
    expect(merged?.w).toBeCloseTo(0.55, 4);
    expect(merged?.h).toBeCloseTo(0.2, 4);
  });

  it('estimates salience centroid toward an off-center high-contrast subject', () => {
    const w = 64;
    const h = 64;
    const rgba = new Uint8ClampedArray(w * h * 4);
    // Uniform dark background
    for (let i = 0; i < w * h; i += 1) rgba[i * 4 + 3] = 255;
    // Bright square centered near (0.75, 0.3)
    for (let y = 12; y < 28; y += 1) {
      for (let x = 40; x < 56; x += 1) {
        const o = (y * w + x) * 4;
        rgba[o] = 255;
        rgba[o + 1] = 255;
        rgba[o + 2] = 255;
      }
    }
    const c = computeSalienceCentroid(rgba, w, h);
    expect(c.u).toBeGreaterThan(0.6);
    expect(c.v).toBeLessThan(0.42);
  });
});

describe('Multi-scale cropped assets & platform-specific packaging', () => {
  it('exports @3x/@2x paired custom assets cleanly for iOS and Android (omitting splash on iOS)', async () => {
    const theme = cloneThemeProject(THEME_PRESETS[0].project);
    const makePngUrl = (w: number, h: number) =>
      bytesToDataUrl(encodeRgbaToPng(new Uint8ClampedArray(w * h * 4).fill(200), w, h));

    theme.assets.defaultProfile = {
      slot: 'defaultProfile',
      fileName: 'profile.png',
      dataUrl: makePngUrl(36, 36),
      width: 36,
      height: 36,
      byteSize: 2048,
      dataUrl2x: makePngUrl(24, 24),
      width2x: 24,
      height2x: 24,
    };
    theme.assets.tabBarBgImage = {
      slot: 'tabBarBgImage',
      fileName: 'tabbg.png',
      dataUrl: makePngUrl(90, 18),
      width: 90,
      height: 18,
      byteSize: 2048,
      dataUrl2x: makePngUrl(60, 12),
      width2x: 60,
      height2x: 12,
    };
    theme.assets.splashImage = {
      slot: 'splashImage',
      fileName: 'splash.png',
      dataUrl: makePngUrl(36, 64),
      width: 36,
      height: 64,
      byteSize: 2048,
      dataUrl2x: makePngUrl(24, 42),
      width2x: 24,
      height2x: 42,
    };

    const iosBytes = await buildKthemeUint8Array(theme);
    const iosZip = await JSZip.loadAsync(iosBytes);
    expect(iosZip.files['Images/profileImg01@3x.png']).toBeDefined();
    expect(iosZip.files['Images/profileImg01@2x.png']).toBeDefined();
    expect(iosZip.files['Images/maintabBgImage@3x.png']).toBeDefined();
    expect(iosZip.files['Images/maintabBgImage@2x.png']).toBeDefined();
    expect(Object.keys(iosZip.files).some((k) => k.includes('splash'))).toBe(false);

    const iosReport = await validateArchiveBytes('custom-assets.ktheme', iosBytes);
    expect(iosReport.summary.errors).toBe(0);
    expect(iosReport.summary.warnings).toBe(0);

    const androidBytes = await buildAndroidProjectUint8Array(theme);
    const androidZip = await JSZip.loadAsync(androidBytes);
    expect(
      androidZip.files['app/src/main/theme/drawable-xxhdpi/theme_profile_01_image.png'],
    ).toBeDefined();
    // Android has no tab bar background image since the 26.9.0 guide (color only)
    expect(
      androidZip.files['app/src/main/theme/drawable-xxhdpi/theme_maintab_cell_image.png'],
    ).toBeUndefined();
    expect(
      androidZip.files['app/src/main/theme/drawable-xxhdpi/theme_splash_image.png'],
    ).toBeDefined();
    expect(
      androidZip.files['app/src/main/theme/drawable-xhdpi/theme_splash_image.png'],
    ).toBeDefined();

    const androidReport = await validateArchiveBytes('custom-assets-android.zip', androidBytes);
    expect(androidReport.summary.errors).toBe(0);
    expect(androidReport.summary.warnings).toBe(0);
  });
});

describe('SPI-style theme registry validator & remote URL helpers', () => {
  it('validates canonical sorted .git URLs and rejects duplicates or unsorted entries', () => {
    const ok = validateRegistryList([
      'https://github.com/Alpha/ThemeA.git',
      'https://github.com/FroGrizzly/KakaoTalkTheme-RESCENE-Liv.git',
    ]);
    expect(ok.valid).toBe(true);
    expect(ok.entries).toHaveLength(2);

    const unsorted = validateRegistryList([
      'https://github.com/Zeta/ThemeZ.git',
      'https://github.com/Alpha/ThemeA.git',
    ]);
    expect(unsorted.valid).toBe(false);
    expect(unsorted.errors.some((e) => e.includes('정렬'))).toBe(true);

    const dup = validateRegistryList([
      'https://github.com/FroGrizzly/KakaoTalkTheme-RESCENE-Liv.git',
      'https://github.com/frogrizzly/kakaotalktheme-rescene-liv.git',
    ]);
    expect(dup.valid).toBe(false);
    expect(dup.errors.some((e) => e.includes('중복'))).toBe(true);

    const badUrl = validateRegistryList(['https://github.com/FroGrizzly/NoDotGit']);
    expect(badUrl.valid).toBe(false);
  });

  it('parses flexible GitHub repo specs and enforces trusted remote hosts', () => {
    expect(parseGithubRepoSpec('FroGrizzly/KakaoTalkTheme-RESCENE-Liv')?.fullName).toBe(
      'FroGrizzly/KakaoTalkTheme-RESCENE-Liv',
    );
    expect(
      parseGithubRepoSpec('https://github.com/FroGrizzly/KakaoTalkTheme-RESCENE-Liv.git')?.fullName,
    ).toBe('FroGrizzly/KakaoTalkTheme-RESCENE-Liv');
    expect(parseGithubRepoSpec('not-a-repo')).toBeNull();

    expect(
      isTrustedThemeUrl(
        'https://raw.githubusercontent.com/FroGrizzly/KakaoTalkTheme-RESCENE-Liv/main/ios/rescene-liv.ktheme',
      ),
    ).toBe(true);
    expect(isTrustedThemeUrl('https://frogrizzly.github.io/KakaoTalkThemeStudio/test.ktheme')).toBe(
      true,
    );
    expect(isTrustedThemeUrl('http://evil.example.com/theme.ktheme')).toBe(false);
  });

  it('flags 4-value bubble cap syntax, corner-slicing cap coords, and bare background-image as iOS errors', async () => {
    const badZip = new JSZip();
    badZip.file(
      'KakaoTalkTheme.css',
      `ManifestStyle {
  -kakaotalk-theme-name: 'BrokenCap';
  -kakaotalk-theme-version: '1.0.0';
  -kakaotalk-theme-id: 'com.kakao.talk.theme.brokencap';
}
BackgroundStyle-ChatRoom {
  background-color: #0F1526;
  background-image: 'chatroomBgImage.png';
}
MessageCellStyle-Send {
  -ios-background-image: 'chatroomBubbleSend01.png' 8px 12px 8px 12px;
  -ios-group-background-image: 'chatroomBubbleSend02.png' 6px 8px;
  -ios-title-edgeinsets: 2px 4px 2px 4px;
}`,
    );
    const bubble3x = encodeRgbaToPng(new Uint8ClampedArray(156 * 114 * 4).fill(255), 156, 114);
    const bubble2x = encodeRgbaToPng(new Uint8ClampedArray(104 * 76 * 4).fill(255), 104, 76);
    const icon162 = encodeRgbaToPng(new Uint8ClampedArray(162 * 162 * 4).fill(255), 162, 162);
    badZip.file('Images/commonIcoTheme.png', icon162);
    badZip.file('Images/chatroomBgImage@3x.png', bubble3x);
    badZip.file('Images/chatroomBgImage@2x.png', bubble2x);
    badZip.file('Images/chatroomBubbleSend01@3x.png', bubble3x);
    badZip.file('Images/chatroomBubbleSend01@2x.png', bubble2x);
    // A real rounded bubble: a cap inside the corner curve stretches the curve itself
    const roundedBubble = (scale: 2 | 3) =>
      renderBubblePng({
        bgColor: '#FEE500',
        bubbles: THEME_PRESETS[0].project.bubbles,
        side: 'send',
        withTail: false,
        scale,
      });
    badZip.file('Images/chatroomBubbleSend02@3x.png', roundedBubble(3));
    badZip.file('Images/chatroomBubbleSend02@2x.png', roundedBubble(2));
    const badReport = await validateArchiveBytes(
      'broken-bubble.ktheme',
      await badZip.generateAsync({ type: 'uint8array' }),
    );
    expect(badReport.issues.some((i) => i.id.startsWith('ios-bg-image-property-'))).toBe(true);
    expect(badReport.issues.some((i) => i.id.startsWith('ios-bubble-cap-count-'))).toBe(true);
    expect(badReport.issues.some((i) => i.id.startsWith('ios-bubble-cap-corner-'))).toBe(true);
    expect(badReport.issues.some((i) => i.id.startsWith('ios-edgeinsets-clip-'))).toBe(true);
  });

  it('hides private or explicitly hidden gallery entries from public listing', () => {
    expect(isPublicGalleryEntry({ visibility: 'public', hidden: false })).toBe(true);
    expect(isPublicGalleryEntry({})).toBe(true);
    expect(isPublicGalleryEntry({ visibility: 'private' })).toBe(false);
    expect(isPublicGalleryEntry({ visibility: 'public', hidden: true })).toBe(false);
    expect(isPublicGalleryEntry(null)).toBe(false);
  });

  it('recovers true send/receive bubble fill colors from PNGs when importing .ktheme', async () => {
    const theme = cloneThemeProject(THEME_PRESETS[0].project);
    theme.colors.sendBubbleBg = '#ECD25B';
    theme.colors.receiveBubbleBg = '#253352';
    const kthemeBytes = await buildKthemeUint8Array(theme);
    const restored = await importKthemeFromBytes(kthemeBytes);
    expect(restored.colors.sendBubbleBg).toBe('#ECD25B');
    expect(restored.colors.receiveBubbleBg).toBe('#253352');

    // Direct samplePngCenterHex check
    const solidRgba = new Uint8ClampedArray(16 * 16 * 4);
    for (let i = 0; i < 16 * 16; i += 1) {
      solidRgba[i * 4] = 0x25;
      solidRgba[i * 4 + 1] = 0x33;
      solidRgba[i * 4 + 2] = 0x52;
      solidRgba[i * 4 + 3] = 0xff;
    }
    expect(await samplePngCenterHex(encodeRgbaToPng(solidRgba, 16, 16))).toBe('#253352');
  });

  it('round-trips custom passcode bullets and keypad pressed highlight in .ktheme', async () => {
    const theme = cloneThemeProject(THEME_PRESETS[0].project);
    const makePngUrl = (w: number, h: number, fill: number) =>
      bytesToDataUrl(encodeRgbaToPng(new Uint8ClampedArray(w * h * 4).fill(fill), w, h));

    theme.assets.passcodeBullet1 = {
      slot: 'passcodeBullet1',
      fileName: 'passcodeImgCode1@3x.png',
      dataUrl: makePngUrl(18, 18, 220),
      width: 18,
      height: 18,
      byteSize: 512,
      dataUrl2x: makePngUrl(12, 12, 220),
      width2x: 12,
      height2x: 12,
      dataUrlSelected: makePngUrl(18, 18, 180),
      dataUrlSelected2x: makePngUrl(12, 12, 180),
    };
    theme.assets.passcodeKeypadPressed = {
      slot: 'passcodeKeypadPressed',
      fileName: 'passcodeKeypadPressed@3x.png',
      dataUrl: makePngUrl(24, 24, 240),
      width: 24,
      height: 24,
      byteSize: 512,
      dataUrl2x: makePngUrl(16, 16, 240),
      width2x: 16,
      height2x: 16,
    };

    const kthemeBytes = await buildKthemeUint8Array(theme);
    const restored = await importKthemeFromBytes(kthemeBytes);
    expect(restored.assets.passcodeBullet1?.width).toBe(18);
    expect(restored.assets.passcodeBullet1?.dataUrlSelected).toBeTruthy();
    expect(restored.assets.passcodeKeypadPressed?.width).toBe(24);
  });

  it('fits fullscreen preview phone completely inside narrow iPhone and desktop viewports', () => {
    const viewports = [
      { name: 'iPhone SE', availW: 375, availH: 500 },
      { name: 'iPhone 15/16', availW: 390, availH: 600 },
      { name: 'iPhone Pro Max', availW: 430, availH: 700 },
      { name: 'Desktop', availW: 1280, availH: 800 },
    ];
    for (const vp of viewports) {
      const s = computePreviewFitScale({
        availW: vp.availW,
        availH: vp.availH,
        contentW: 294,
        contentH: 584,
        padding: 12,
      });
      expect(294 * s).toBeLessThanOrEqual(vp.availW - 24 + 0.5);
      expect(584 * s).toBeLessThanOrEqual(vp.availH - 24 + 0.5);
      expect(s).toBeGreaterThanOrEqual(0.4);
    }
    expect(
      computePreviewFitScale({ availW: 0, availH: 0, contentW: 294, contentH: 584 }),
    ).toBe(1);
  });

  it('builds pre-filled issue registration and shareable Studio URLs cleanly', () => {
    const issueUrl = buildThemeRegistrationIssueUrl(
      'FroGrizzly/KakaoTalkTheme-RESCENE-Liv',
      'RESCENE Liv',
    );
    expect(issueUrl).toContain('template=register-theme.yml');
    expect(issueUrl).toContain('repo=https%3A%2F%2Fgithub.com%2FFroGrizzly%2FKakaoTalkTheme-RESCENE-Liv');

    const shareUrl = buildShareableRepoUrl(
      'https://github.com/FroGrizzly/KakaoTalkTheme-RESCENE-May.git',
      'https://frogrizzly.github.io/KakaoTalkThemeStudio/',
    );
    expect(shareUrl).toBe(
      'https://frogrizzly.github.io/KakaoTalkThemeStudio/?repo=FroGrizzly%2FKakaoTalkTheme-RESCENE-May',
    );
  });
});

describe('Official user-theme guide 26.9.0 compliance', () => {
  const colorValue = (xml: string, name: string) =>
    new RegExp(`<color name="${name}">([^<]+)</color>`).exec(xml)?.[1];

  it('writes bubble, input bar and keypad TEXT colors into the guide keys (Android)', () => {
    const theme = cloneThemeProject(THEME_PRESETS[0].project);
    theme.colors.sendBubbleBg = '#112233';
    theme.colors.sendBubbleText = '#AABBCC';
    theme.colors.receiveBubbleBg = '#223344';
    theme.colors.receiveBubbleText = '#BBCCDD';
    theme.colors.inputBarBg = '#334455';
    theme.colors.inputText = '#CCDDEE';
    theme.colors.passcodeKeypadBg = '#445566';
    theme.colors.passcodeKeypadText = '#DDEEFF';
    theme.colors.tabBarBg = '#556677';
    const xml = generateAndroidColorsXml(theme);
    expect(colorValue(xml, 'theme_chatroom_bubble_me_color')).toBe('#AABBCC');
    expect(colorValue(xml, 'theme_chatroom_bubble_you_color')).toBe('#BBCCDD');
    expect(colorValue(xml, 'theme_chatroom_input_bar_color')).toBe('#CCDDEE');
    expect(colorValue(xml, 'theme_chatroom_input_bar_background_color')).toBe('#334455');
    expect(colorValue(xml, 'theme_passcode_keypad_color')).toBe('#DDEEFF');
    expect(colorValue(xml, 'theme_passcode_keypad_background_color')).toBe('#445566');
    expect(colorValue(xml, 'theme_navigationbar_background_color')).toBe('#556677');
  });

  it('emits the guide manifest: theme action, permission, queries and dark-only theme_style', () => {
    const light = cloneThemeProject(THEME_PRESETS[0].project);
    light.meta.styleMode = 'light';
    const lightXml = generateAndroidManifestXml(light);
    expect(lightXml).toContain('<action android:name="com.kakao.talk.theme.action.MAIN" />');
    expect(lightXml).not.toContain('THEME_BUNDLE');
    expect(lightXml).toContain('<uses-permission android:name="com.kakao.talk.v2.theme" />');
    expect(lightXml).toContain('<package android:name="com.kakao.talk" />');
    expect(lightXml).toContain('android:name="android.max_aspect"');
    expect(lightXml).not.toContain('theme_style');

    const dark = cloneThemeProject(light);
    dark.meta.styleMode = 'dark';
    const darkXml = generateAndroidManifestXml(dark);
    expect(darkXml).toMatch(/android:name="com\.kakao\.talk\.theme_style"\s+android:value="dark"/);
    expect(darkXml).not.toContain('com.kakao.talk.theme.style');
  });

  it('warns when an Android project still uses the legacy THEME_BUNDLE action', async () => {
    const theme = THEME_PRESETS[2].project;
    const bytes = await buildAndroidProjectUint8Array(theme);
    const zip = await JSZip.loadAsync(bytes);
    const manifestPath = 'app/src/main/AndroidManifest.xml';
    const manifest = await zip.files[manifestPath].async('string');
    zip.file(
      manifestPath,
      manifest.replace('com.kakao.talk.theme.action.MAIN', 'com.kakao.talk.theme.intent.action.THEME_BUNDLE'),
    );
    const legacyBytes = await zip.generateAsync({ type: 'uint8array' });
    const report = await validateArchiveBytes('legacy-android.zip', legacyBytes);
    expect(report.detectedMeta?.hasThemeIntentFilter).toBe(true);
    expect(report.issues.map((i) => i.id)).toContain('android-theme-action-legacy');
  });

  it('uses guide file names for the 지금 tab and passcode bullets', async () => {
    const theme = cloneThemeProject(THEME_PRESETS[0].project);
    const css = generateIosCss(theme);
    expect(css).toContain("-ios-openchats-normal-icon-image: 'maintabIcoNow.png';");
    expect(css).toContain("-ios-bullet-first-image: 'passcodeImgCode01.png';");
    expect(css).toContain("-ios-bullet-selected-fourth-image: 'passcodeImgCode04Selected.png';");

    const iosZip = await JSZip.loadAsync(await buildKthemeUint8Array(theme));
    expect(iosZip.files['Images/maintabIcoNow@3x.png']).toBeDefined();
    expect(iosZip.files['Images/passcodeImgCode01@3x.png']).toBeDefined();
    expect(iosZip.files['Images/passcodeImgCode1@3x.png']).toBeUndefined();

    const androidZip = await JSZip.loadAsync(await buildAndroidProjectUint8Array(theme));
    expect(
      androidZip.files['app/src/main/theme/drawable-xxhdpi/theme_maintab_ico_now_image.png'],
    ).toBeDefined();
    expect(
      androidZip.files['app/src/main/theme/drawable-xxhdpi/theme_maintab_ico_openchats_image.png'],
    ).toBeUndefined();
  });

  it('still imports .ktheme files that use the earlier bullet and 3rd-tab file names', async () => {
    const theme = cloneThemeProject(THEME_PRESETS[0].project);
    const makePngUrl = (w: number, h: number, fill: number) =>
      bytesToDataUrl(encodeRgbaToPng(new Uint8ClampedArray(w * h * 4).fill(fill), w, h));
    theme.assets.passcodeBullet2 = {
      slot: 'passcodeBullet2',
      fileName: 'bullet@3x.png',
      dataUrl: makePngUrl(18, 18, 200),
      width: 18,
      height: 18,
      byteSize: 512,
      dataUrl2x: makePngUrl(12, 12, 200),
      width2x: 12,
      height2x: 12,
    };
    theme.assets.tabOpenChats = {
      slot: 'tabOpenChats',
      fileName: 'now@3x.png',
      dataUrl: makePngUrl(21, 21, 120),
      width: 21,
      height: 21,
      byteSize: 512,
      dataUrl2x: makePngUrl(14, 14, 120),
      width2x: 14,
      height2x: 14,
    };
    const zip = await JSZip.loadAsync(await buildKthemeUint8Array(theme));
    const legacy = new JSZip();
    for (const [path, entry] of Object.entries(zip.files)) {
      if (entry.dir) continue;
      const renamed = path
        .replace(/passcodeImgCode0([1-4])/, 'passcodeImgCode$1')
        .replace('maintabIcoNow', 'maintabIcoOpenChats');
      legacy.file(renamed, await entry.async('uint8array'));
    }
    const restored = await importKthemeFromBytes(await legacy.generateAsync({ type: 'uint8array' }));
    expect(restored.assets.passcodeBullet2?.width).toBe(18);
    expect(restored.assets.tabOpenChats?.width).toBe(21);
  });

  it('reads -ios-title-edgeinsets in top, left, bottom, right order', () => {
    const css = `MessageCellStyle-Send {
    -ios-title-edgeinsets: 10px 16px 7px 12px;
}`;
    const project = extractThemeFromIosCss(css);
    expect(project.bubbles.insets).toEqual({ top: 10, left: 16, bottom: 7, right: 12 });
  });
});

describe('Decorated bubble images (character drawn on the bubble)', () => {
  // 80×66pt bubble: pink body bottom-left, blue "character" top-right with a 1px dark stripe at x=60pt
  const drawDecoratedBubble = (scale: 2 | 3) => {
    const w = 80 * scale;
    const h = 66 * scale;
    const rgba = new Uint8Array(w * h * 4);
    const put = (x: number, y: number, r: number, g: number, b: number) => {
      const o = (y * w + x) * 4;
      rgba.set([r, g, b, 255], o);
    };
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        if (x >= 2 * scale && x < 50 * scale && y >= 33 * scale && y < 63 * scale) put(x, y, 0xfb, 0xe4, 0xe8);
        if (x >= 50 * scale && x < 77 * scale && y >= 3 * scale && y < 37 * scale) put(x, y, 0xa8, 0xc8, 0xf0);
      }
    }
    for (let y = 3 * scale; y < 37 * scale; y += 1) put(60 * scale, y, 0x30, 0x30, 0x30);
    return encodeRgbaToPng(rgba, w, h);
  };

  const buildDecoratedKtheme = async (sendCap: string) => {
    const base = await buildKthemeUint8Array(cloneThemeProject(THEME_PRESETS[0].project));
    const zip = await JSZip.loadAsync(base);
    for (const scale of [2, 3] as const) {
      zip.file(`Images/chatroomBubbleSend01@${scale}x.png`, drawDecoratedBubble(scale));
      zip.file(`Images/chatroomBubbleSend01Selected@${scale}x.png`, drawDecoratedBubble(scale));
    }
    let css = await zip.files['KakaoTalkTheme.css'].async('string');
    css = css
      .replace(/(-ios-background-image: 'chatroomBubbleSend01\.png') [^;]+;/, `$1 ${sendCap};`)
      .replace(/(-ios-selected-background-image: 'chatroomBubbleSend01Selected\.png') [^;]+;/, `$1 ${sendCap};`)
      .replace(
        /(MessageCellStyle-Send \{[^}]*?-ios-title-edgeinsets:) [^;]+;/,
        '$1 39px 18px 7px 56px;',
      );
    zip.file('KakaoTalkTheme.css', css);
    return zip.generateAsync({ type: 'uint8array' });
  };

  it('parses per-bubble caps and insets, tolerating a missing px unit', () => {
    const metrics = extractIosBubbleImageMetrics(`MessageCellStyle-Send {
    -ios-background-image: 'chatroomBubbleSend01.png' 12.5px 44x;
    -ios-group-background-image: 'chatroomBubbleSend02.png' 20px 20px;
    -ios-title-edgeinsets: 38px 12px 8px 14px;
    -ios-group-title-edgeinsets: 10px 12px 8px 14px;
}`);
    expect(metrics.sendBubble1).toEqual({
      cap: { x: 12.5, y: 44 },
      textInsets: { top: 38, left: 12, bottom: 8, right: 14 },
    });
    expect(metrics.sendBubble2?.textInsets).toEqual({ top: 10, left: 12, bottom: 8, right: 14 });
    expect(metrics.receiveBubble1).toBeUndefined();
  });

  it('keeps the bubble image, stretch point and text insets through import → export', async () => {
    const imported = await importKthemeFromBytes(await buildDecoratedKtheme('19px 49px'));
    const send = imported.assets.sendBubble1;
    expect(send?.width).toBe(240);
    expect(send?.dataUrlSelected).toBeDefined();
    expect(send?.bubbleCap).toEqual({ x: 19, y: 49 });
    expect(send?.bubbleTextInsets).toEqual({ top: 39, left: 18, bottom: 7, right: 56 });
    // Fill color comes from the stretch point (bubble body), not the image center (character)
    expect(imported.colors.sendBubbleBg).toBe('#FBE4E8');

    const css = generateIosCss(imported);
    expect(css).toContain("-ios-background-image: 'chatroomBubbleSend01.png' 19px 49px;");
    expect(css).toMatch(/MessageCellStyle-Send \{[^}]*-ios-title-edgeinsets: 39px 18px 7px 56px;/);

    const reExported = await JSZip.loadAsync(await buildKthemeUint8Array(imported));
    const sendBytes = await reExported.files['Images/chatroomBubbleSend01@3x.png'].async('uint8array');
    expect(inspectPngBytes(sendBytes).width).toBe(240);

    const report = await validateArchiveBytes('decorated.ktheme', await buildKthemeUint8Array(imported));
    expect(report.issues.filter((i) => i.id.startsWith('ios-bubble-cap'))).toEqual([]);
  });

  it('wraps imported bubbles into Android 9-patches that stretch at the iOS cap', async () => {
    const imported = await importKthemeFromBytes(await buildDecoratedKtheme('19px 49px'));
    const androidZip = await JSZip.loadAsync(await buildAndroidProjectUint8Array(imported));
    const nine = await androidZip.files[
      'app/src/main/theme/drawable-xxhdpi/theme_chatroom_bubble_me_01_image.9.png'
    ].async('uint8array');
    const png = await decodePngRgba(nine);
    expect(png?.width).toBe(242);
    expect(png && inspectNinePatchRgba(png.rgba, png.width, png.height).valid).toBe(true);
    // Single stretch pixel at x = 19pt * 3 + 1px border on the top edge
    const topAlpha = (x: number) => png!.rgba[x * 4 + 3];
    expect(topAlpha(58)).toBe(255);
    expect(topAlpha(57)).toBe(0);
    expect(topAlpha(59)).toBe(0);
  });

  it('flags a cap whose stretch line runs through the drawing', async () => {
    const report = await validateArchiveBytes('bad-cap.ktheme', await buildDecoratedKtheme('60px 49px'));
    expect(report.issues.some((i) => i.id.startsWith('ios-bubble-cap-corner-chatroomBubbleSend01'))).toBe(true);
  });
});

describe('CS-driven checks: style mode and theme ID collisions', () => {
  it('warns when a dark background ships as a light theme, and auto-fix flips it', () => {
    const theme = cloneThemeProject(THEME_PRESETS[0].project);
    theme.meta.name = '내 다크 테마';
    theme.meta.themeId = 'com.kakao.talk.theme.mydarktheme';
    theme.colors.mainBg = '#101014';
    theme.meta.styleMode = 'light';
    const issue = validateThemeProject(theme).issues.find((i) => i.id === 'style-mode-dark-background');
    expect(issue?.autoFix).toEqual({ type: 'fix-style-mode', suggestedMode: 'dark' });

    theme.meta.styleMode = 'dark';
    expect(validateThemeProject(theme).issues.some((i) => i.id.startsWith('style-mode-'))).toBe(false);

    theme.colors.mainBg = '#FFFFFF';
    expect(validateThemeProject(theme).issues.some((i) => i.id === 'style-mode-light-background')).toBe(true);
  });

  it('flags an Android project with a dark background but no dark-style meta-data', async () => {
    const theme = cloneThemeProject(THEME_PRESETS[1].project); // dark preset
    const zip = await JSZip.loadAsync(await buildAndroidProjectUint8Array(theme));
    const manifestPath = Object.keys(zip.files).find((p) => p.endsWith('AndroidManifest.xml'))!;
    const okReport = await validateArchiveBytes('dark.zip', await zip.generateAsync({ type: 'uint8array' }));
    expect(okReport.issues.some((i) => i.id === 'android-dark-style-missing')).toBe(false);

    const manifest = await zip.files[manifestPath].async('string');
    zip.file(manifestPath, manifest.replace(/<meta-data\s+android:name="com\.kakao\.talk\.theme_style"[^>]*\/>/, ''));
    const badReport = await validateArchiveBytes('dark.zip', await zip.generateAsync({ type: 'uint8array' }));
    expect(badReport.issues.some((i) => i.id === 'android-dark-style-missing')).toBe(true);
  });

  it('warns when a renamed theme keeps its preset ID or reuses a gallery theme ID', () => {
    const theme = cloneThemeProject(THEME_PRESETS[0].project);
    theme.meta.name = '내가 만든 테마';
    const presetIssue = validateThemeProject(theme).issues.find((i) => i.id === 'meta-preset-id-reused');
    expect(presetIssue?.autoFix?.type).toBe('fix-theme-id');
    expect(presetIssue?.autoFix && 'suggestedId' in presetIssue.autoFix && presetIssue.autoFix.suggestedId).not.toBe(
      theme.meta.themeId,
    );

    theme.meta.themeId = 'com.kakao.talk.theme.resceneliv';
    const knownThemes = [{ themeId: 'com.kakao.talk.theme.resceneliv', name: 'RESCENE Liv · Velvet Rose' }];
    expect(
      validateThemeProject(theme, { knownThemes }).issues.some((i) => i.id === 'meta-published-id-collision'),
    ).toBe(true);

    // Updating the same published theme (same name) is not a collision
    theme.meta.name = 'RESCENE Liv · Velvet Rose';
    expect(
      validateThemeProject(theme, { knownThemes }).issues.some((i) => i.id === 'meta-published-id-collision'),
    ).toBe(false);
  });
});

describe('File validator: style mode and theme ID collisions', () => {
  it('flags an iOS .ktheme whose dark main background is not marked dark', async () => {
    const theme = cloneThemeProject(THEME_PRESETS[1].project); // dark preset
    const zip = await JSZip.loadAsync(await buildKthemeUint8Array(theme));
    const ok = await validateArchiveBytes('dark.ktheme', await zip.generateAsync({ type: 'uint8array' }));
    expect(ok.issues.some((i) => i.id.startsWith('ios-style-'))).toBe(false);

    const css = await zip.files['KakaoTalkTheme.css'].async('string');
    zip.file('KakaoTalkTheme.css', css.replace(/\s*-kakaotalk-theme-style:[^;]+;/, ''));
    const bad = await validateArchiveBytes('dark.ktheme', await zip.generateAsync({ type: 'uint8array' }));
    expect(bad.issues.some((i) => i.id === 'ios-style-dark-background')).toBe(true);
  });

  it('flags files that reuse a preset or gallery theme ID under another name', async () => {
    const theme = cloneThemeProject(THEME_PRESETS[0].project);
    const samePreset = await validateArchiveBytes('preset.ktheme', await buildKthemeUint8Array(theme));
    expect(samePreset.issues.some((i) => i.id === 'archive-preset-id-reused')).toBe(false);

    theme.meta.name = '내가 만든 테마';
    const renamed = await validateArchiveBytes('renamed.ktheme', await buildKthemeUint8Array(theme));
    expect(renamed.issues.some((i) => i.id === 'archive-preset-id-reused')).toBe(true);

    theme.meta.themeId = 'com.kakao.talk.theme.resceneliv';
    const knownThemes = [{ themeId: 'com.kakao.talk.theme.resceneliv', name: 'RESCENE Liv · Velvet Rose' }];
    const androidReport = await validateArchiveBytes(
      'clash.zip',
      await buildAndroidProjectUint8Array(theme),
      { knownThemes },
    );
    expect(androidReport.issues.some((i) => i.id === 'archive-published-id-collision')).toBe(true);
  });
});

describe('Version compatibility: 3rd tab icon names', () => {
  it('maps versions to the right notes', () => {
    const old = compatNotesFor('25.7.2', 'android').map((n) => n.id);
    expect(old).toContain('android-tab3-openchat-name');
    expect(old).not.toContain('android-tab3-now-name');
    expect(old).not.toContain('android-tabbar-image-removed');
    const latest = compatNotesFor('26.9.1', 'android').map((n) => n.id);
    expect(latest).toContain('android-tab3-now-name');
    expect(latest).toContain('android-tabbar-image-removed');
    expect(latest).not.toContain('ios-liquid-glass');
  });

  it('exports legacy openchat tab names by default and checks them in the file validator', async () => {
    const theme = cloneThemeProject(THEME_PRESETS[0].project);
    const bytes = await buildAndroidProjectUint8Array(theme);
    const zip = await JSZip.loadAsync(bytes);
    const names = Object.keys(zip.files);
    expect(names.some((n) => n.endsWith('drawable-xxhdpi/theme_maintab_ico_openchat_image.png'))).toBe(true);
    expect(names.some((n) => n.endsWith('drawable-xxhdpi/theme_maintab_ico_now_focused_image.png'))).toBe(true);
    const ok = await validateArchiveBytes('both.zip', bytes);
    expect(ok.issues.some((i) => i.id.startsWith('android-tab-'))).toBe(false);

    const nowOnly = await validateArchiveBytes(
      'now.zip',
      await buildAndroidProjectUint8Array(theme, { includeLegacyTabAliases: false }),
    );
    expect(nowOnly.issues.find((i) => i.id === 'android-tab-openchat-legacy-missing')?.severity).toBe('info');

    for (const n of names.filter((x) => /theme_maintab_ico_now_/.test(x))) zip.remove(n);
    const openchatOnly = await validateArchiveBytes('old.zip', await zip.generateAsync({ type: 'uint8array' }));
    expect(openchatOnly.issues.find((i) => i.id === 'android-tab-now-missing')?.severity).toBe('warning');
  });
});

describe('Guide reference', () => {
  it('probes color keys from the generators', () => {
    const [entry] = buildColorEntries([{ key: 'sendBubbleText', label: '내 말풍선 글자', group: '대화방' }]);
    expect(entry.android).toEqual(
      expect.arrayContaining(['theme_chatroom_bubble_me_color', 'theme_chatroom_bubble_me_text_color']),
    );
    expect(entry.ios.length).toBeGreaterThan(0);
    const all = [...buildImageEntries(), ...buildVersionEntries()];
    const hits = searchGuideEntries(all, '지금 탭');
    expect(hits.some((e) => e.android.some((a) => a.startsWith('theme_maintab_ico_openchat_image.png')))).toBe(true);
  });
});

describe('Theme troubleshooting (public)', () => {
  it('explains the dark-style problem to the user and tells them how to fix it', async () => {
    const theme = cloneThemeProject(THEME_PRESETS[1].project); // dark preset
    const zip = await JSZip.loadAsync(await buildAndroidProjectUint8Array(theme));
    const manifestPath = Object.keys(zip.files).find((p) => p.endsWith('AndroidManifest.xml'))!;
    const manifest = await zip.files[manifestPath].async('string');
    zip.file(manifestPath, manifest.replace(/\s*<meta-data[^>]*theme_style[^>]*\/>/, ''));
    const report = await validateArchiveBytes('dark.zip', await zip.generateAsync({ type: 'uint8array' }));

    const r = troubleshootReport(report, 'status-bar');
    expect(r.problems.map((p) => p.issue.id)).toContain('android-dark-style-missing');
    expect(r.shareText).toContain('com.kakao.talk.theme_style');
    expect(r.shareText).not.toContain('고객');

    const none = troubleshootReport(report, 'theme-replaced');
    expect(none.problems).toHaveLength(0);
    expect(none.shareText).toContain(THEME_SYMPTOMS.find((s) => s.id === 'theme-replaced')!.whenFileIsFine);
  });
});
