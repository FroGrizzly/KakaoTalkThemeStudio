/**
 * Slot for the company-only CS diagnosis panel. The real panel lives in src/internal/
 * (git-ignored, local only); vite.config.ts swaps it in for the local dev server when the
 * folder exists. Everywhere else — GitHub, CI, public builds — these render nothing.
 */
import type { ValidationReport } from '../core/types';

export function CsFileRequestButton(): null {
  return null;
}

export function CsDiagnosisPanel(_props: { report: ValidationReport }): null {
  return null;
}
