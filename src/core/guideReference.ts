/**
 * Searchable guide reference: for each theme color and image, where it lives in the iOS
 * KakaoTalkTheme.css and in the Android project. Keys are probed from the studio's own
 * generators so the reference never drifts from what export actually writes.
 */
import { generateAndroidColorsXml } from './androidParsers';
import { generateIosCss, parseKakaoCss } from './iosCssParser';
import { ANDROID_LEGACY_TAB3_BASE, VERSION_COMPAT_NOTES, compatRangeLabel } from './kakaoVersionCompat';
import { cloneThemeProject, THEME_PRESETS } from './presets';
import { ASSET_GROUP_LABELS, THEME_IMAGE_SPECS } from './themeImageSpecs';
import type { ThemeColors } from './types';

export type GuideEntryKind = 'color' | 'image' | 'version';

export interface GuideEntry {
  id: string;
  kind: GuideEntryKind;
  group: string;
  label: string;
  /** iOS CSS "Selector › property" or file names. */
  ios: string[];
  /** Android colors.xml keys or drawable file names. */
  android: string[];
  note?: string;
}

export interface ColorLabel {
  key: keyof ThemeColors;
  label: string;
  group: string;
}

function probeHex(i: number): string {
  return `#A1${(0x10 + i).toString(16).toUpperCase().padStart(2, '0')}C3`;
}

export function buildColorEntries(labels: ColorLabel[]): GuideEntry[] {
  const theme = cloneThemeProject(THEME_PRESETS[0].project);
  const keys = Object.keys(theme.colors) as Array<keyof ThemeColors>;
  keys.forEach((k, i) => {
    theme.colors[k] = probeHex(i);
  });
  const css = parseKakaoCss(generateIosCss(theme));
  const colorsXml = generateAndroidColorsXml(theme);
  const xmlLines = colorsXml.split('\n');

  return labels.map(({ key, label, group }) => {
    const needle = probeHex(keys.indexOf(key)).slice(1).toLowerCase();
    const ios: string[] = [];
    for (const block of css.blocks) {
      for (const d of block.declarations) {
        if (d.value.toLowerCase().includes(needle)) ios.push(`${block.selector} › ${d.property}`);
      }
    }
    const android = xmlLines
      .filter((l) => l.toLowerCase().includes(needle))
      .map((l) => /name="([^"]+)"/.exec(l)?.[1])
      .filter((n): n is string => Boolean(n));
    return { id: `color-${key}`, kind: 'color', group, label, ios, android };
  });
}

function withSelectedName(file: string): string {
  return file.replace(/(\.9)?\.png$/, (ext) => `Selected${ext}`);
}

export function buildImageEntries(): GuideEntry[] {
  const css = parseKakaoCss(generateIosCss(cloneThemeProject(THEME_PRESETS[0].project)));
  const where = (file: string): string | undefined => {
    for (const block of css.blocks) {
      const d = block.declarations.find((x) => x.value.includes(`'${file}'`) || x.value.includes(`"${file}"`));
      if (d) return `${block.selector} › ${d.property}`;
    }
    return undefined;
  };

  return Object.values(THEME_IMAGE_SPECS).map((spec) => {
    const ios: string[] = [];
    if (spec.iosFileName) {
      const base = spec.iosFileName.replace(/\.png$/, '');
      const loc = where(spec.iosFileName);
      ios.push(`Images/${base}@2x.png · @3x.png${loc ? ` (${loc})` : ''}`);
      const selected = withSelectedName(spec.iosFileName);
      const selLoc = where(selected);
      if (selLoc) ios.push(`Images/${selected.replace(/\.png$/, '')}@2x.png · @3x.png (${selLoc})`);
    }
    const android: string[] = [];
    if (spec.androidFileName) {
      android.push(spec.androidFileName);
      if (spec.group === 'tabbar' && spec.androidFileName.endsWith('_image.png')) {
        android.push(spec.androidFileName.replace(/_image\.png$/, '_focused_image.png'));
      }
      if (spec.slot === 'tabOpenChats') {
        android.push(`${ANDROID_LEGACY_TAB3_BASE}_image.png (25.7 이하)`, `${ANDROID_LEGACY_TAB3_BASE}_focused_image.png (25.7 이하)`);
      }
    }
    const notes = [spec.shortSpec, spec.guideNote];
    if (spec.slot === 'tabBarBgImage') notes.push('Android는 26.9부터 탭바 이미지 미지원(theme_navigationbar_background_color 색만 적용).');
    if (!spec.iosFileName) notes.push('iOS 미지원');
    if (!spec.androidFileName) notes.push('Android 미지원');
    return {
      id: `image-${spec.slot}`,
      kind: 'image',
      group: ASSET_GROUP_LABELS[spec.group],
      label: spec.label,
      ios,
      android,
      note: notes.filter(Boolean).join(' · '),
    };
  });
}

export function buildVersionEntries(): GuideEntry[] {
  return VERSION_COMPAT_NOTES.map((n) => {
    const range = compatRangeLabel(n);
    return {
      id: `version-${n.id}`,
      kind: 'version',
      group: n.platform === 'both' ? 'iOS · Android' : n.platform === 'ios' ? 'iOS' : 'Android',
      label: `${n.area} — ${n.summary}`,
      ios: [],
      android: [],
      note: `${range ? `${range}${n.approx ? ' (CS 기록 기준)' : ''} · ` : ''}${n.detail}`,
    };
  });
}

/** Case-insensitive search over label, group, keys and notes; every space-separated word must match. */
export function searchGuideEntries(entries: GuideEntry[], query: string): GuideEntry[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return entries;
  return entries.filter((e) => {
    const hay = [e.label, e.group, e.note ?? '', ...e.ios, ...e.android].join(' ').toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}
