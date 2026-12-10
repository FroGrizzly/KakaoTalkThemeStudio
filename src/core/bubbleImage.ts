import { BUBBLE_CAP_X_1X, BUBBLE_CAP_Y_1X } from './assetRenderer';
import { encodeRgbaToPng, type DecodedPng } from './pngUtils';
import type { BubbleConfig, CustomAsset } from './types';

export type BubbleSlot = 'sendBubble1' | 'sendBubble2' | 'receiveBubble1' | 'receiveBubble2';
export type BubbleInsets = BubbleConfig['insets'];

export const BUBBLE_SLOTS: readonly BubbleSlot[] = [
  'sendBubble1',
  'sendBubble2',
  'receiveBubble1',
  'receiveBubble2',
];

/** iOS image base names (without @2x/@3x) for each bubble slot. */
export const BUBBLE_IOS_BASE_NAMES: Record<BubbleSlot, string> = {
  sendBubble1: 'chatroomBubbleSend01',
  sendBubble2: 'chatroomBubbleSend02',
  receiveBubble1: 'chatroomBubbleReceive01',
  receiveBubble2: 'chatroomBubbleReceive02',
};

export interface BubbleImageMetrics {
  cap?: { x: number; y: number };
  textInsets?: BubbleInsets;
}

/**
 * iOS stretch point (1x pt) for a bubble slot.
 * Imported themes keep their own value; uploaded images without one stretch at the center.
 */
export function resolveBubbleCap(asset: CustomAsset | undefined): { x: number; y: number } {
  if (asset?.bubbleCap) return asset.bubbleCap;
  if (asset && asset.width > 0 && asset.height > 0) {
    const w1x = Math.max(12, Math.round(asset.width / 3));
    const h1x = Math.max(12, Math.round(asset.height / 3));
    return { x: Math.floor(w1x / 2), y: Math.floor(h1x / 2) };
  }
  return { x: BUBBLE_CAP_X_1X, y: BUBBLE_CAP_Y_1X };
}

const SEAM_CHANNEL_TOLERANCE = 32;
const SEAM_MAX_MISMATCH_RATIO = 0.03;

function pixelsDiffer(png: DecodedPng, x1: number, y1: number, x2: number, y2: number): boolean {
  const a = (y1 * png.width + x1) * 4;
  const b = (y2 * png.width + x2) * 4;
  const alphaA = png.rgba[a + 3];
  const alphaB = png.rgba[b + 3];
  if (Math.abs(alphaA - alphaB) > SEAM_CHANNEL_TOLERANCE) return true;
  if (alphaA < 16 && alphaB < 16) return false;
  for (let c = 0; c < 3; c += 1) {
    if (Math.abs(png.rgba[a + c] - png.rgba[b + c]) > SEAM_CHANNEL_TOLERANCE) return true;
  }
  return false;
}

/**
 * True when stretching the 1px column at `xPx` and the 1px row at `yPx` leaves no visible seam:
 * each slice must match its neighbors along its whole length (a few anti-aliased pixels allowed).
 * This holds for plain bubbles stretched in their flat middle and for decorated bubbles
 * (e.g. a character in a corner) whose stretch lines avoid the decoration.
 */
export function isBubbleStretchSeamless(png: DecodedPng, xPx: number, yPx: number): boolean {
  const x = Math.round(xPx);
  const y = Math.round(yPx);
  if (x < 1 || y < 1 || x >= png.width - 1 || y >= png.height - 1) return false;

  let colMismatch = 0;
  for (let row = 0; row < png.height; row += 1) {
    if (pixelsDiffer(png, x, row, x - 1, row) || pixelsDiffer(png, x, row, x + 1, row)) {
      colMismatch += 1;
    }
  }
  let rowMismatch = 0;
  for (let col = 0; col < png.width; col += 1) {
    if (pixelsDiffer(png, col, y, col, y - 1) || pixelsDiffer(png, col, y, col, y + 1)) {
      rowMismatch += 1;
    }
  }
  return (
    colMismatch <= Math.max(1, png.height * SEAM_MAX_MISMATCH_RATIO) &&
    rowMismatch <= Math.max(1, png.width * SEAM_MAX_MISMATCH_RATIO)
  );
}

/**
 * Wraps a plain bubble PNG into an Android .9.png that stretches the same 1px column/row
 * as the iOS cap and pads content by the iOS text edge insets.
 */
export function wrapBubbleAsNinePatch(
  png: DecodedPng,
  cap: { x: number; y: number },
  textInsets: BubbleInsets,
  scale: 2 | 3,
): Uint8Array {
  const w = png.width + 2;
  const h = png.height + 2;
  const out = new Uint8Array(w * h * 4);
  for (let y = 0; y < png.height; y += 1) {
    out.set(
      png.rgba.subarray(y * png.width * 4, (y + 1) * png.width * 4),
      ((y + 1) * w + 1) * 4,
    );
  }
  const mark = (x: number, y: number) => {
    const o = (y * w + x) * 4;
    out[o] = 0;
    out[o + 1] = 0;
    out[o + 2] = 0;
    out[o + 3] = 255;
  };
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(v)));

  // Stretch marks (top edge = X, left edge = Y), offset by the 1px border
  mark(clamp(cap.x * scale, 0, png.width - 1) + 1, 0);
  mark(0, clamp(cap.y * scale, 0, png.height - 1) + 1);

  // Content padding (bottom edge = X, right edge = Y)
  const left = clamp(textInsets.left * scale, 0, png.width - 1);
  const right = clamp(png.width - textInsets.right * scale, left + 1, png.width);
  for (let x = left; x < right; x += 1) mark(x + 1, h - 1);
  const top = clamp(textInsets.top * scale, 0, png.height - 1);
  const bottom = clamp(png.height - textInsets.bottom * scale, top + 1, png.height);
  for (let y = top; y < bottom; y += 1) mark(w - 1, y + 1);

  return encodeRgbaToPng(out, w, h);
}

/** Pixel scale of a bubble asset's master image (@3x unless the file name says otherwise). */
export function bubbleMasterScale(asset: CustomAsset): 1 | 2 | 3 {
  if (/@2x\.png$/i.test(asset.fileName)) return 2;
  if (/@3x\.png$/i.test(asset.fileName)) return 3;
  // Imported archives that only ship the 1x file
  if (/^chatroomBubble[A-Za-z0-9]*\.png$/i.test(asset.fileName)) return 1;
  return 3;
}

/**
 * CSS border-image layout that reproduces iOS stretching: only the 1px column/row at the cap
 * stretches, so a character drawn on the bubble keeps its size.
 * All lengths are CSS px (= iOS pt); slices are image px.
 */
export function bubbleBorderImageLayout(asset: CustomAsset) {
  const scale = bubbleMasterScale(asset);
  const cap = resolveBubbleCap(asset);
  const clampSlice = (v: number, max: number) => Math.min(max, Math.max(0, Math.round(v)));
  const left = clampSlice(cap.x * scale, asset.width - 1);
  const top = clampSlice(cap.y * scale, asset.height - 1);
  const right = Math.max(0, asset.width - left - 1);
  const bottom = Math.max(0, asset.height - top - 1);
  return {
    widthPt: asset.width / scale,
    heightPt: asset.height / scale,
    slice: { top, right, bottom, left },
    border: { top: top / scale, right: right / scale, bottom: bottom / scale, left: left / scale },
  };
}
