import { useLayoutEffect, useRef, type RefObject } from 'react';

export const FLIP_DURATION_MS = 360;
export const FLIP_EASING = 'cubic-bezier(0.22, 1, 0.36, 1)';
export const FLIP_MAX_STAGGER_MS = 160;
export const FLIP_STAGGER_STEP_MS = 16;
/** Sub-pixel deltas are invisible; skipping them avoids needless compositor work. */
export const FLIP_MIN_DELTA_PX = 0.5;
/** Container width drift (px) beyond which captured rects are treated as stale. */
export const FLIP_STALE_WIDTH_PX = 1;
export const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

export interface FlipRect {
  left: number;
  top: number;
}

export interface FlipMove {
  key: string;
  dx: number;
  dy: number;
  delay: number;
}

export interface FlipPlanOptions {
  reducedMotion: boolean;
  staggerStepMs?: number;
  maxStaggerMs?: number;
  minDeltaPx?: number;
}

/**
 * Stagger for the n-th moving card. The step shrinks for long lists so the
 * last card never starts later than `maxStaggerMs` (total stagger is capped).
 */
export function computeStaggerDelay(
  rank: number,
  movingCount: number,
  stepMs = FLIP_STAGGER_STEP_MS,
  maxStaggerMs = FLIP_MAX_STAGGER_MS,
): number {
  if (rank <= 0 || movingCount <= 1 || maxStaggerMs <= 0) return 0;
  const step = Math.min(Math.max(0, stepMs), maxStaggerMs / (movingCount - 1));
  return Math.min(maxStaggerMs, Math.round(rank * step));
}

/**
 * Pure FLIP planner: given the previous visual rects and the new layout rects
 * (keyed by card id) plus the new order, returns the inverse translations to
 * play back. Cards that are new, unchanged, or moved sub-pixel are skipped.
 */
export function computeFlipMoves(
  before: ReadonlyMap<string, FlipRect>,
  after: ReadonlyMap<string, FlipRect>,
  order: readonly string[],
  options: FlipPlanOptions,
): FlipMove[] {
  if (options.reducedMotion || before.size === 0 || after.size === 0) return [];
  const minDelta = options.minDeltaPx ?? FLIP_MIN_DELTA_PX;

  const moving: Array<Omit<FlipMove, 'delay'>> = [];
  for (const key of order) {
    const prev = before.get(key);
    const next = after.get(key);
    if (!prev || !next) continue;
    const dx = prev.left - next.left;
    const dy = prev.top - next.top;
    if (Math.abs(dx) < minDelta && Math.abs(dy) < minDelta) continue;
    moving.push({ key, dx, dy });
  }

  return moving.map((move, rank) => ({
    ...move,
    delay: computeStaggerDelay(rank, moving.length, options.staggerStepMs, options.maxStaggerMs),
  }));
}

export function prefersReducedMotion(
  matchMediaImpl: ((query: string) => { matches: boolean }) | undefined =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia.bind(window)
      : undefined,
): boolean {
  if (!matchMediaImpl) return false;
  try {
    return matchMediaImpl(REDUCED_MOTION_QUERY).matches;
  } catch {
    return false;
  }
}

/** True when the captured rects were measured at a different container width. */
export function isStaleCapture(capturedWidth: number, currentWidth: number): boolean {
  return Math.abs(capturedWidth - currentWidth) > FLIP_STALE_WIDTH_PX;
}

interface Capture {
  signature: string;
  width: number;
  rects: Map<string, FlipRect>;
}

function collectCards(container: HTMLElement, selector: string, keyAttr: string): Map<string, HTMLElement> {
  const cards = new Map<string, HTMLElement>();
  container.querySelectorAll<HTMLElement>(selector).forEach((el) => {
    const key = el.getAttribute(keyAttr);
    if (key) cards.set(key, el);
  });
  return cards;
}

function measure(cards: Map<string, HTMLElement>): Map<string, FlipRect> {
  const rects = new Map<string, FlipRect>();
  for (const [key, el] of cards) {
    const r = el.getBoundingClientRect();
    rects.set(key, { left: r.left, top: r.top });
  }
  return rects;
}

/**
 * Interruptible FLIP reordering for grid cards (WAAPI, no View Transitions).
 *
 * Visual rects are captured during render — before React commits the new
 * order — so a card that is mid-flight is measured where it currently is.
 * The layout effect then cancels running animations, measures the settled
 * layout, and plays `translate3d(dx, dy, 0) → 0` from that exact spot. Pointer
 * hit-testing is never disabled, so rapid sorting stays fully interactive.
 */
export function useFlipGrid(
  containerRef: RefObject<HTMLElement | null>,
  keys: readonly string[],
  options: { selector?: string; keyAttribute?: string } = {},
): void {
  const selector = options.selector ?? '.theme-card[data-theme-slug]';
  const keyAttr = options.keyAttribute ?? 'data-theme-slug';
  const signature = keys.join('\u0000');

  const committedRef = useRef<string | null>(null);
  const captureRef = useRef<Capture | null>(null);
  const animationsRef = useRef(new WeakMap<HTMLElement, Animation>());
  const keysRef = useRef(keys);
  keysRef.current = keys;

  // Render-phase capture (read-only DOM access, no mutation): only when the
  // ordered key list actually changed since the last commit.
  const container = containerRef.current;
  if (
    container &&
    committedRef.current !== null &&
    committedRef.current !== signature &&
    captureRef.current?.signature !== signature
  ) {
    captureRef.current = {
      signature,
      width: container.getBoundingClientRect().width,
      rects: measure(collectCards(container, selector, keyAttr)),
    };
  }

  useLayoutEffect(() => {
    const el = containerRef.current;
    const capture = captureRef.current;
    captureRef.current = null;
    const isFirstCommit = committedRef.current === null;
    committedRef.current = el ? signature : null;
    if (!el || isFirstCommit || !capture || capture.signature !== signature) return;

    const cards = collectCards(el, selector, keyAttr);
    // Cancel in-flight motion first so the "after" rects are the settled layout.
    for (const card of cards.values()) {
      animationsRef.current.get(card)?.cancel();
      animationsRef.current.delete(card);
    }

    const reducedMotion = prefersReducedMotion();
    if (reducedMotion || isStaleCapture(capture.width, el.getBoundingClientRect().width)) return;

    const moves = computeFlipMoves(capture.rects, measure(cards), keysRef.current, { reducedMotion });
    for (const move of moves) {
      const card = cards.get(move.key);
      if (!card || typeof card.animate !== 'function') continue;
      const animation = card.animate(
        [
          { transform: `translate3d(${move.dx}px, ${move.dy}px, 0)` },
          { transform: 'translate3d(0, 0, 0)' },
        ],
        { duration: FLIP_DURATION_MS, easing: FLIP_EASING, delay: move.delay, fill: 'backwards' },
      );
      animationsRef.current.set(card, animation);
      animation.onfinish = () => {
        if (animationsRef.current.get(card) === animation) animationsRef.current.delete(card);
      };
    }
  }, [signature, selector, keyAttr, containerRef]);
}
