import {
  clampNormalizedPan,
  computeCoverScale,
  getOrientedDimensions,
  type CropTransform,
} from './cropMath';
import { inspectNinePatchRgba } from './pngUtils';
import type { ThemeImageSpec } from './themeImageSpecs';
import type { BubbleConfig, CropAlignMode, CustomAsset } from './types';

function drawCroppedToCanvas(
  img: HTMLImageElement,
  transform: CropTransform,
  targetW: number,
  targetH: number,
): HTMLCanvasElement {
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;
  const { width: orientedW, height: orientedH } = getOrientedDimensions(
    srcW,
    srcH,
    transform.rotation,
  );
  const clamped = clampNormalizedPan(
    transform.normOffsetX,
    transform.normOffsetY,
    orientedW,
    orientedH,
    targetW,
    targetH,
    transform.zoom,
  );
  const scale = computeCoverScale(orientedW, orientedH, targetW, targetH) * transform.zoom;
  const offsetX = clamped.normOffsetX * targetW;
  const offsetY = clamped.normOffsetY * targetH;

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.save();
  ctx.translate(targetW / 2 + offsetX, targetH / 2 + offsetY);
  ctx.scale(scale, scale);
  if (transform.flipH) ctx.scale(-1, 1);
  ctx.rotate((transform.rotation * Math.PI) / 180);
  ctx.drawImage(img, -srcW / 2, -srcH / 2, srcW, srcH);
  ctx.restore();
  return canvas;
}

/**
 * Wraps a rendered bubble canvas with a valid 1px Android 9-patch border (.9.png)
 * unless the canvas already has a valid 1px nine-patch border.
 */
function wrapCanvasAsNinePatch(
  source: HTMLCanvasElement,
  insets: BubbleConfig['insets'],
  scale: 2 | 3,
): HTMLCanvasElement {
  const srcCtx = source.getContext('2d', { willReadFrequently: true });
  if (srcCtx) {
    const existing = srcCtx.getImageData(0, 0, source.width, source.height);
    if (inspectNinePatchRgba(existing.data, source.width, source.height).valid) {
      return source;
    }
  }

  const w = source.width + 2;
  const h = source.height + 2;
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d');
  if (!ctx) return out;

  ctx.drawImage(source, 1, 1);
  ctx.fillStyle = '#000000';

  // Stretch X (top edge)
  const sx0 = Math.max(2, Math.floor(w * 0.42));
  const sx1 = Math.min(w - 3, Math.ceil(w * 0.58));
  ctx.fillRect(sx0, 0, Math.max(1, sx1 - sx0 + 1), 1);

  // Stretch Y (left edge)
  const sy0 = Math.max(2, Math.floor(h * 0.42));
  const sy1 = Math.min(h - 3, Math.ceil(h * 0.58));
  ctx.fillRect(0, sy0, 1, Math.max(1, sy1 - sy0 + 1));

  // Content padding X (bottom edge)
  const padL = Math.max(2, Math.min(Math.floor(w / 2) - 2, insets.left * scale));
  const padR = Math.max(2, Math.min(Math.floor(w / 2) - 2, insets.right * scale));
  ctx.fillRect(padL, h - 1, Math.max(1, w - padR - padL), 1);

  // Content padding Y (right edge)
  const padT = Math.max(2, Math.min(Math.floor(h / 2) - 2, insets.top * scale));
  const padB = Math.max(2, Math.min(Math.floor(h / 2) - 2, insets.bottom * scale));
  ctx.fillRect(w - 1, padT, 1, Math.max(1, h - padB - padT));

  return out;
}

function estimateBase64Bytes(dataUrl: string): number {
  const comma = dataUrl.indexOf(',');
  const b64Len = comma >= 0 ? dataUrl.length - comma - 1 : dataUrl.length;
  return Math.round((b64Len * 3) / 4);
}

function release(canvas: HTMLCanvasElement): void {
  canvas.width = 0;
  canvas.height = 0;
}

/**
 * Renders spec-compliant PNG outputs from an HTMLImageElement and crop transform:
 * - Primary master PNG (exact iOS @3x or target size)
 * - Exact @2x PNG (2/3 dimensions) when spec.generate2x is true
 * - Android xxhdpi + xhdpi variants (with automatic .9.png border wrap for bubbles)
 */
export function renderCroppedCustomAsset(params: {
  img: HTMLImageElement;
  fileName: string;
  spec: ThemeImageSpec;
  transform: CropTransform;
  alignMode: CropAlignMode;
  bubbles: BubbleConfig;
  faceCount?: number;
  selectedFaceIndex?: number | 'all';
  hasOriginalInIdb?: boolean;
}): CustomAsset {
  const {
    img,
    fileName,
    spec,
    transform,
    alignMode,
    bubbles,
    faceCount,
    selectedFaceIndex,
    hasOriginalInIdb,
  } = params;

  // 1. Primary (@3x / exact) master
  const masterCanvas = drawCroppedToCanvas(img, transform, spec.targetWidth, spec.targetHeight);
  const dataUrl = masterCanvas.toDataURL('image/png');
  const byteSize = estimateBase64Bytes(dataUrl);

  // 2. @2x companion (exact 2:3 pixel ratio for iOS validator compliance)
  let dataUrl2x: string | undefined;
  let width2x: number | undefined;
  let height2x: number | undefined;
  let canvas2x: HTMLCanvasElement | null = null;

  if (spec.generate2x) {
    width2x = Math.max(2, Math.round((spec.targetWidth * 2) / 3));
    height2x = Math.max(2, Math.round((spec.targetHeight * 2) / 3));
    canvas2x = drawCroppedToCanvas(img, transform, width2x, height2x);
    dataUrl2x = canvas2x.toDataURL('image/png');
  }

  // 3. Android specific aspect/size or 9-patch wrap
  let dataUrlAndroid: string | undefined;
  let widthAndroid: number | undefined;
  let heightAndroid: number | undefined;
  let dataUrlAndroidXhdpi: string | undefined;
  let widthAndroidXhdpi: number | undefined;
  let heightAndroidXhdpi: number | undefined;

  if (spec.androidNinePatch) {
    const nine3x = wrapCanvasAsNinePatch(masterCanvas, bubbles.insets, 3);
    dataUrlAndroid = nine3x.toDataURL('image/png');
    widthAndroid = nine3x.width;
    heightAndroid = nine3x.height;
    if (nine3x !== masterCanvas) release(nine3x);

    if (canvas2x) {
      const nine2x = wrapCanvasAsNinePatch(canvas2x, bubbles.insets, 2);
      dataUrlAndroidXhdpi = nine2x.toDataURL('image/png');
      widthAndroidXhdpi = nine2x.width;
      heightAndroidXhdpi = nine2x.height;
      if (nine2x !== canvas2x) release(nine2x);
    }
  } else if (
    spec.androidWidth &&
    spec.androidHeight &&
    (spec.androidWidth !== spec.targetWidth || spec.androidHeight !== spec.targetHeight)
  ) {
    const andCanvas = drawCroppedToCanvas(img, transform, spec.androidWidth, spec.androidHeight);
    dataUrlAndroid = andCanvas.toDataURL('image/png');
    widthAndroid = spec.androidWidth;
    heightAndroid = spec.androidHeight;
    release(andCanvas);

    if (spec.generate2x) {
      widthAndroidXhdpi = Math.max(2, Math.round((spec.androidWidth * 2) / 3));
      heightAndroidXhdpi = Math.max(2, Math.round((spec.androidHeight * 2) / 3));
      const andXhdpi = drawCroppedToCanvas(img, transform, widthAndroidXhdpi, heightAndroidXhdpi);
      dataUrlAndroidXhdpi = andXhdpi.toDataURL('image/png');
      release(andXhdpi);
    }
  }

  release(masterCanvas);
  if (canvas2x) release(canvas2x);

  return {
    slot: spec.slot,
    fileName: fileName.replace(/\.(jpe?g|webp|gif|bmp)$/i, '.png'),
    dataUrl,
    width: spec.targetWidth,
    height: spec.targetHeight,
    byteSize,
    dataUrl2x,
    width2x,
    height2x,
    dataUrlAndroid,
    widthAndroid,
    heightAndroid,
    dataUrlAndroidXhdpi,
    widthAndroidXhdpi,
    heightAndroidXhdpi,
    cropMeta: {
      zoom: transform.zoom,
      normOffsetX: transform.normOffsetX,
      normOffsetY: transform.normOffsetY,
      rotation: transform.rotation,
      flipH: transform.flipH,
      alignMode,
      faceCount,
      selectedFaceIndex,
    },
    hasOriginalInIdb,
  };
}
