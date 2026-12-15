import { beforeEach, describe, expect, it } from 'vitest';
import { THEME_PRESETS, cloneThemeProject } from './presets';
import {
  bumpVersionString,
  bumpedMeta,
  changedSinceBaseline,
  contentFingerprint,
  recordExportBaseline,
} from './versionBump';

describe('Version bump on export', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    };
  });

  it('raises the last number of the version and the versionCode', () => {
    expect(bumpVersionString('1.0.3')).toBe('1.0.4');
    expect(bumpVersionString('1.2')).toBe('1.3');
    expect(bumpVersionString('1.0.9')).toBe('1.0.10');
    expect(bumpVersionString('v2-beta')).toBe('v3-beta');
    expect(bumpVersionString('')).toBe('1.0.1');
    expect(bumpedMeta({ ...THEME_PRESETS[0].project.meta, version: '1.0.0', versionCode: 100 })).toEqual({
      version: '1.0.1',
      versionCode: 101,
    });
  });

  it('only counts real changes, not the version itself', () => {
    const theme = cloneThemeProject(THEME_PRESETS[0].project);
    expect(changedSinceBaseline(theme)).toBe(false); // no baseline yet: never bump by surprise
    recordExportBaseline(theme);
    expect(changedSinceBaseline(theme)).toBe(false);

    const versionOnly = cloneThemeProject(theme);
    Object.assign(versionOnly.meta, bumpedMeta(versionOnly.meta));
    expect(contentFingerprint(versionOnly)).toBe(contentFingerprint(theme));
    expect(changedSinceBaseline(versionOnly)).toBe(false);

    const edited = cloneThemeProject(theme);
    edited.colors.mainBg = '#123456';
    expect(changedSinceBaseline(edited)).toBe(true);
    recordExportBaseline(edited);
    expect(changedSinceBaseline(edited)).toBe(false);
  });
});
