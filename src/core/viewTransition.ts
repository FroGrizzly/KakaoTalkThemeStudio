import { flushSync } from 'react-dom';

export type TransitionDirection = 'to-studio' | 'to-gallery' | 'mode';

type ViewTransitionLike = {
  finished: Promise<void>;
};

type DocumentWithViewTransition = Document & {
  startViewTransition?: (callback: () => void) => ViewTransitionLike;
};

/**
 * Runs a DOM state update inside the native View Transitions API when supported and motion is allowed.
 * Sets `data-transition` on `<html>` strictly for the transition lifetime so `view-transition-name`
 * rules never leak permanent stacking contexts during normal interaction.
 */
export function runViewTransition(
  update: () => void,
  direction: TransitionDirection = 'mode',
  beforeStart?: () => void,
  afterFinish?: () => void,
): void {
  const reduced =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const doc = typeof document !== 'undefined' ? (document as DocumentWithViewTransition) : undefined;
  if (!doc || reduced || typeof doc.startViewTransition !== 'function') {
    update();
    afterFinish?.();
    return;
  }

  const root = doc.documentElement;
  root.dataset.transition = direction;
  beforeStart?.();

  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    delete root.dataset.transition;
    afterFinish?.();
  };

  try {
    const transition = doc.startViewTransition(() => {
      flushSync(update);
    });
    void transition.finished.then(cleanup, cleanup);
  } catch {
    update();
    cleanup();
  }
}
