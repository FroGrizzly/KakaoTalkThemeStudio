import type { CropAlignMode, CropMetadata } from './types';

export interface NormalizedFaceBox {
  /** Normalized [0..1] in oriented (post-rotation, post-flipH) image space */
  x: number;
  y: number;
  w: number;
  h: number;
  score: number;
  rightEye?: { x: number; y: number };
  leftEye?: { x: number; y: number };
}

export interface CropTransform {
  zoom: number;
  /** Pan offset normalized to targetWidth / targetHeight */
  normOffsetX: number;
  normOffsetY: number;
  rotation: 0 | 90 | 180 | 270;
  flipH: boolean;
}

export const MIN_ZOOM = 1.0;
export const MAX_ZOOM = 6.0;

export function getOrientedDimensions(
  srcW: number,
  srcH: number,
  rotation: 0 | 90 | 180 | 270,
): { width: number; height: number } {
  return rotation % 180 === 0
    ? { width: srcW, height: srcH }
    : { width: srcH, height: srcW };
}

/**
 * Computes minimum cover scale so the oriented source image completely covers targetW x targetH
 * with zero transparent margins.
 */
export function computeCoverScale(
  orientedW: number,
  orientedH: number,
  targetW: number,
  targetH: number,
): number {
  if (orientedW <= 0 || orientedH <= 0) return 1;
  return Math.max(targetW / orientedW, targetH / orientedH);
}

/**
 * Clamps normalized pan offsets (normOffsetX = offsetX / targetW, normOffsetY = offsetY / targetH)
 * so the scaled image always covers the entire target crop rectangle with zero blank margin.
 */
export function clampNormalizedPan(
  normOffsetX: number,
  normOffsetY: number,
  orientedW: number,
  orientedH: number,
  targetW: number,
  targetH: number,
  zoom: number,
): { normOffsetX: number; normOffsetY: number } {
  const safeZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom));
  const cover = computeCoverScale(orientedW, orientedH, targetW, targetH);
  const scale = cover * safeZoom;
  const drawW = orientedW * scale;
  const drawH = orientedH * scale;
  const maxNormX = Math.max(0, (drawW - targetW) / 2 / targetW);
  const maxNormY = Math.max(0, (drawH - targetH) / 2 / targetH);
  return {
    normOffsetX: Math.max(-maxNormX, Math.min(maxNormX, normOffsetX)),
    normOffsetY: Math.max(-maxNormY, Math.min(maxNormY, normOffsetY)),
  };
}

/**
 * Computes effective scale factor (drawn px / source px) to warn users when upscaling a low-res photo.
 */
export function computeEffectiveUpscale(
  srcW: number,
  srcH: number,
  rotation: 0 | 90 | 180 | 270,
  targetW: number,
  targetH: number,
  zoom: number,
): number {
  const { width, height } = getOrientedDimensions(srcW, srcH, rotation);
  return computeCoverScale(width, height, targetW, targetH) * Math.max(MIN_ZOOM, zoom);
}

/**
 * Computes the union bounding box across multiple detected faces so "전체 얼굴 포함"
 * frames every detected face cleanly.
 */
export function mergeFaceBoxes(faces: NormalizedFaceBox[]): NormalizedFaceBox | null {
  if (faces.length === 0) return null;
  if (faces.length === 1) return faces[0];
  let minX = 1;
  let minY = 1;
  let maxX = 0;
  let maxY = 0;
  let sumScore = 0;
  for (const f of faces) {
    minX = Math.min(minX, f.x);
    minY = Math.min(minY, f.y);
    maxX = Math.max(maxX, f.x + f.w);
    maxY = Math.max(maxY, f.y + f.h);
    sumScore += f.score;
  }
  return {
    x: minX,
    y: minY,
    w: Math.max(0.01, maxX - minX),
    h: Math.max(0.01, maxY - minY),
    score: sumScore / faces.length,
  };
}

/**
 * Computes optimal (zoom, normOffsetX, normOffsetY) to place a detected face (or merged group)
 * onto the target slot's eye-line anchor with asymmetric headroom so hair/forehead isn't clipped.
 */
export function computeFaceAutoCrop(params: {
  face: NormalizedFaceBox;
  srcW: number;
  srcH: number;
  rotation: 0 | 90 | 180 | 270;
  targetW: number;
  targetH: number;
  safeX: number;
  safeEyeY: number;
  targetFaceFill: number;
  alignMode: CropAlignMode;
  maxAutoZoom?: number;
}): { zoom: number; normOffsetX: number; normOffsetY: number } {
  const {
    face,
    srcW,
    srcH,
    rotation,
    targetW,
    targetH,
    safeX,
    safeEyeY,
    targetFaceFill,
    alignMode,
    maxAutoZoom = 3.2,
  } = params;

  const { width: orientedW, height: orientedH } = getOrientedDimensions(srcW, srcH, rotation);
  const cover = computeCoverScale(orientedW, orientedH, targetW, targetH);

  // Anchor on eye-line when keypoints exist (blended with box center X for stability),
  // otherwise at ~38% down from top of face bbox (approximate eye-line with headroom).
  let anchorU = face.x + face.w / 2;
  let anchorV = face.y + face.h * 0.38;
  if (face.rightEye && face.leftEye) {
    const midEyeX = (face.rightEye.x + face.leftEye.x) / 2;
    const midEyeY = (face.rightEye.y + face.leftEye.y) / 2;
    anchorU = 0.5 * midEyeX + 0.5 * (face.x + face.w / 2);
    anchorV = midEyeY;
  }

  // Target anchor inside output crop frame
  const destX = alignMode === 'safe-zone' ? safeX : 0.5;
  const destY = alignMode === 'safe-zone' ? safeEyeY : 0.44;

  // Compute zoom so face fills targetFaceFill vertically while keeping width <= 72% of frame
  const safeFaceH = Math.max(0.03, face.h);
  const safeFaceW = Math.max(0.03, face.w);
  const zoomByH = (targetFaceFill * targetH) / (safeFaceH * orientedH * cover);
  const zoomMaxByW = (0.72 * targetW) / (safeFaceW * orientedW * cover);
  // Avoid excessive upscaling on very small/distant faces
  const zoom = Math.max(
    MIN_ZOOM,
    Math.min(maxAutoZoom, Math.min(zoomByH, zoomMaxByW)),
  );

  const scale = cover * zoom;
  const drawW = orientedW * scale;
  const drawH = orientedH * scale;

  const offsetX = targetW * (destX - 0.5) - (anchorU - 0.5) * drawW;
  const offsetY = targetH * (destY - 0.5) - (anchorV - 0.5) * drawH;

  const clamped = clampNormalizedPan(
    offsetX / targetW,
    offsetY / targetH,
    orientedW,
    orientedH,
    targetW,
    targetH,
    zoom,
  );

  return {
    zoom,
    normOffsetX: clamped.normOffsetX,
    normOffsetY: clamped.normOffsetY,
  };
}

/**
 * Computes pan offsets to align an arbitrary normalized point (u, v) in oriented image space
 * to a destination normalized anchor (destX, destY) in the crop frame, keeping current zoom.
 */
export function computePointCenterPan(params: {
  pointU: number;
  pointV: number;
  destX: number;
  destY: number;
  srcW: number;
  srcH: number;
  rotation: 0 | 90 | 180 | 270;
  targetW: number;
  targetH: number;
  zoom: number;
}): { normOffsetX: number; normOffsetY: number } {
  const { pointU, pointV, destX, destY, srcW, srcH, rotation, targetW, targetH, zoom } = params;
  const { width: orientedW, height: orientedH } = getOrientedDimensions(srcW, srcH, rotation);
  const scale = computeCoverScale(orientedW, orientedH, targetW, targetH) * zoom;
  const drawW = orientedW * scale;
  const drawH = orientedH * scale;
  const offsetX = targetW * (destX - 0.5) - (pointU - 0.5) * drawW;
  const offsetY = targetH * (destY - 0.5) - (pointV - 0.5) * drawH;
  return clampNormalizedPan(
    offsetX / targetW,
    offsetY / targetH,
    orientedW,
    orientedH,
    targetW,
    targetH,
    zoom,
  );
}

/**
 * Maps a normalized point (u, v) from oriented source image space into target crop frame [0..1]^2.
 * Used to render detected face bounding boxes directly on the live crop preview canvas.
 */
export function mapOrientedPointToCropFrame(params: {
  u: number;
  v: number;
  srcW: number;
  srcH: number;
  rotation: 0 | 90 | 180 | 270;
  targetW: number;
  targetH: number;
  zoom: number;
  normOffsetX: number;
  normOffsetY: number;
}): { x: number; y: number } {
  const { u, v, srcW, srcH, rotation, targetW, targetH, zoom, normOffsetX, normOffsetY } = params;
  const { width: orientedW, height: orientedH } = getOrientedDimensions(srcW, srcH, rotation);
  const scale = computeCoverScale(orientedW, orientedH, targetW, targetH) * zoom;
  const drawW = orientedW * scale;
  const drawH = orientedH * scale;
  const px = targetW * (0.5 + normOffsetX) + (u - 0.5) * drawW;
  const py = targetH * (0.5 + normOffsetY) + (v - 0.5) * drawH;
  return { x: px / targetW, y: py / targetH };
}

/**
 * Pure-TS Sobel edge-energy + center-prior salience centroid for non-human images
 * (characters, illustrations, pets, logos) when face detection finds 0 human faces.
 */
export function computeSalienceCentroid(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
): { u: number; v: number } {
  if (width < 4 || height < 4) return { u: 0.5, v: 0.45 };

  const lum = new Float32Array(width * height);
  for (let i = 0; i < width * height; i += 1) {
    const o = i * 4;
    const a = rgba[o + 3] / 255;
    lum[i] = (0.299 * rgba[o] + 0.587 * rgba[o + 1] + 0.114 * rgba[o + 2]) * a;
  }

  let sumW = 0;
  let sumX = 0;
  let sumY = 0;

  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const idx = y * width + x;
      const gx =
        -lum[idx - width - 1] +
        lum[idx - width + 1] -
        2 * lum[idx - 1] +
        2 * lum[idx + 1] -
        lum[idx + width - 1] +
        lum[idx + width + 1];
      const gy =
        -lum[idx - width - 1] -
        2 * lum[idx - width] -
        lum[idx - width + 1] +
        lum[idx + width - 1] +
        2 * lum[idx + width] +
        lum[idx + width + 1];

      const mag = Math.hypot(gx, gy);
      // Slight center-upper prior to avoid locking onto noisy border edges
      const nx = x / width - 0.5;
      const ny = y / height - 0.45;
      const prior = Math.exp(-(nx * nx + ny * ny) * 2.2);
      const w = mag * prior;
      sumW += w;
      sumX += w * (x / width);
      sumY += w * (y / height);
    }
  }

  if (sumW < 1e-3) return { u: 0.5, v: 0.45 };
  return {
    u: Math.max(0.1, Math.min(0.9, sumX / sumW)),
    v: Math.max(0.1, Math.min(0.9, sumY / sumW)),
  };
}

export function createDefaultCropMeta(): CropMetadata {
  return {
    zoom: 1,
    normOffsetX: 0,
    normOffsetY: 0,
    rotation: 0,
    flipH: false,
    alignMode: 'safe-zone',
  };
}
