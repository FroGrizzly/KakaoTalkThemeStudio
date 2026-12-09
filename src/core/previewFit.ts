export interface PreviewFitParams {
  availW: number;
  availH: number;
  contentW: number;
  contentH: number;
  padding?: number;
  minScale?: number;
  maxScale?: number;
}

/**
 * Computes a uniform CSS transform scale so a preview phone frame fits 100% inside
 * the available viewport (e.g., iPhone Safari 100dvh) with zero horizontal or vertical clipping.
 */
export function computePreviewFitScale({
  availW,
  availH,
  contentW,
  contentH,
  padding = 12,
  minScale = 0.4,
  maxScale = 1.35,
}: PreviewFitParams): number {
  if (availW <= 0 || availH <= 0 || contentW <= 0 || contentH <= 0) {
    return 1;
  }
  const usableW = Math.max(1, availW - padding * 2);
  const usableH = Math.max(1, availH - padding * 2);
  const raw = Math.min(usableW / contentW, usableH / contentH);
  return Math.max(minScale, Math.min(maxScale, Number(raw.toFixed(4))));
}
