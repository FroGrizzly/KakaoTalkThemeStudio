/**
 * Version bump on export: when the theme changed since it was last opened or exported, the next
 * export raises the version (last number +1) and the Android versionCode (+1), so an updated APK
 * installs over the old one and people can tell the new file apart.
 */
import type { ThemeProject } from './types';

/** "1.0.3" → "1.0.4", "1.2" → "1.3", "v2" → "v3". Unparseable strings get ".1" appended. */
export function bumpVersionString(version: string): string {
  const trimmed = version.trim();
  const m = /^(.*?)(\d+)(\D*)$/.exec(trimmed);
  if (!m) return trimmed ? `${trimmed}.1` : '1.0.1';
  return `${m[1]}${Number(m[2]) + 1}${m[3]}`;
}

export function bumpedMeta(meta: ThemeProject['meta']): Pick<ThemeProject['meta'], 'version' | 'versionCode'> {
  return {
    version: bumpVersionString(meta.version),
    versionCode: Math.max(1, Math.round(meta.versionCode || 0)) + 1,
  };
}

/** Fingerprint of everything that ends up in the theme except the version fields. */
export function contentFingerprint(project: ThemeProject): string {
  const { version: _v, versionCode: _c, ...meta } = project.meta;
  const text = JSON.stringify({ ...project, meta });
  // FNV-1a over the JSON (asset data URLs included), as hex
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return `${text.length.toString(36)}-${(h >>> 0).toString(16)}`;
}

const BASELINE_KEY = 'kts:export-baseline';

interface ExportBaseline {
  themeId: string;
  fingerprint: string;
}

function readBaseline(): ExportBaseline | null {
  try {
    const raw = globalThis.localStorage?.getItem(BASELINE_KEY);
    return raw ? (JSON.parse(raw) as ExportBaseline) : null;
  } catch {
    return null;
  }
}

/** Remember the theme as it is now (after opening or exporting it). */
export function recordExportBaseline(project: ThemeProject): void {
  try {
    globalThis.localStorage?.setItem(
      BASELINE_KEY,
      JSON.stringify({ themeId: project.meta.themeId, fingerprint: contentFingerprint(project) }),
    );
  } catch {
    // storage full or unavailable: the bump checkbox just starts unchecked next time
  }
}

/**
 * Whether the theme changed since it was last opened or exported. Unknown (no baseline, e.g. a
 * project from before this feature) counts as unchanged so a first export never bumps by surprise.
 */
export function changedSinceBaseline(project: ThemeProject): boolean {
  const base = readBaseline();
  if (!base) return false;
  if (base.themeId !== project.meta.themeId) return true;
  return base.fingerprint !== contentFingerprint(project);
}
