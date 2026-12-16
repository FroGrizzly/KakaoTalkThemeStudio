import { bumpedMeta, recordExportBaseline } from '../core/versionBump';
import { create } from 'zustand';
import {
  deleteAssetFromIdb,
  loadAllCroppedAssetsFromIdb,
  saveCroppedAssetToIdb,
} from '../core/assetStorage';
import { cloneThemeProject, THEME_PRESETS } from '../core/presets';
import { prepareGlassBackdrop } from '../core/glassBackdrop';
import type {
  AssetSlotId,
  AutoFixAction,
  BubbleConfig,
  CustomAsset,
  PlatformTarget,
  PreviewScreen,
  ThemeColors,
  ThemeMeta,
  ThemeProject,
} from '../core/types';

export type AppMode = 'studio' | 'gallery' | 'validator' | 'guide';
export type InspectorTab = 'meta' | 'colors' | 'assets' | 'code';

const STORAGE_KEY = 'kakaotalk-theme-studio:v1:project';
const GLASS_KEY = 'kts:preview:liquid-glass';
const MAX_HISTORY = 30;

function loadGlassPreference(): boolean {
  try {
    return localStorage.getItem(GLASS_KEY) !== 'off';
  } catch {
    return true;
  }
}

function loadInitialProject(): ThemeProject {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as ThemeProject;
      if (parsed?.meta && parsed?.colors && parsed?.bubbles) {
        return {
          ...cloneThemeProject(THEME_PRESETS[0].project),
          ...parsed,
          meta: { ...THEME_PRESETS[0].project.meta, ...parsed.meta },
          colors: { ...THEME_PRESETS[0].project.colors, ...parsed.colors },
          bubbles: {
            ...THEME_PRESETS[0].project.bubbles,
            ...parsed.bubbles,
            insets: {
              ...THEME_PRESETS[0].project.bubbles.insets,
              ...(parsed.bubbles.insets ?? {}),
            },
          },
          assets: parsed.assets ?? {},
        };
      }
    }
  } catch {
    // Ignore storage read failures
  }
  return cloneThemeProject(THEME_PRESETS[0].project);
}

function persistProject(project: ThemeProject): void {
  try {
    // Omit oversized base64 images from localStorage if close to quota
    const serializable: ThemeProject = {
      ...project,
      assets: Object.fromEntries(
        Object.entries(project.assets).filter(
          ([, a]) => a && a.dataUrl.length < 350_000,
        ),
      ),
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(serializable));
  } catch {
    // Quota exceeded — keep working in memory
  }
}

interface StudioState {
  mode: AppMode;
  inspectorTab: InspectorTab;
  previewScreen: PreviewScreen;
  previewPlatform: PlatformTarget;
  showPressedState: boolean;
  showNinePatchOverlay: boolean;
  showContrastOverlay: boolean;
  /** Marks areas a user theme cannot change (status bar, Android tab bar image, web tabs…). */
  showUnsupportedOverlay: boolean;
  /** Preview only. The theme and its contrast checks cover both display modes. */
  showLiquidGlass: boolean;
  /** Shows the KakaoTalk in-app message push banner overlay at the top of the preview. */
  showInAppPush: boolean;
  highlightedColorKey: keyof ThemeColors | null;
  highlightedMetaField: keyof ThemeMeta | null;
  /** Tracks the last Gallery card opened in Studio so back-navigation restores context & morphs smoothly. */
  lastGallerySlug: string | null;
  lastGalleryShot: 'chatroom' | 'passcode' | null;
  galleryScrollTop: number;
  statusMessage: { kind: 'info' | 'success' | 'error'; text: string } | null;
  pendingValidatorFile: { fileName: string; bytes: Uint8Array } | null;

  project: ThemeProject;
  past: ThemeProject[];
  future: ThemeProject[];

  setMode: (mode: AppMode) => void;
  setGalleryOrigin: (slug: string | null, shot?: 'chatroom' | 'passcode' | null) => void;
  setGalleryScrollTop: (scrollTop: number) => void;
  openValidatorWithBytes: (fileName: string, bytes: Uint8Array) => void;
  clearPendingValidatorFile: () => void;
  setInspectorTab: (tab: InspectorTab) => void;
  setPreviewScreen: (screen: PreviewScreen) => void;
  setPreviewPlatform: (platform: PlatformTarget) => void;
  togglePressedState: () => void;
  toggleNinePatchOverlay: () => void;
  toggleContrastOverlay: () => void;
  toggleUnsupportedOverlay: () => void;
  toggleLiquidGlass: () => void;
  toggleInAppPush: () => void;
  focusIssueTarget: (opts: {
    screen?: PreviewScreen;
    colorKey?: keyof ThemeColors;
    metaField?: keyof ThemeMeta;
  }) => void;
  setStatusMessage: (msg: StudioState['statusMessage']) => void;

  updateMeta: <K extends keyof ThemeMeta>(key: K, value: ThemeMeta[K]) => void;
  /** Raises version (last number) and Android versionCode by one, as one undo step. */
  bumpVersion: () => void;
  updateColor: <K extends keyof ThemeColors>(key: K, value: ThemeColors[K]) => void;
  updateBubbles: (patch: Partial<BubbleConfig>) => void;
  updateBubbleInset: (edge: keyof BubbleConfig['insets'], value: number) => void;
  setAsset: (slot: AssetSlotId, asset: CustomAsset | undefined) => void;
  hydrateAssetsFromIdb: () => Promise<void>;
  applyPreset: (presetId: string) => void;
  loadProject: (project: ThemeProject, label?: string) => void;
  applyAutoFix: (fix: AutoFixAction) => void;
  /** Applies every auto-fix as one undo step; `fixesFor` re-validates the work-in-progress project. */
  applyAllAutoFixes: (fixesFor: (project: ThemeProject) => AutoFixAction[]) => void;
  undo: () => void;
  redo: () => void;
}

function applyFixToProject(next: ThemeProject, fix: AutoFixAction) {
  if (fix.type === 'fix-theme-id') {
    next.meta.themeId = fix.suggestedId;
  } else if (fix.type === 'fix-version') {
    next.meta.version = fix.suggestedVersion;
  } else if (fix.type === 'fix-color') {
    next.colors[fix.key] = fix.suggestedColor;
  } else if (fix.type === 'fix-insets') {
    next.bubbles.insets = { top: 8, left: 12, bottom: 8, right: 12 };
  } else if (fix.type === 'fix-style-mode') {
    next.meta.styleMode = fix.suggestedMode;
  }
}

export const useStudioStore = create<StudioState>((set, get) => {
  const pushHistory = (next: ThemeProject) => {
    const current = get().project;
    const past = [...get().past.slice(-(MAX_HISTORY - 1)), cloneThemeProject(current)];
    persistProject(next);
    set({ project: next, past, future: [] });
  };

  return {
    mode: 'gallery',
    inspectorTab: 'colors',
    previewScreen: 'chatroom',
    previewPlatform: 'ios',
    showPressedState: false,
    showNinePatchOverlay: false,
    showContrastOverlay: false,
    showUnsupportedOverlay: false,
    showLiquidGlass: loadGlassPreference(),
    showInAppPush: false,
    highlightedColorKey: null,
    highlightedMetaField: null,
    lastGallerySlug: null,
    lastGalleryShot: null,
    galleryScrollTop: 0,
    statusMessage: null,
    pendingValidatorFile: null,

    project: loadInitialProject(),
    past: [],
    future: [],

    setMode: (mode) => set({ mode }),
    setGalleryOrigin: (slug, shot = null) => set({ lastGallerySlug: slug, lastGalleryShot: shot }),
    setGalleryScrollTop: (galleryScrollTop) => set({ galleryScrollTop }),
    openValidatorWithBytes: (fileName, bytes) =>
      set({
        mode: 'validator',
        pendingValidatorFile: { fileName, bytes },
      }),
    clearPendingValidatorFile: () => set({ pendingValidatorFile: null }),
    setInspectorTab: (inspectorTab) => set({ inspectorTab }),
    setPreviewScreen: (previewScreen) => set({ previewScreen }),
    setPreviewPlatform: (previewPlatform) => set({ previewPlatform }),
    togglePressedState: () => set((s) => ({ showPressedState: !s.showPressedState })),
    toggleNinePatchOverlay: () => set((s) => ({ showNinePatchOverlay: !s.showNinePatchOverlay })),
    toggleContrastOverlay: () => set((s) => ({ showContrastOverlay: !s.showContrastOverlay })),
    toggleUnsupportedOverlay: () => set((s) => ({ showUnsupportedOverlay: !s.showUnsupportedOverlay })),
    toggleLiquidGlass: () => {
      const showLiquidGlass = !get().showLiquidGlass;
      try {
        localStorage.setItem(GLASS_KEY, showLiquidGlass ? 'on' : 'off');
      } catch {
        // Preview still works when storage is unavailable.
      }
      set({ showLiquidGlass });
    },
    toggleInAppPush: () => set((s) => ({ showInAppPush: !s.showInAppPush })),

    focusIssueTarget: ({ screen, colorKey, metaField }) => {
      set((s) => ({
        mode: 'studio',
        previewScreen: screen ?? s.previewScreen,
        inspectorTab: metaField ? 'meta' : colorKey ? 'colors' : s.inspectorTab,
        highlightedColorKey: colorKey ?? null,
        highlightedMetaField: metaField ?? null,
      }));
    },

    setStatusMessage: (statusMessage) => set({ statusMessage }),

    updateMeta: (key, value) => {
      const next = cloneThemeProject(get().project);
      next.meta[key] = value;
      pushHistory(next);
    },

    bumpVersion: () => {
      const next = cloneThemeProject(get().project);
      Object.assign(next.meta, bumpedMeta(next.meta));
      pushHistory(next);
    },

    updateColor: (key, value) => {
      const next = cloneThemeProject(get().project);
      next.colors[key] = value;
      pushHistory(next);
    },

    updateBubbles: (patch) => {
      const next = cloneThemeProject(get().project);
      next.bubbles = {
        ...next.bubbles,
        ...patch,
        insets: patch.insets ? { ...next.bubbles.insets, ...patch.insets } : next.bubbles.insets,
      };
      pushHistory(next);
    },

    updateBubbleInset: (edge, value) => {
      const next = cloneThemeProject(get().project);
      next.bubbles.insets[edge] = Math.max(0, Math.min(30, value));
      pushHistory(next);
    },

    setAsset: (slot, asset) => {
      const next = cloneThemeProject(get().project);
      if (asset) {
        next.assets[slot] = asset;
        void saveCroppedAssetToIdb(asset);
      } else {
        delete next.assets[slot];
        void deleteAssetFromIdb(slot);
      }
      pushHistory(next);
    },

    hydrateAssetsFromIdb: async () => {
      const stored = await loadAllCroppedAssetsFromIdb();
      const entries = Object.entries(stored) as Array<[AssetSlotId, CustomAsset]>;
      const chatImage = get().project.assets.chatBgImage ?? stored.chatBgImage;
      if (entries.length === 0 && !chatImage) return;
      await prepareGlassBackdrop(chatImage);
      set((s) => {
        const merged = { ...s.project.assets };
        for (const [slot, asset] of entries) {
          if (!merged[slot]) {
            merged[slot] = asset;
          }
        }
        return {
          project: {
            ...s.project,
            assets: merged,
          },
        };
      });
    },

    applyPreset: (presetId) => {
      const found = THEME_PRESETS.find((p) => p.id === presetId);
      if (!found) return;
      const next = cloneThemeProject(found.project);
      pushHistory(next);
      set({
        statusMessage: { kind: 'info', text: `'${found.label}' 프리셋을 적용했어요.` },
      });
    },

    loadProject: (project, label) => {
      const next = cloneThemeProject(project);
      pushHistory(next);
      // Freshly opened = nothing to bump yet; edits from here on make the next export bump.
      recordExportBaseline(next);
      set({
        mode: 'studio',
        statusMessage: {
          kind: 'success',
          text: label ? `스튜디오에서 ‘${label}’ 테마를 열었어요.` : '테마를 스튜디오로 불러왔어요.',
        },
      });
    },

    applyAutoFix: (fix) => {
      const next = cloneThemeProject(get().project);
      applyFixToProject(next, fix);
      pushHistory(next);
      set({
        statusMessage: { kind: 'success', text: '자동 수정을 적용했어요.' },
      });
    },

    applyAllAutoFixes: (fixesFor) => {
      // One fix can change what another needs (e.g. a new background shifts a contrast
      // suggestion), so re-validate between passes until nothing fixable is left.
      const next = cloneThemeProject(get().project);
      let applied = 0;
      for (let pass = 0; pass < 5; pass += 1) {
        const fixes = fixesFor(next);
        if (fixes.length === 0) break;
        for (const fix of fixes) applyFixToProject(next, fix);
        applied += fixes.length;
      }
      if (applied === 0) return;
      pushHistory(next);
      const left = fixesFor(next).length;
      set({
        statusMessage: {
          kind: 'success',
          text:
            left === 0
              ? '자동 수정할 수 있는 항목을 모두 고쳤어요. 되돌리기로 한 번에 취소할 수 있어요.'
              : `자동 수정을 적용했어요. ${left}개는 직접 확인해 주세요.`,
        },
      });
    },

    undo: () => {
      const { past, project, future } = get();
      if (past.length === 0) return;
      const prev = past[past.length - 1];
      persistProject(prev);
      set({
        project: prev,
        past: past.slice(0, -1),
        future: [cloneThemeProject(project), ...future.slice(0, MAX_HISTORY - 1)],
      });
    },

    redo: () => {
      const { past, project, future } = get();
      if (future.length === 0) return;
      const next = future[0];
      persistProject(next);
      set({
        project: next,
        past: [...past, cloneThemeProject(project)],
        future: future.slice(1),
      });
    },
  };
});
