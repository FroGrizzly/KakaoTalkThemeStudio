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

/**
 * Renders a chat bubble PNG for iOS (@2x/@3x) or Android (.9.png with exact 1px border patch lines).
 */
export function renderBubblePng(options: {
  bgColor: string;
  bubbles: BubbleConfig;
  side: 'send' | 'receive';
  withTail: boolean;
  scale: 2 | 3;
  ninePatch?: boolean;
}): Uint8Array {
  const { bgColor, bubbles, side, withTail, scale, ninePatch = false } = options;
  const contentW = 42 * scale;
  const contentH = 36 * scale;
  const width = ninePatch ? contentW + 2 : contentW;
  const height = ninePatch ? contentH + 2 : contentH;
  const offset = ninePatch ? 1 : 0;

  const rgba = new Uint8ClampedArray(width * height * 4);
  const padX = 4 * scale;
  const padY = 2 * scale;
  const bodyW = contentW - padX * 2;
  const bodyH = contentH - padY * 2;
  const radius = Math.min(bubbles.cornerRadius * scale, Math.floor(bodyH / 2) - 1);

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

  // Draw subtle tail notch if requested
  if (withTail && bubbles.tailStyle !== 'none') {
    const tailW = 5 * scale;
    const tailH = 7 * scale;
    const tailY = offset + padY + 4 * scale;
    const tailX =
      side === 'send'
        ? offset + padX + bodyW - 2 * scale
        : offset + padX - tailW + 2 * scale;
    const tailRadius = bubbles.tailStyle === 'rounded' ? 2 * scale : 0;
    drawRoundedRectRgba(rgba, width, height, tailX, tailY, tailW, tailH, tailRadius, bgColor);
  }

  // Draw Android 9-patch 1px black border lines
  if (ninePatch) {
    const stretchXStart = Math.max(2, Math.floor(width * 0.42));
    const stretchXEnd = Math.min(width - 3, Math.ceil(width * 0.58));
    const stretchYStart = Math.max(2, Math.floor(height * 0.42));
    const stretchYEnd = Math.min(height - 3, Math.ceil(height * 0.58));

    // Top edge: stretchable X
    for (let x = stretchXStart; x <= stretchXEnd; x += 1) {
      setPixel(rgba, width, height, x, 0, 0, 0, 0, 255);
    }
    // Left edge: stretchable Y
    for (let y = stretchYStart; y <= stretchYEnd; y += 1) {
      setPixel(rgba, width, height, 0, y, 0, 0, 0, 255);
    }

    // Bottom edge: content padding X
    const padLeft = Math.max(2, Math.min(Math.floor(width / 2) - 2, bubbles.insets.left * scale));
    const padRight = Math.max(2, Math.min(Math.floor(width / 2) - 2, bubbles.insets.right * scale));
    for (let x = padLeft; x <= width - 1 - padRight; x += 1) {
      setPixel(rgba, width, height, x, height - 1, 0, 0, 0, 255);
    }

    // Right edge: content padding Y
    const padTop = Math.max(2, Math.min(Math.floor(height / 2) - 2, bubbles.insets.top * scale));
    const padBottom = Math.max(
      2,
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
 * Renders passcode bullet PNG (empty or filled).
 */
export function renderPasscodeBulletPng(colorHex: string, scale: 2 | 3): Uint8Array {
  const size = 18 * scale;
  const rgba = new Uint8ClampedArray(size * size * 4);
  drawCircleRgba(rgba, size, size, size / 2, size / 2, 7 * scale, colorHex);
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
