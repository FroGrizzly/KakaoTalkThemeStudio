/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** "true" for company-internal builds: keeps the CS diagnosis panel (always on in the local dev server). */
  readonly VITE_ENABLE_CS_MODE?: string;
}
