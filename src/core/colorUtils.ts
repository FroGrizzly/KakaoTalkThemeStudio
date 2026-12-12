export interface RgbaColor {
  r: number;
  g: number;
  b: number;
  a: number;
}

const HEX_3 = /^#([0-9a-fA-F]{3})$/;
const HEX_6 = /^#([0-9a-fA-F]{6})$/;
const HEX_8 = /^#([0-9a-fA-F]{8})$/;

export function isValidCssHex(value: string): boolean {
  const trimmed = value.trim();
  return HEX_3.test(trimmed) || HEX_6.test(trimmed) || HEX_8.test(trimmed);
}

/**
 * Parses standard CSS HEX (#RGB, #RRGGBB, #RRGGBBAA).
 */
export function parseCssHex(value: string): RgbaColor | null {
  const trimmed = value.trim();
  let m = HEX_3.exec(trimmed);
  if (m) {
    const [r, g, b] = m[1].split('').map((c) => parseInt(c + c, 16));
    return { r, g, b, a: 1 };
  }
  m = HEX_6.exec(trimmed);
  if (m) {
    const hex = m[1];
    return {
      r: parseInt(hex.slice(0, 2), 16),
      g: parseInt(hex.slice(2, 4), 16),
      b: parseInt(hex.slice(4, 6), 16),
      a: 1,
    };
  }
  m = HEX_8.exec(trimmed);
  if (m) {
    const hex = m[1];
    return {
      r: parseInt(hex.slice(0, 2), 16),
      g: parseInt(hex.slice(2, 4), 16),
      b: parseInt(hex.slice(4, 6), 16),
      a: parseInt(hex.slice(6, 8), 16) / 255,
    };
  }
  return null;
}

/**
 * Parses Android XML HEX (#RRGGBB or #AARRGGBB).
 */
export function parseAndroidHex(value: string): RgbaColor | null {
  const trimmed = value.trim();
  let m = HEX_6.exec(trimmed);
  if (m) {
    const hex = m[1];
    return {
      r: parseInt(hex.slice(0, 2), 16),
      g: parseInt(hex.slice(2, 4), 16),
      b: parseInt(hex.slice(4, 6), 16),
      a: 1,
    };
  }
  m = HEX_8.exec(trimmed);
  if (m) {
    const hex = m[1];
    return {
      a: parseInt(hex.slice(0, 2), 16) / 255,
      r: parseInt(hex.slice(2, 4), 16),
      g: parseInt(hex.slice(4, 6), 16),
      b: parseInt(hex.slice(6, 8), 16),
    };
  }
  return null;
}

/**
 * Normalizes a CSS hex to uppercase #RRGGBB (or #RRGGBBAA when alpha < 1).
 */
export function normalizeHex(value: string): string {
  const parsed = parseCssHex(value);
  if (!parsed) return value.trim();
  const r = parsed.r.toString(16).padStart(2, '0');
  const g = parsed.g.toString(16).padStart(2, '0');
  const b = parsed.b.toString(16).padStart(2, '0');
  if (parsed.a < 0.999) {
    const a = Math.round(parsed.a * 255)
      .toString(16)
      .padStart(2, '0');
    return `#${r}${g}${b}${a}`.toUpperCase();
  }
  return `#${r}${g}${b}`.toUpperCase();
}

/**
 * Converts a CSS HEX (#RRGGBB or #RRGGBBAA) into Android colors.xml format (#RRGGBB or #AARRGGBB).
 */
export function cssHexToAndroidHex(value: string): string {
  const parsed = parseCssHex(value);
  if (!parsed) return value.trim().toUpperCase();
  const r = parsed.r.toString(16).padStart(2, '0');
  const g = parsed.g.toString(16).padStart(2, '0');
  const b = parsed.b.toString(16).padStart(2, '0');
  if (parsed.a < 0.999) {
    const a = Math.round(parsed.a * 255)
      .toString(16)
      .padStart(2, '0');
    return `#${a}${r}${g}${b}`.toUpperCase();
  }
  return `#${r}${g}${b}`.toUpperCase();
}

export function hexToRgbString(value: string): string {
  const parsed = parseCssHex(value);
  if (!parsed) return '0, 0, 0';
  return `${parsed.r}, ${parsed.g}, ${parsed.b}`;
}

export function blendOver(fg: RgbaColor, bg: RgbaColor): RgbaColor {
  const a = fg.a;
  return {
    r: Math.round(fg.r * a + bg.r * (1 - a)),
    g: Math.round(fg.g * a + bg.g * (1 - a)),
    b: Math.round(fg.b * a + bg.b * (1 - a)),
    a: 1,
  };
}

function linearizeChannel(channel255: number): number {
  const s = channel255 / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

export function getRelativeLuminance(color: RgbaColor): number {
  const r = linearizeChannel(color.r);
  const g = linearizeChannel(color.g);
  const b = linearizeChannel(color.b);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Computes WCAG 2.1 contrast ratio (1.0 .. 21.0) between foreground and background CSS hex values.
 */
export function getContrastRatio(fgHex: string, bgHex: string): number | null {
  const fg = parseCssHex(fgHex);
  const bg = parseCssHex(bgHex);
  if (!fg || !bg) return null;
  const opaqueBg = bg.a < 1 ? blendOver(bg, { r: 255, g: 255, b: 255, a: 1 }) : bg;
  const compositedFg = fg.a < 1 ? blendOver(fg, opaqueBg) : fg;
  const l1 = getRelativeLuminance(compositedFg);
  const l2 = getRelativeLuminance(opaqueBg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Adjusts foreground lightness toward dark or light until it meets targetRatio against bgHex.
 */
export function suggestAccessibleForeground(
  fgHex: string,
  bgHex: string,
  targetRatio = 4.5,
): string {
  const fg = parseCssHex(fgHex);
  const bg = parseCssHex(bgHex);
  if (!fg || !bg) return '#191919';

  const bgLum = getRelativeLuminance(bg);
  const darken = bgLum > 0.35;
  const target: RgbaColor = darken
    ? { r: 17, g: 24, b: 39, a: 1 }
    : { r: 248, g: 250, b: 252, a: 1 };

  for (let step = 1; step <= 20; step += 1) {
    const t = step / 20;
    const candidate: RgbaColor = {
      r: Math.round(fg.r + (target.r - fg.r) * t),
      g: Math.round(fg.g + (target.g - fg.g) * t),
      b: Math.round(fg.b + (target.b - fg.b) * t),
      a: 1,
    };
    const hex = `#${candidate.r.toString(16).padStart(2, '0')}${candidate.g
      .toString(16)
      .padStart(2, '0')}${candidate.b.toString(16).padStart(2, '0')}`.toUpperCase();
    const ratio = getContrastRatio(hex, bgHex) ?? 1;
    if (ratio >= targetRatio) {
      return hex;
    }
  }
  return darken ? '#111827' : '#F8FAFC';
}

function toLab(color: RgbaColor): [number, number, number] {
  const r = linearizeChannel(color.r);
  const g = linearizeChannel(color.g);
  const b = linearizeChannel(color.b);
  // sRGB -> XYZ (D65), normalized by the white point
  const x = (r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047;
  const y = r * 0.2126 + g * 0.7152 + b * 0.0722;
  const z = (r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}

function toHex(color: RgbaColor): string {
  return `#${[color.r, color.g, color.b].map((c) => c.toString(16).padStart(2, '0')).join('')}`.toUpperCase();
}

/**
 * CIE76 color difference (ΔE) between two CSS hex colors, with alpha composited over white.
 */
export function getDeltaE(aHex: string, bHex: string): number | null {
  const white: RgbaColor = { r: 255, g: 255, b: 255, a: 1 };
  const a = parseCssHex(aHex);
  const b = parseCssHex(bHex);
  if (!a || !b) return null;
  const la = toLab(a.a < 1 ? blendOver(a, white) : a);
  const lb = toLab(b.a < 1 ? blendOver(b, white) : b);
  return Math.hypot(la[0] - lb[0], la[1] - lb[1], la[2] - lb[2]);
}

/**
 * Suggests a state color (pressed/selected) that differs from baseHex by at least minDeltaE.
 * Blends the base toward black on light bases and toward white on dark ones (the other way if
 * that fails), and keeps `keep.fgHex` readable on the result when given.
 */
export function suggestDistinctState(
  baseHex: string,
  minDeltaE: number,
  keep?: { fgHex: string; minRatio: number },
): string | null {
  const base = parseCssHex(baseHex);
  if (!base) return null;
  const black: RgbaColor = { r: 0, g: 0, b: 0, a: 1 };
  const white: RgbaColor = { r: 255, g: 255, b: 255, a: 1 };
  const light = getRelativeLuminance(base) > 0.18;
  for (const target of light ? [black, white] : [white, black]) {
    for (let step = 1; step <= 40; step += 1) {
      const t = step / 40;
      const hex = toHex({
        r: Math.round(base.r + (target.r - base.r) * t),
        g: Math.round(base.g + (target.g - base.g) * t),
        b: Math.round(base.b + (target.b - base.b) * t),
        a: 1,
      });
      if (keep && (getContrastRatio(keep.fgHex, hex) ?? 0) < keep.minRatio) continue;
      if ((getDeltaE(baseHex, hex) ?? 0) >= minDeltaE) return hex;
    }
  }
  return null;
}

/**
 * Heuristic check for common Android colors.xml bug: writing CSS #RRGGBBAA
 * (e.g. #FFFFFF80) when Android expects #AARRGGBB (#80FFFFFF).
 */
export function isSuspiciousAndroidAlphaOrder(hex: string): boolean {
  const m = HEX_8.exec(hex.trim());
  if (!m) return false;
  const raw = m[1].toUpperCase();
  const firstByte = raw.slice(0, 2);
  const lastByte = raw.slice(6, 8);
  // If first 6 chars look like pure white/black/common RGB and last byte looks like partial alpha
  const rgbPart = raw.slice(0, 6);
  const commonRgb = new Set(['FFFFFF', '000000', 'FEE500', 'F7F7F7', '191919', '333333']);
  return commonRgb.has(rgbPart) && lastByte !== 'FF' && firstByte === rgbPart.slice(0, 2);
}
