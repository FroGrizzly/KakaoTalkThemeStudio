import { parseCssHex } from './colorUtils';
import { dataUrlToBytes, encodeRgbaToPng } from './pngUtils';
import type { AssetSlotId, BubbleConfig, ThemeProject } from './types';

function setPixel(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  x: number,
  y: number,
  r: number,
  g: number,
  b: number,
  a: number,
): void {
  if (x < 0 || y < 0 || x >= width || y >= height) return;
  const i = (y * width + x) * 4;
  rgba[i] = r;
  rgba[i + 1] = g;
  rgba[i + 2] = b;
  rgba[i + 3] = a;
}

function drawRoundedRectRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  x0: number,
  y0: number,
  rectW: number,
  rectH: number,
  radius: number,
  colorHex: string,
): void {
  const c = parseCssHex(colorHex) ?? { r: 254, g: 229, b: 0, a: 1 };
  const alpha = Math.round(c.a * 255);
  const r = Math.max(0, Math.min(radius, Math.floor(Math.min(rectW, rectH) / 2)));

  for (let y = y0; y < y0 + rectH; y += 1) {
    for (let x = x0; x < x0 + rectW; x += 1) {
      const lx = x - x0;
      const ly = y - y0;
      let inside = true;

      if (lx < r && ly < r) {
        const dx = r - lx - 0.5;
        const dy = r - ly - 0.5;
        inside = dx * dx + dy * dy <= r * r;
      } else if (lx >= rectW - r && ly < r) {
        const dx = lx - (rectW - r) + 0.5;
        const dy = r - ly - 0.5;
        inside = dx * dx + dy * dy <= r * r;
      } else if (lx < r && ly >= rectH - r) {
        const dx = r - lx - 0.5;
        const dy = ly - (rectH - r) + 0.5;
        inside = dx * dx + dy * dy <= r * r;
      } else if (lx >= rectW - r && ly >= rectH - r) {
        const dx = lx - (rectW - r) + 0.5;
        const dy = ly - (rectH - r) + 0.5;
        inside = dx * dx + dy * dy <= r * r;
      }

      if (inside) {
        setPixel(rgba, width, height, x, y, c.r, c.g, c.b, alpha);
      }
    }
  }
}

function drawCircleRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  cx: number,
  cy: number,
  radius: number,
  colorHex: string,
): void {
  const c = parseCssHex(colorHex) ?? { r: 25, g: 25, b: 25, a: 1 };
  const alpha = Math.round(c.a * 255);
  const r2 = radius * radius;
  const xMin = Math.floor(cx - radius);
  const xMax = Math.ceil(cx + radius);
  const yMin = Math.floor(cy - radius);
  const yMax = Math.ceil(cy + radius);
  for (let y = yMin; y <= yMax; y += 1) {
    for (let x = xMin; x <= xMax; x += 1) {
      const dx = x - cx;
      const dy = y - cy;
      if (dx * dx + dy * dy <= r2) {
        setPixel(rgba, width, height, x, y, c.r, c.g, c.b, alpha);
      }
    }
  }
}

/**
 * Renders the 162x162 square commonIcoTheme.png using current theme palette (CC0 geometric icon).
 */
export function renderThemeIconPng(theme: ThemeProject): Uint8Array {
  const custom = theme.assets.themeIcon;
  if (custom) {
    return dataUrlToBytes(custom.dataUrl);
  }
  const size = 162;
  const rgba = new Uint8ClampedArray(size * size * 4);
  // Square fill (KakaoTalk masks rounded corners at runtime)
  drawRoundedRectRgba(rgba, size, size, 0, 0, size, size, 0, theme.colors.chatBg);
  // Subtle accent bar at top
  drawRoundedRectRgba(rgba, size, size, 0, 0, size, 28, 0, theme.colors.headerBg);
  // Stylized chat bubble in center
  drawRoundedRectRgba(
    rgba,
    size,
    size,
    28,
    46,
    106,
    72,
    24,
    theme.colors.sendBubbleBg,
  );
  // 3 dots inside bubble
  drawCircleRgba(rgba, size, size, 58, 82, 7, theme.colors.sendBubbleText);
  drawCircleRgba(rgba, size, size, 81, 82, 7, theme.colors.sendBubbleText);
  drawCircleRgba(rgba, size, size, 104, 82, 7, theme.colors.sendBubbleText);
  return encodeRgbaToPng(rgba, size, size);
}

export const BUBBLE_BASE_WIDTH_1X = 52;
export const BUBBLE_BASE_HEIGHT_1X = 38;
export const BUBBLE_CAP_X_1X = Math.floor(BUBBLE_BASE_WIDTH_1X / 2); // 26pt (dead-center of flat top/bottom)
export const BUBBLE_CAP_Y_1X = Math.floor(BUBBLE_BASE_HEIGHT_1X / 2); // 19pt (dead-center of flat left/right)

/**
 * Renders a crisp KakaoTalk chat bubble PNG for iOS (@2x/@3x) or Android (.9.png with exact 1px border patch lines).
 * Geometry guarantees a wide flat stretchable band at (BUBBLE_CAP_X_1X, BUBBLE_CAP_Y_1X) so UIImage
 * stretchableImage(withLeftCapWidth:topCapHeight:) and Android 9-patch NEVER distort rounded corners or tail.
 */
export function renderBubblePng(options: {
  bgColor: string;
  borderColor?: string;
  bubbles: BubbleConfig;
  side: 'send' | 'receive';
  withTail: boolean;
  scale: 2 | 3;
  ninePatch?: boolean;
}): Uint8Array {
  const { bgColor, borderColor, bubbles, side, withTail, scale, ninePatch = false } = options;
  const contentW = BUBBLE_BASE_WIDTH_1X * scale;
  const contentH = BUBBLE_BASE_HEIGHT_1X * scale;
  const width = ninePatch ? contentW + 2 : contentW;
  const height = ninePatch ? contentH + 2 : contentH;
  const offset = ninePatch ? 1 : 0;

  const rgba = new Uint8ClampedArray(width * height * 4);
  const padX = 5 * scale;
  const padY = 2 * scale;
  const bodyW = contentW - padX * 2; // 42pt * scale
  const bodyH = contentH - padY * 2; // 34pt * scale
  // Clamp radius <= 14pt so flat middle band is at least 14pt wide x 6pt tall around (capX=26, capY=19)
  const radius = Math.min(Math.min(bubbles.cornerRadius, 14) * scale, Math.floor(bodyH / 2) - 2);

  // Optional crisp 1pt outer border rim for dark-theme bubble legibility
  if (borderColor) {
    drawRoundedRectRgba(
      rgba,
      width,
      height,
      offset + padX,
      offset + padY,
      bodyW,
      bodyH,
      radius,
      borderColor,
    );
    const stroke = Math.max(1, Math.round(scale * 0.75));
    drawRoundedRectRgba(
      rgba,
      width,
      height,
      offset + padX + stroke,
      offset + padY + stroke,
      bodyW - stroke * 2,
      bodyH - stroke * 2,
      Math.max(1, radius - stroke),
      bgColor,
    );
  } else {
    drawRoundedRectRgba(
      rgba,
      width,
      height,
      offset + padX,
      offset + padY,
      bodyW,
      bodyH,
      radius,
      bgColor,
    );
  }

  // Draw sleek curved speech-bubble tail strictly inside outer corner cap region (y < 14pt, never crossing capX/capY)
  if (withTail && bubbles.tailStyle !== 'none') {
    const c = parseCssHex(bgColor) ?? { r: 254, g: 229, b: 0, a: 1 };
    const alpha = Math.round(c.a * 255);
    const tailTopY = offset + padY + 1 * scale;
    const tailH = 10 * scale;
    const tailExtend = 5 * scale;

    for (let dy = 0; dy < tailH; dy += 1) {
      const t = dy / Math.max(1, tailH - 1); // 0 at top tip -> 1 at lower join
      // Tapered curve: extends farthest near top (t ~ 0.15) then curves cleanly back into body
      const reach =
        bubbles.tailStyle === 'sharp'
          ? Math.round(tailExtend * (1 - t))
          : Math.round(tailExtend * Math.pow(1 - t, 1.35));
      if (reach <= 0) continue;
      const py = tailTopY + dy;

      if (side === 'send') {
        // Connect smoothly from inside the rounded top-right arc out to right tip
        const startX = offset + padX + bodyW - Math.round(radius * 0.45);
        const endX = Math.min(offset + contentW - 1, offset + padX + bodyW + reach - 1);
        for (let px = startX; px <= endX; px += 1) {
          setPixel(rgba, width, height, px, py, c.r, c.g, c.b, alpha);
        }
      } else {
        const startX = Math.max(offset, offset + padX - reach);
        const endX = offset + padX + Math.round(radius * 0.45);
        for (let px = startX; px <= endX; px += 1) {
          setPixel(rgba, width, height, px, py, c.r, c.g, c.b, alpha);
        }
      }
    }
  }

  // Draw Android 9-patch 1px black border lines strictly inside the flat middle band
  if (ninePatch) {
    const stretchXStart = offset + (BUBBLE_CAP_X_1X - 3) * scale;
    const stretchXEnd = offset + (BUBBLE_CAP_X_1X + 3) * scale;
    const stretchYStart = offset + (BUBBLE_CAP_Y_1X - 2) * scale;
    const stretchYEnd = offset + (BUBBLE_CAP_Y_1X + 2) * scale;

    // Top edge: stretchable X
    for (let x = stretchXStart; x <= stretchXEnd; x += 1) {
      setPixel(rgba, width, height, x, 0, 0, 0, 0, 255);
    }
    // Left edge: stretchable Y
    for (let y = stretchYStart; y <= stretchYEnd; y += 1) {
      setPixel(rgba, width, height, 0, y, 0, 0, 0, 255);
    }

    // Bottom edge: content padding X
    const padLeft = Math.max(
      offset + padX + 4 * scale,
      Math.min(Math.floor(width / 2) - 2, (bubbles.insets.left + 4) * scale),
    );
    const padRight = Math.max(
      offset + padX + 4 * scale,
      Math.min(Math.floor(width / 2) - 2, (bubbles.insets.right + 4) * scale),
    );
    for (let x = padLeft; x <= width - 1 - padRight; x += 1) {
      setPixel(rgba, width, height, x, height - 1, 0, 0, 0, 255);
    }

    // Right edge: content padding Y
    const padTop = Math.max(
      offset + padY + 4 * scale,
      Math.min(Math.floor(height / 2) - 2, bubbles.insets.top * scale),
    );
    const padBottom = Math.max(
      offset + padY + 4 * scale,
      Math.min(Math.floor(height / 2) - 2, bubbles.insets.bottom * scale),
    );
    for (let y = padTop; y <= height - 1 - padBottom; y += 1) {
      setPixel(rgba, width, height, width - 1, y, 0, 0, 0, 255);
    }
  }

  return encodeRgbaToPng(rgba, width, height);
}

/**
 * Renders a crisp geometric tab icon PNG at @2x or @3x.
 */
export function renderTabIconPng(
  kind: 'friends' | 'chats' | 'openchats' | 'shopping' | 'more',
  colorHex: string,
  scale: 2 | 3,
): Uint8Array {
  const size = 28 * scale;
  const rgba = new Uint8ClampedArray(size * size * 4);
  const cx = size / 2;
  const cy = size / 2;

  if (kind === 'friends') {
    drawCircleRgba(rgba, size, size, cx, cy - 5 * scale, 4.5 * scale, colorHex);
    drawRoundedRectRgba(
      rgba,
      size,
      size,
      Math.round(cx - 8 * scale),
      Math.round(cy + 2 * scale),
      16 * scale,
      8 * scale,
      4 * scale,
      colorHex,
    );
  } else if (kind === 'chats') {
    drawRoundedRectRgba(
      rgba,
      size,
      size,
      4 * scale,
      5 * scale,
      20 * scale,
      15 * scale,
      7 * scale,
      colorHex,
    );
    drawRoundedRectRgba(
      rgba,
      size,
      size,
      8 * scale,
      18 * scale,
      5 * scale,
      5 * scale,
      1 * scale,
      colorHex,
    );
  } else if (kind === 'openchats') {
    drawRoundedRectRgba(
      rgba,
      size,
      size,
      3 * scale,
      5 * scale,
      14 * scale,
      11 * scale,
      5 * scale,
      colorHex,
    );
    drawRoundedRectRgba(
      rgba,
      size,
      size,
      11 * scale,
      12 * scale,
      14 * scale,
      11 * scale,
      5 * scale,
      colorHex,
    );
  } else if (kind === 'shopping') {
    drawRoundedRectRgba(
      rgba,
      size,
      size,
      6 * scale,
      9 * scale,
      16 * scale,
      14 * scale,
      3 * scale,
      colorHex,
    );
    drawRoundedRectRgba(
      rgba,
      size,
      size,
      10 * scale,
      5 * scale,
      8 * scale,
      5 * scale,
      2 * scale,
      colorHex,
    );
  } else {
    drawCircleRgba(rgba, size, size, cx - 7 * scale, cy, 2.5 * scale, colorHex);
    drawCircleRgba(rgba, size, size, cx, cy, 2.5 * scale, colorHex);
    drawCircleRgba(rgba, size, size, cx + 7 * scale, cy, 2.5 * scale, colorHex);
  }

  return encodeRgbaToPng(rgba, size, size);
}

/**
 * Renders passcode bullet PNG (crisp hollow ring when empty, solid dot when filled).
 */
export function renderPasscodeBulletPng(
  colorHex: string,
  scale: 2 | 3,
  filled = true,
): Uint8Array {
  const size = 20 * scale;
  const rgba = new Uint8ClampedArray(size * size * 4);
  const cx = size / 2;
  const cy = size / 2;
  const outerR = 7.5 * scale;
  if (filled) {
    drawCircleRgba(rgba, size, size, cx, cy, outerR, colorHex);
  } else {
    const innerR = 5.4 * scale;
    const c = parseCssHex(colorHex) ?? { r: 148, g: 163, b: 184, a: 1 };
    const alpha = Math.round(c.a * 255);
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const d = Math.hypot(x - cx, y - cy);
        if (d <= outerR && d >= innerR) {
          setPixel(rgba, size, size, x, y, c.r, c.g, c.b, alpha);
        }
      }
    }
  }
  return encodeRgbaToPng(rgba, size, size);
}

/**
 * Returns user-uploaded custom asset bytes or falls back to procedural generator.
 */
export function getAssetBytesOrGenerate(
  theme: ThemeProject,
  slot: AssetSlotId,
  fallback: () => Uint8Array,
): Uint8Array {
  const custom = theme.assets[slot];
  if (custom?.dataUrl) {
    return dataUrlToBytes(custom.dataUrl);
  }
  return fallback();
}

/**
 * Browser helper: reads an uploaded image File and extracts natural pixel dimensions.
 */
export async function readImageFileAsCustomAsset(
  slot: AssetSlotId,
  file: File,
): Promise<{
  slot: AssetSlotId;
  fileName: string;
  dataUrl: string;
  width: number;
  height: number;
  byteSize: number;
}> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('이미지 파일을 읽지 못했습니다.'));
    reader.readAsDataURL(file);
  });

  const dims = await new Promise<{ width: number; height: number }>((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => resolve({ width: 0, height: 0 });
    img.src = dataUrl;
  });

  return {
    slot,
    fileName: file.name,
    dataUrl,
    width: dims.width,
    height: dims.height,
    byteSize: file.size,
  };
}
