import {
  AlertTriangle,
  Check,
  Crosshair,
  FlipHorizontal2,
  Loader2,
  Minus,
  Plus,
  RotateCcw,
  RotateCw,
  ScanFace,
  Sparkles,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { saveOriginalSourceToIdb } from '../core/assetStorage';
import {
  clampNormalizedPan,
  computeCoverScale,
  computeEffectiveUpscale,
  computeFaceAutoCrop,
  computePointCenterPan,
  getOrientedDimensions,
  mapOrientedPointToCropFrame,
  MAX_ZOOM,
  mergeFaceBoxes,
  MIN_ZOOM,
  type CropTransform,
  type NormalizedFaceBox,
} from '../core/cropMath';
import { renderCroppedCustomAsset } from '../core/cropRenderer';
import { prepareGlassBackdrop } from '../core/glassBackdrop';
import { detectFacesInImage, estimateSubjectCenter } from '../core/faceDetector';
import { THEME_IMAGE_SPECS } from '../core/themeImageSpecs';
import type {
  AssetSlotId,
  BubbleConfig,
  CropAlignMode,
  CropMetadata,
  CustomAsset,
} from '../core/types';

export interface ImageCropModalProps {
  slot: AssetSlotId;
  sourceDataUrl: string;
  fileName: string;
  initialCropMeta?: CropMetadata;
  bubbles: BubbleConfig;
  isNewUpload?: boolean;
  onApply: (asset: CustomAsset) => void;
  onClose: () => void;
}

type DetectStatus =
  | { state: 'idle' }
  | { state: 'loading'; label: string }
  | { state: 'found'; faces: NormalizedFaceBox[] }
  | { state: 'no-face'; saliencePoint: { u: number; v: number } }
  | { state: 'error'; message: string; saliencePoint: { u: number; v: number } };

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

export function ImageCropModal({
  slot,
  sourceDataUrl,
  fileName,
  initialCropMeta,
  bubbles,
  isNewUpload = false,
  onApply,
  onClose,
}: ImageCropModalProps) {
  const spec = THEME_IMAGE_SPECS[slot];

  const [imgElement, setImgElement] = useState<HTMLImageElement | null>(null);
  const [imgDims, setImgDims] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [transform, setTransform] = useState<CropTransform>(() => ({
    zoom: initialCropMeta?.zoom ?? 1,
    normOffsetX: initialCropMeta?.normOffsetX ?? 0,
    normOffsetY: initialCropMeta?.normOffsetY ?? 0,
    rotation: initialCropMeta?.rotation ?? 0,
    flipH: initialCropMeta?.flipH ?? false,
  }));
  const [alignMode, setAlignMode] = useState<CropAlignMode>(
    initialCropMeta?.alignMode ?? 'safe-zone',
  );
  const [detectStatus, setDetectStatus] = useState<DetectStatus>({ state: 'idle' });
  const [selectedFace, setSelectedFace] = useState<number | 'all'>(
    initialCropMeta?.selectedFaceIndex ?? 0,
  );
  const [tapToCenterMode, setTapToCenterMode] = useState(false);
  const [applying, setApplying] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const userTouchedRef = useRef(false);
  const dragStateRef = useRef<{
    active: boolean;
    pointerId: number;
    startX: number;
    startY: number;
    startNormX: number;
    startNormY: number;
  } | null>(null);
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStartRef = useRef<{ dist: number; zoom: number } | null>(null);

  // Compute responsive display size matching spec aspect ratio
  const displaySize = useMemo(() => {
    const aspect = spec.targetWidth / spec.targetHeight;
    const maxW = 360;
    const maxH = 420;
    let w = maxW;
    let h = w / aspect;
    if (h > maxH) {
      h = maxH;
      w = h * aspect;
    }
    if (h < 96) {
      h = 96;
      w = Math.min(440, h * aspect);
    }
    return { width: Math.round(w), height: Math.round(h) };
  }, [spec.targetWidth, spec.targetHeight]);

  // Focus entry & restore
  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    closeBtnRef.current?.focus();
    return () => {
      previousFocus?.focus?.();
    };
  }, []);

  // Load source image
  useEffect(() => {
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      setImgElement(img);
      setImgDims({ w: img.naturalWidth || img.width, h: img.naturalHeight || img.height });
    };
    img.src = sourceDataUrl;
    return () => {
      cancelled = true;
    };
  }, [sourceDataUrl]);

  const applyFaceSelection = useCallback(
    (
      faces: NormalizedFaceBox[],
      selection: number | 'all',
      mode: CropAlignMode,
      baseTransform: CropTransform,
    ) => {
      if (!imgDims.w || !imgDims.h || faces.length === 0) return;
      const targetBox =
        selection === 'all' ? mergeFaceBoxes(faces) : (faces[selection] ?? faces[0]);
      if (!targetBox) return;

      const computed = computeFaceAutoCrop({
        face: targetBox,
        srcW: imgDims.w,
        srcH: imgDims.h,
        rotation: baseTransform.rotation,
        targetW: spec.targetWidth,
        targetH: spec.targetHeight,
        safeX: spec.faceAnchor.safeX,
        safeEyeY: spec.faceAnchor.safeEyeY,
        targetFaceFill: spec.faceAnchor.targetFaceFill,
        alignMode: mode,
      });

      setTransform((prev) => ({
        ...prev,
        zoom: computed.zoom,
        normOffsetX: computed.normOffsetX,
        normOffsetY: computed.normOffsetY,
      }));
    },
    [imgDims.w, imgDims.h, spec],
  );

  const runFaceDetect = useCallback(
    async (opts?: { respectUserTouch?: boolean; overrideTransform?: CropTransform }) => {
      if (!imgElement) return;
      const t = opts?.overrideTransform ?? transform;
      setDetectStatus({ state: 'loading', label: '얼굴 찾는 중…' });

      const result = await detectFacesInImage(imgElement, t.rotation, t.flipH);

      if (result.engine === 'error') {
        setDetectStatus({
          state: 'error',
          message: result.errorMessage || '얼굴 인식 모델을 불러오지 못했어요.',
          saliencePoint: result.saliencePoint ?? { u: 0.5, v: 0.45 },
        });
        return;
      }

      if (result.faces.length === 0) {
        setDetectStatus({
          state: 'no-face',
          saliencePoint: result.saliencePoint ?? { u: 0.5, v: 0.45 },
        });
        return;
      }

      setDetectStatus({ state: 'found', faces: result.faces });
      const initialIdx: number | 'all' = 0;
      setSelectedFace(initialIdx);

      // Never overwrite user's manual pan/zoom if they started interacting while model loaded
      if (opts?.respectUserTouch && userTouchedRef.current) {
        return;
      }
      applyFaceSelection(result.faces, initialIdx, alignMode, t);
    },
    [imgElement, transform, alignMode, applyFaceSelection],
  );

  // Auto-run face detection on new image upload (without hijacking manual interaction)
  const autoRanRef = useRef(false);
  useEffect(() => {
    if (!imgElement || autoRanRef.current) return;
    autoRanRef.current = true;
    if (isNewUpload) {
      void runFaceDetect({ respectUserTouch: true });
    }
  }, [imgElement, isNewUpload, runFaceDetect]);

  const updateZoom = useCallback(
    (nextZoomRaw: number) => {
      userTouchedRef.current = true;
      const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Number(nextZoomRaw.toFixed(2))));
      setTransform((prev) => {
        if (!imgDims.w || !imgDims.h) return { ...prev, zoom: nextZoom };
        const oriented = getOrientedDimensions(imgDims.w, imgDims.h, prev.rotation);
        const clamped = clampNormalizedPan(
          prev.normOffsetX,
          prev.normOffsetY,
          oriented.width,
          oriented.height,
          spec.targetWidth,
          spec.targetHeight,
          nextZoom,
        );
        return { ...prev, zoom: nextZoom, ...clamped };
      });
    },
    [imgDims.w, imgDims.h, spec.targetWidth, spec.targetHeight],
  );

  const nudgePan = useCallback(
    (deltaNormX: number, deltaNormY: number) => {
      userTouchedRef.current = true;
      setTransform((prev) => {
        if (!imgDims.w || !imgDims.h) return prev;
        const oriented = getOrientedDimensions(imgDims.w, imgDims.h, prev.rotation);
        const clamped = clampNormalizedPan(
          prev.normOffsetX + deltaNormX,
          prev.normOffsetY + deltaNormY,
          oriented.width,
          oriented.height,
          spec.targetWidth,
          spec.targetHeight,
          prev.zoom,
        );
        return { ...prev, ...clamped };
      });
    },
    [imgDims.w, imgDims.h, spec.targetWidth, spec.targetHeight],
  );

  const handleRotate = useCallback(() => {
    userTouchedRef.current = true;
    const nextRot = ((transform.rotation + 90) % 360) as 0 | 90 | 180 | 270;
    const nextTransform: CropTransform = {
      ...transform,
      rotation: nextRot,
      normOffsetX: 0,
      normOffsetY: 0,
    };
    setTransform(nextTransform);
    setDetectStatus({ state: 'idle' });
  }, [transform]);

  const handleFlipH = useCallback(() => {
    userTouchedRef.current = true;
    setTransform((prev) => ({
      ...prev,
      flipH: !prev.flipH,
      normOffsetX: -prev.normOffsetX,
    }));
    setDetectStatus({ state: 'idle' });
  }, []);

  const handleReset = useCallback(() => {
    userTouchedRef.current = true;
    setTransform({
      zoom: 1,
      normOffsetX: 0,
      normOffsetY: 0,
      rotation: 0,
      flipH: false,
    });
    setTapToCenterMode(false);
  }, []);

  const handleSalienceCenter = useCallback(() => {
    if (!imgElement || !imgDims.w || !imgDims.h) return;
    userTouchedRef.current = true;
    const pt =
      detectStatus.state === 'no-face' || detectStatus.state === 'error'
        ? detectStatus.saliencePoint
        : estimateSubjectCenter(imgElement, transform.rotation, transform.flipH);
    const destX = alignMode === 'safe-zone' ? spec.faceAnchor.safeX : 0.5;
    const destY = alignMode === 'safe-zone' ? spec.faceAnchor.safeEyeY : 0.48;
    const pan = computePointCenterPan({
      pointU: pt.u,
      pointV: pt.v,
      destX,
      destY,
      srcW: imgDims.w,
      srcH: imgDims.h,
      rotation: transform.rotation,
      targetW: spec.targetWidth,
      targetH: spec.targetHeight,
      zoom: Math.max(1.1, transform.zoom),
    });
    setTransform((prev) => ({
      ...prev,
      zoom: Math.max(1.1, prev.zoom),
      ...pan,
    }));
  }, [imgElement, imgDims.w, imgDims.h, detectStatus, transform, alignMode, spec]);

  // Keyboard shortcuts inside dialog
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' && (e.target as HTMLInputElement).type === 'text') return;
      const step = e.shiftKey ? 0.05 : 0.015;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        nudgePan(-step, 0);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        nudgePan(step, 0);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        nudgePan(0, -step);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        nudgePan(0, step);
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        updateZoom(transform.zoom + 0.2);
      } else if (e.key === '-' || e.key === '_') {
        e.preventDefault();
        updateZoom(transform.zoom - 0.2);
      } else if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        handleRotate();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, nudgePan, updateZoom, transform.zoom, handleRotate]);

  // Draw live preview canvas + slot overlays + detected face boxes
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !imgElement || !imgDims.w || !imgDims.h) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const { width, height } = displaySize;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    // Checkerboard background for transparent PNGs
    const tile = 10;
    for (let y = 0; y < height; y += tile) {
      for (let x = 0; x < width; x += tile) {
        ctx.fillStyle = ((x / tile + y / tile) & 1) === 0 ? '#e2e8f0' : '#f8fafc';
        ctx.fillRect(x, y, tile, tile);
      }
    }

    // Draw transformed image
    const oriented = getOrientedDimensions(imgDims.w, imgDims.h, transform.rotation);
    const clamped = clampNormalizedPan(
      transform.normOffsetX,
      transform.normOffsetY,
      oriented.width,
      oriented.height,
      width,
      height,
      transform.zoom,
    );
    const scale = computeCoverScale(oriented.width, oriented.height, width, height) * transform.zoom;
    const ox = clamped.normOffsetX * width;
    const oy = clamped.normOffsetY * height;

    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.translate(width / 2 + ox, height / 2 + oy);
    ctx.scale(scale, scale);
    if (transform.flipH) ctx.scale(-1, 1);
    ctx.rotate((transform.rotation * Math.PI) / 180);
    ctx.drawImage(imgElement, -imgDims.w / 2, -imgDims.h / 2, imgDims.w, imgDims.h);
    ctx.restore();

    // Slot-specific mask / safe-zone overlays
    ctx.save();
    if (spec.maskOverlay === 'squircle') {
      // Darken corners outside KakaoTalk squircle mask
      ctx.fillStyle = 'rgba(15, 23, 42, 0.42)';
      ctx.beginPath();
      ctx.rect(0, 0, width, height);
      drawRoundedRectPath(ctx, 0, 0, width, height, width * 0.28);
      ctx.fill('evenodd');

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.lineWidth = 1.5;
      drawRoundedRectPath(ctx, 1, 1, width - 2, height - 2, width * 0.28);
      ctx.stroke();

      // Inner circle safe guide
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = 'rgba(254, 229, 0, 0.8)';
      ctx.beginPath();
      ctx.arc(width / 2, height / 2, width * 0.4, 0, Math.PI * 2);
      ctx.stroke();
    } else if (spec.maskOverlay === 'phone-passcode') {
      // iOS passcodeBgImage covers only the upper panel above the keypad;
      // top 34% is occupied by status bar, title text, and 4 passcode bullets
      ctx.fillStyle = 'rgba(15, 23, 42, 0.42)';
      const headerBottom = height * 0.34;
      ctx.fillRect(0, 0, width, headerBottom);

      ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
      ctx.font = '600 10px -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('제목 · 암호 도트 영역 (상단 34%)', width / 2, headerBottom / 2 + 4);

      // Lower-center unobstructed subject safe-zone frame (above keypad)
      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = 'rgba(254, 229, 0, 0.95)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(
        spec.safeZone.x * width,
        spec.safeZone.y * height,
        spec.safeZone.w * width,
        spec.safeZone.h * height,
      );
    } else if (spec.maskOverlay === 'phone-chat' || spec.maskOverlay === 'phone-main') {
      // Top header & bottom bar occlusion hints
      ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
      ctx.fillRect(0, 0, width, height * 0.12);
      ctx.fillRect(0, height * 0.88, width, height * 0.12);

      // Android 9:16 vertical crop guide inside iOS 9:19.5 frame
      const androidH = width * (16 / 9);
      if (androidH < height - 4) {
        const margin = (height - androidH) / 2;
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.9)';
        ctx.lineWidth = 1.25;
        ctx.strokeRect(2, margin, width - 4, androidH);
        ctx.fillStyle = 'rgba(56, 189, 248, 0.95)';
        ctx.font = '600 9px -apple-system, sans-serif';
        ctx.fillText('Android 9:16 영역', 8, margin + 12);
      }
    } else if (spec.maskOverlay === 'strip') {
      // 5 tab icon positions along strip
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.setLineDash([3, 3]);
      for (let i = 0; i < 5; i += 1) {
        const cx = ((i + 0.5) / 5) * width;
        ctx.beginPath();
        ctx.arc(cx, height / 2, Math.min(16, height * 0.28), 0, Math.PI * 2);
        ctx.stroke();
      }
    } else if (spec.maskOverlay === 'bubble') {
      // 9-patch stretch/content safe inset box
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.9)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(
        spec.safeZone.x * width,
        spec.safeZone.y * height,
        spec.safeZone.w * width,
        spec.safeZone.h * height,
      );
    }

    // Draw target safe-center crosshair subtly
    const destX = (alignMode === 'safe-zone' ? spec.faceAnchor.safeX : 0.5) * width;
    const destY = (alignMode === 'safe-zone' ? spec.faceAnchor.safeEyeY : 0.44) * height;
    ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(254, 229, 0, 0.75)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(destX - 9, destY);
    ctx.lineTo(destX + 9, destY);
    ctx.moveTo(destX, destY - 9);
    ctx.lineTo(destX, destY + 9);
    ctx.stroke();

    // Draw detected face boxes
    if (detectStatus.state === 'found') {
      detectStatus.faces.forEach((face, idx) => {
        const tl = mapOrientedPointToCropFrame({
          u: face.x,
          v: face.y,
          srcW: imgDims.w,
          srcH: imgDims.h,
          rotation: transform.rotation,
          targetW: width,
          targetH: height,
          zoom: transform.zoom,
          normOffsetX: clamped.normOffsetX,
          normOffsetY: clamped.normOffsetY,
        });
        const br = mapOrientedPointToCropFrame({
          u: face.x + face.w,
          v: face.y + face.h,
          srcW: imgDims.w,
          srcH: imgDims.h,
          rotation: transform.rotation,
          targetW: width,
          targetH: height,
          zoom: transform.zoom,
          normOffsetX: clamped.normOffsetX,
          normOffsetY: clamped.normOffsetY,
        });
        const bx = tl.x * width;
        const by = tl.y * height;
        const bw = (br.x - tl.x) * width;
        const bh = (br.y - tl.y) * height;
        const isSelected = selectedFace === 'all' || selectedFace === idx;

        ctx.save();
        ctx.strokeStyle = isSelected ? '#FACC15' : 'rgba(255, 255, 255, 0.85)';
        ctx.lineWidth = isSelected ? 2.2 : 1.5;
        if (!isSelected) ctx.setLineDash([4, 3]);
        ctx.strokeRect(bx, by, bw, bh);

        // Numbered non-color badge
        const badgeText = isSelected ? `✓ ${idx + 1}` : `${idx + 1}`;
        ctx.setLineDash([]);
        ctx.fillStyle = isSelected ? '#0F172A' : 'rgba(15, 23, 42, 0.72)';
        ctx.fillRect(bx, Math.max(0, by - 16), 28, 16);
        ctx.fillStyle = isSelected ? '#FACC15' : '#FFFFFF';
        ctx.font = '700 10px -apple-system, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(badgeText, bx + 4, Math.max(11, by - 4));
        ctx.restore();
      });
    }

    ctx.restore();
  }, [imgElement, imgDims, transform, displaySize, spec, alignMode, detectStatus, selectedFace]);

  // Pointer drag + pinch + tap-to-center handlers
  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas || !imgDims.w || !imgDims.h) return;

    if (tapToCenterMode) {
      const rect = canvas.getBoundingClientRect();
      const clickX = (e.clientX - rect.left) / rect.width;
      const clickY = (e.clientY - rect.top) / rect.height;
      const destX = alignMode === 'safe-zone' ? spec.faceAnchor.safeX : 0.5;
      const destY = alignMode === 'safe-zone' ? spec.faceAnchor.safeEyeY : 0.44;
      nudgePan(destX - clickX, destY - clickY);
      setTapToCenterMode(false);
      return;
    }

    canvas.setPointerCapture(e.pointerId);
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointersRef.current.size === 2) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      pinchStartRef.current = { dist, zoom: transform.zoom };
      dragStateRef.current = null;
      return;
    }

    userTouchedRef.current = true;
    dragStateRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startNormX: transform.normOffsetX,
      startNormY: transform.normOffsetY,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    if (activePointersRef.current.size === 2 && pinchStartRef.current) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      if (pinchStartRef.current.dist > 10) {
        updateZoom(pinchStartRef.current.zoom * (dist / pinchStartRef.current.dist));
      }
      return;
    }

    const drag = dragStateRef.current;
    if (!drag || !drag.active || drag.pointerId !== e.pointerId || !imgDims.w || !imgDims.h) {
      return;
    }
    const dxNorm = (e.clientX - drag.startX) / displaySize.width;
    const dyNorm = (e.clientY - drag.startY) / displaySize.height;
    const oriented = getOrientedDimensions(imgDims.w, imgDims.h, transform.rotation);
    const clamped = clampNormalizedPan(
      drag.startNormX + dxNorm,
      drag.startNormY + dyNorm,
      oriented.width,
      oriented.height,
      spec.targetWidth,
      spec.targetHeight,
      transform.zoom,
    );
    setTransform((prev) => ({ ...prev, ...clamped }));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2) {
      pinchStartRef.current = null;
    }
    if (dragStateRef.current?.pointerId === e.pointerId) {
      dragStateRef.current = null;
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 0.12 : -0.12;
    updateZoom(transform.zoom + factor);
  };

  const effectiveUpscale = useMemo(() => {
    if (!imgDims.w || !imgDims.h) return 1;
    return computeEffectiveUpscale(
      imgDims.w,
      imgDims.h,
      transform.rotation,
      spec.targetWidth,
      spec.targetHeight,
      transform.zoom,
    );
  }, [imgDims, transform.rotation, transform.zoom, spec.targetWidth, spec.targetHeight]);

  const handleSave = async () => {
    if (!imgElement) return;
    setApplying(true);
    try {
      // Cache original uncropped image in IndexedDB so future re-crops stay lossless
      const savedOriginal = await saveOriginalSourceToIdb({
        slot,
        fileName,
        dataUrl: sourceDataUrl,
        width: imgDims.w,
        height: imgDims.h,
      });

      const asset = renderCroppedCustomAsset({
        img: imgElement,
        fileName,
        spec,
        transform,
        alignMode,
        bubbles,
        faceCount: detectStatus.state === 'found' ? detectStatus.faces.length : 0,
        selectedFaceIndex: detectStatus.state === 'found' ? selectedFace : undefined,
        hasOriginalInIdb: savedOriginal,
      });

      if (slot === 'chatBgImage') await prepareGlassBackdrop(asset);
      onApply(asset);
    } finally {
      setApplying(false);
    }
  };

  const hasAsymmetricSafeZone =
    spec.maskOverlay === 'phone-passcode' ||
    spec.maskOverlay === 'phone-chat' ||
    spec.maskOverlay === 'phone-main';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="crop-modal-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className="safe-bottom flex max-h-[94dvh] w-full max-w-4xl flex-col overflow-hidden rounded-t-3xl border border-border bg-white shadow-2xl sm:rounded-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="crop-modal-title" className="text-sm font-bold text-slate-950">
                {spec.label} 크롭 · 얼굴 중앙 정렬
              </h2>
              <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                {spec.shortSpec}
              </span>
              {spec.platforms === 'android' && (
                <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-900">
                  Android 전용
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-slate-500">{spec.guideNote}</p>
          </div>

          <button
            ref={closeBtnRef}
            type="button"
            aria-label="크롭 창 닫기"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto md:grid-cols-[1fr_320px]">
          {/* Left: Interactive Crop Stage */}
          <div className="stage-grid flex flex-col items-center justify-center border-b border-slate-200 p-5 md:border-r md:border-b-0">
            <div className="relative rounded-xl border-2 border-slate-900 bg-slate-900 p-1 shadow-lg">
              <canvas
                ref={canvasRef}
                width={displaySize.width}
                height={displaySize.height}
                style={{ width: displaySize.width, height: displaySize.height }}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                onWheel={handleWheel}
                aria-label={`${spec.label} 크롭 캔버스. 드래그로 이동, 휠로 확대, 방향키로 미세 조정`}
                className={`block touch-none rounded-lg ${
                  tapToCenterMode ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing'
                }`}
              />
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-center gap-3 text-[11px] text-slate-600">
              <span>
                원본:{' '}
                <strong className="font-mono text-slate-800">
                  {imgDims.w}×{imgDims.h}px
                </strong>
              </span>
              <span>·</span>
              <span>드래그 이동 · 휠/핀치 확대 · 방향키 미세 조정</span>
            </div>

            {effectiveUpscale > 1.25 && (
              <div className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-medium text-amber-950">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-700" />
                <span>
                  원본 해상도가 권장 크기보다 작아 <strong>{effectiveUpscale.toFixed(1)}×</strong>{' '}
                  확대됩니다.
                </span>
              </div>
            )}
          </div>

          {/* Right: Face Alignment & Transform Controls */}
          <div className="flex flex-col justify-between gap-4 p-4">
            <div className="space-y-4">
              {/* Face Detection Section */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900">얼굴 인식 · 자동 정렬</span>
                  {detectStatus.state === 'loading' && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600">
                      <Loader2 className="h-3 w-3 animate-spin" />
                      {detectStatus.label}
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  disabled={!imgElement || detectStatus.state === 'loading'}
                  onClick={() => void runFaceDetect({ respectUserTouch: false })}
                  className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  <ScanFace className="h-4 w-4 text-amber-300" />
                  <span>얼굴 찾기 · 중앙 정렬</span>
                </button>

                {/* Alignment target (Safe zone vs Geometric center) */}
                {hasAsymmetricSafeZone && (
                  <div className="mt-2.5">
                    <span className="mb-1 block text-[11px] font-medium text-slate-600">
                      정렬 기준 위치
                    </span>
                    <div className="grid grid-cols-2 gap-1 rounded-lg border border-slate-200 bg-white p-0.5">
                      {(
                        [
                          { id: 'safe-zone', label: '안전 영역 중앙' },
                          { id: 'geometric', label: '화면 정중앙' },
                        ] as const
                      ).map((m) => {
                        const active = alignMode === m.id;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            aria-pressed={active}
                            onClick={() => {
                              setAlignMode(m.id);
                              if (detectStatus.state === 'found') {
                                applyFaceSelection(detectStatus.faces, selectedFace, m.id, transform);
                              }
                            }}
                            className={`rounded-md py-1 text-[11px] font-semibold ${
                              active
                                ? 'bg-slate-900 text-white'
                                : 'text-slate-600 hover:bg-slate-100'
                            }`}
                          >
                            {m.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Status / Multi-face picker / Honest fallback */}
                <div aria-live="polite" className="mt-2.5 text-xs">
                  {detectStatus.state === 'found' && (
                    <div className="space-y-2">
                      <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-800">
                        <Check className="h-3.5 w-3.5" />
                        <span>
                          얼굴 {detectStatus.faces.length}명 감지됨 (눈 위치·머리 여백 자동 반영)
                        </span>
                      </div>

                      {detectStatus.faces.length > 1 && (
                        <div className="flex flex-wrap gap-1">
                          {detectStatus.faces.map((_, idx) => {
                            const active = selectedFace === idx;
                            return (
                              <button
                                key={idx}
                                type="button"
                                aria-pressed={active}
                                onClick={() => {
                                  setSelectedFace(idx);
                                  applyFaceSelection(detectStatus.faces, idx, alignMode, transform);
                                }}
                                className={`rounded-md border px-2 py-1 text-[11px] font-semibold ${
                                  active
                                    ? 'border-slate-900 bg-slate-900 text-amber-300'
                                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                                }`}
                              >
                                {active ? '✓ ' : ''}얼굴 {idx + 1}
                              </button>
                            );
                          })}
                          <button
                            type="button"
                            aria-pressed={selectedFace === 'all'}
                            onClick={() => {
                              setSelectedFace('all');
                              applyFaceSelection(detectStatus.faces, 'all', alignMode, transform);
                            }}
                            className={`rounded-md border px-2 py-1 text-[11px] font-semibold ${
                              selectedFace === 'all'
                                ? 'border-slate-900 bg-slate-900 text-amber-300'
                                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            {selectedFace === 'all' ? '✓ ' : ''}전체 포함
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {detectStatus.state === 'no-face' && (
                    <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-950">
                      <p>사람 얼굴을 찾지 못했어요. 캐릭터·반려동물·풍경 이미지일 수 있어요.</p>
                      <button
                        type="button"
                        onClick={handleSalienceCenter}
                        className="inline-flex items-center gap-1 rounded-md border border-amber-400 bg-white px-2.5 py-1 font-semibold text-amber-950 hover:bg-amber-100"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        <span>피사체 중심 추정</span>
                      </button>
                    </div>
                  )}

                  {detectStatus.state === 'error' && (
                    <div className="space-y-2 rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-[11px] text-rose-900">
                      <p>{detectStatus.message}</p>
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => void runFaceDetect({ respectUserTouch: false })}
                          className="rounded-md border border-rose-300 bg-white px-2 py-1 font-semibold text-rose-900 hover:bg-rose-100"
                        >
                          다시 시도
                        </button>
                        <button
                          type="button"
                          onClick={handleSalienceCenter}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 font-semibold text-slate-800 hover:bg-slate-100"
                        >
                          <Sparkles className="h-3 w-3" />
                          <span>피사체 중심 추정</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Manual Transform Controls */}
              <div className="space-y-3">
                <div>
                  <div className="mb-1 flex items-center justify-between text-xs font-semibold text-slate-700">
                    <span>확대 / 축소</span>
                    <span className="font-mono text-slate-900">{transform.zoom.toFixed(2)}×</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      aria-label="축소"
                      onClick={() => updateZoom(transform.zoom - 0.15)}
                      className="rounded-md border border-slate-300 bg-white p-1.5 text-slate-700 hover:bg-slate-100"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <input
                      type="range"
                      aria-label="확대 배율"
                      min={MIN_ZOOM}
                      max={MAX_ZOOM}
                      step={0.02}
                      value={transform.zoom}
                      onChange={(e) => updateZoom(Number(e.target.value))}
                      className="flex-1 accent-slate-900"
                    />
                    <button
                      type="button"
                      aria-label="확대"
                      onClick={() => updateZoom(transform.zoom + 0.15)}
                      className="rounded-md border border-slate-300 bg-white p-1.5 text-slate-700 hover:bg-slate-100"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={handleRotate}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <RotateCw className="h-3.5 w-3.5" />
                    <span>90° 회전</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleFlipH}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-lg border py-2 text-xs font-semibold ${
                      transform.flipH
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <FlipHorizontal2 className="h-3.5 w-3.5" />
                    <span>좌우 반전</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={tapToCenterMode}
                    onClick={() => setTapToCenterMode((v) => !v)}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-lg border py-2 text-xs font-semibold ${
                      tapToCenterMode
                        ? 'border-amber-500 bg-amber-100 text-amber-950'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Crosshair className="h-3.5 w-3.5" />
                    <span>{tapToCenterMode ? '이미지 클릭 대기' : '직접 중심 찍기'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleReset}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>초기화</span>
                  </button>
                </div>
              </div>

              {/* Output spec summary */}
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] leading-relaxed text-slate-600">
                <div className="font-semibold text-slate-800">자동 생성 규격</div>
                {spec.iosFileName && (
                  <div>
                    iOS: <code className="font-mono">{spec.iosFileName}</code> ({spec.targetWidth}×
                    {spec.targetHeight}
                    {spec.generate2x
                      ? ` + @2x ${Math.round((spec.targetWidth * 2) / 3)}×${Math.round(
                          (spec.targetHeight * 2) / 3,
                        )}`
                      : ''}
                    )
                  </div>
                )}
                {spec.androidFileName && (
                  <div>
                    Android: <code className="font-mono">{spec.androidFileName}</code> (
                    {spec.androidWidth ?? spec.targetWidth}×{spec.androidHeight ?? spec.targetHeight}
                    {spec.androidNinePatch ? ' + 1px 9-Patch' : ''})
                  </div>
                )}
              </div>
            </div>

            {/* Footer Actions */}
            <div className="flex items-center justify-end gap-2 border-t border-border pt-3">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] flex-1 rounded-xl border border-border bg-white px-3.5 py-2 text-xs font-semibold text-text-primary hover:bg-canvas sm:min-h-0 sm:flex-none sm:rounded-lg"
              >
                취소
              </button>
              <button
                type="button"
                disabled={!imgElement || applying}
                onClick={() => void handleSave()}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-xs font-bold text-accent-foreground hover:bg-black disabled:opacity-50 sm:min-h-0 sm:flex-none sm:rounded-lg"
              >
                {applying ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Check className="h-3.5 w-3.5" />
                )}
                <span>스펙에 맞춰 적용</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
