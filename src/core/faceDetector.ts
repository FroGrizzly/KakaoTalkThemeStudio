import type { FaceDetector as MediaPipeFaceDetector } from '@mediapipe/tasks-vision';
import {
  computeSalienceCentroid,
  getOrientedDimensions,
  type NormalizedFaceBox,
} from './cropMath';

export interface FaceDetectionResult {
  engine: 'mediapipe' | 'salience-fallback' | 'error';
  faces: NormalizedFaceBox[];
  saliencePoint?: { u: number; v: number };
  errorMessage?: string;
}

let detectorPromise: Promise<MediaPipeFaceDetector> | null = null;

function getBaseUrl(): string {
  const base = import.meta.env.BASE_URL || '/';
  return base.endsWith('/') ? base : `${base}/`;
}

async function getOrCreateDetector(): Promise<MediaPipeFaceDetector> {
  if (!detectorPromise) {
    detectorPromise = (async () => {
      const { FilesetResolver, FaceDetector } = await import('@mediapipe/tasks-vision');
      const base = getBaseUrl();
      const wasmRoot = `${base}mediapipe/wasm`;
      const modelPath = `${base}mediapipe/blaze_face_short_range.tflite`;
      const vision = await FilesetResolver.forVisionTasks(wasmRoot);
      return FaceDetector.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: modelPath,
          // Single-threaded CPU delegate avoids Safari WebGL context loss and COOP/COEP issues on GitHub Pages
          delegate: 'CPU',
        },
        runningMode: 'IMAGE',
        minDetectionConfidence: 0.45,
      });
    })().catch((err) => {
      detectorPromise = null;
      throw err;
    });
  }
  return detectorPromise;
}

/**
 * Renders the source image onto a <= maxDim offscreen canvas with current rotation + flipH applied,
 * so rotated portraits are upright before running BlazeFace or salience estimation.
 */
function buildOrientedDetectionCanvas(
  img: HTMLImageElement,
  rotation: 0 | 90 | 180 | 270,
  flipH: boolean,
  maxDim = 640,
): HTMLCanvasElement {
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;
  const oriented = getOrientedDimensions(srcW, srcH, rotation);
  const scale = Math.min(1, maxDim / Math.max(oriented.width, oriented.height));
  const outW = Math.max(16, Math.round(oriented.width * scale));
  const outH = Math.max(16, Math.round(oriented.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return canvas;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.save();
  ctx.translate(outW / 2, outH / 2);
  ctx.scale(scale, scale);
  if (flipH) ctx.scale(-1, 1);
  ctx.rotate((rotation * Math.PI) / 180);
  ctx.drawImage(img, -srcW / 2, -srcH / 2, srcW, srcH);
  ctx.restore();
  return canvas;
}

function releaseCanvas(canvas: HTMLCanvasElement): void {
  canvas.width = 0;
  canvas.height = 0;
}

/**
 * Runs pure-TS Sobel edge-energy salience estimation on an oriented preview canvas.
 */
export function estimateSubjectCenter(
  img: HTMLImageElement,
  rotation: 0 | 90 | 180 | 270,
  flipH: boolean,
): { u: number; v: number } {
  const canvas = buildOrientedDetectionCanvas(img, rotation, flipH, 160);
  try {
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx || canvas.width < 4 || canvas.height < 4) {
      return { u: 0.5, v: 0.45 };
    }
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    return computeSalienceCentroid(imageData.data, canvas.width, canvas.height);
  } finally {
    releaseCanvas(canvas);
  }
}

/**
 * Detects faces in the oriented image using self-hosted MediaPipe BlazeFace (CPU/WASM).
 * Never throws: returns structured status + salience fallback if WASM fails or 0 faces found.
 */
export async function detectFacesInImage(
  img: HTMLImageElement,
  rotation: 0 | 90 | 180 | 270,
  flipH: boolean,
): Promise<FaceDetectionResult> {
  const canvas = buildOrientedDetectionCanvas(img, rotation, flipH, 640);
  const w = canvas.width;
  const h = canvas.height;

  try {
    const detector = await getOrCreateDetector();
    const raw = detector.detect(canvas);

    const faces: NormalizedFaceBox[] = [];
    for (const det of raw.detections ?? []) {
      const box = det.boundingBox;
      if (!box || box.width <= 0 || box.height <= 0) continue;

      const kps = det.keypoints ?? [];
      // MediaPipe BlazeFace keypoint order: 0=rightEye, 1=leftEye, 2=nose, 3=mouth, 4=rightEar, 5=leftEar
      const rightEye = kps[0] ? { x: kps[0].x, y: kps[0].y } : undefined;
      const leftEye = kps[1] ? { x: kps[1].x, y: kps[1].y } : undefined;
      const score = det.categories?.[0]?.score ?? 0.5;

      faces.push({
        x: Math.max(0, Math.min(1, box.originX / w)),
        y: Math.max(0, Math.min(1, box.originY / h)),
        w: Math.max(0.01, Math.min(1, box.width / w)),
        h: Math.max(0.01, Math.min(1, box.height / h)),
        score,
        rightEye,
        leftEye,
      });
    }

    // Sort by area * score descending so largest/clearest primary face is #1
    faces.sort((a, b) => b.w * b.h * b.score - a.w * a.h * a.score);

    const saliencePoint = estimateSubjectCenter(img, rotation, flipH);
    return {
      engine: 'mediapipe',
      faces,
      saliencePoint,
    };
  } catch (err) {
    const saliencePoint = estimateSubjectCenter(img, rotation, flipH);
    return {
      engine: 'error',
      faces: [],
      saliencePoint,
      errorMessage:
        err instanceof Error
          ? err.message
          : '얼굴 인식 모델(WASM)을 불러오지 못했습니다.',
    };
  } finally {
    releaseCanvas(canvas);
  }
}
