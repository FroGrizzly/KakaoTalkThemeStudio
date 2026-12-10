/**
 * Public-build stand-in for CsDiagnosisPanel. CS diagnosis is company-only, so public
 * builds resolve CsDiagnosisPanel to this file and none of the CS code or text ships.
 * See excludeCompanyOnlyPlugin in vite.config.ts.
 */
import type { ValidationReport } from '../core/types';

export function CsFileRequestButton(): null {
  return null;
}

export function CsDiagnosisPanel(_props: { report: ValidationReport }): null {
  return null;
}
