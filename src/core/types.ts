export type PlatformTarget = 'ios' | 'android' | 'both';
export type PreviewScreen =
  | 'friends'
  | 'chats'
  | 'now'
  | 'shortform'
  | 'more'
  | 'chatroom'
  | 'passcode'
  | 'banners'
  | 'themes'
  | 'splash';
export type ThemeStyleMode = 'light' | 'dark';
export type BubbleTailStyle = 'rounded' | 'sharp' | 'none';

export type AssetSlotId =
  | 'themeIcon'
  | 'defaultProfile'
  | 'mainBgImage'
  | 'chatBgImage'
  | 'passcodeBgImage'
  | 'splashImage'
  | 'tabBarBgImage'
  | 'sendBubble1'
  | 'sendBubble2'
  | 'receiveBubble1'
  | 'receiveBubble2'
  | 'tabFriends'
  | 'tabChats'
  | 'tabOpenChats'
  | 'tabShopping'
  | 'tabMore'
  | 'passcodeBullet1'
  | 'passcodeBullet2'
  | 'passcodeBullet3'
  | 'passcodeBullet4'
  | 'passcodeKeypadPressed';

export type CropAlignMode = 'safe-zone' | 'geometric';

export interface CropMetadata {
  /** Zoom multiplier >= 1.0 over cover-fit */
  zoom: number;
  /** Pan offset normalized to target width/height so preview & export stay identical */
  normOffsetX: number;
  normOffsetY: number;
  rotation: 0 | 90 | 180 | 270;
  flipH: boolean;
  alignMode: CropAlignMode;
  faceCount?: number;
  selectedFaceIndex?: number | 'all';
}

export interface CustomAsset {
  slot: AssetSlotId;
  fileName: string;
  /** Master high-res PNG data URL (@3x / xxhdpi / exact target) */
  dataUrl: string;
  width: number;
  height: number;
  byteSize: number;
  /** Pre-downscaled @2x / xhdpi PNG data URL for exact 2:3 Retina & Android density pairing */
  dataUrl2x?: string;
  width2x?: number;
  height2x?: number;
  /** Optional Android-specific exact-aspect variant when iOS & Android ratios differ */
  dataUrlAndroid?: string;
  widthAndroid?: number;
  heightAndroid?: number;
  dataUrlAndroidXhdpi?: string;
  widthAndroidXhdpi?: number;
  heightAndroidXhdpi?: number;
  /** Optional selected/focused state variant (e.g. active tab bar icon) */
  dataUrlSelected?: string;
  dataUrlSelected2x?: string;
  /**
   * Bubble images only: iOS stretch point in 1x pt (`-ios-background-image: 'x.png' <x>px <y>px`).
   * The 1pt column at x and row at y are stretched; everything else (e.g. a character drawn
   * on the bubble) keeps its size. Kept from imported themes so they round-trip unchanged.
   */
  bubbleCap?: { x: number; y: number };
  /** Bubble images only: text edge insets in 1x pt (`-ios-title-edgeinsets`), top/left/bottom/right. */
  bubbleTextInsets?: { top: number; left: number; bottom: number; right: number };
  /** Saved crop parameters for re-editing */
  cropMeta?: CropMetadata;
  /** Indicates original source blob is cached in IndexedDB for lossless re-crop */
  hasOriginalInIdb?: boolean;
}

export interface ThemeMeta {
  name: string;
  themeId: string;
  version: string;
  versionCode: number;
  author: string;
  url: string;
  styleMode: ThemeStyleMode;
}

export interface ThemeColors {
  // Header
  headerBg: string;
  headerText: string;
  headerIcon: string;
  // Main list
  mainBg: string;
  sectionTitle: string;
  primaryText: string;
  secondaryText: string;
  divider: string;
  pressedCellBg: string;
  // Tab bar
  tabBarBg: string;
  tabIconNormal: string;
  tabIconSelected: string;
  tabBadgeBg: string;
  tabBadgeText: string;
  // Chatroom
  chatBg: string;
  dateText: string;
  unreadCountText: string;
  sendBubbleBg: string;
  sendBubblePressedBg: string;
  sendBubbleText: string;
  receiveBubbleBg: string;
  receiveBubblePressedBg: string;
  receiveBubbleText: string;
  inputBarBg: string;
  inputFieldBg: string;
  inputText: string;
  inputAccent: string;
  // Passcode
  passcodeBg: string;
  passcodeTitleText: string;
  passcodeBulletEmpty: string;
  passcodeBulletFilled: string;
  passcodeKeypadBg: string;
  passcodeKeypadText: string;
}

export interface BubbleConfig {
  cornerRadius: number;
  tailStyle: BubbleTailStyle;
  /** 1x point edge insets (iOS CSS) & proportional 9-patch content padding (Android) */
  insets: {
    top: number;
    left: number;
    bottom: number;
    right: number;
  };
}

export interface ThemeProject {
  meta: ThemeMeta;
  colors: ThemeColors;
  bubbles: BubbleConfig;
  assets: Partial<Record<AssetSlotId, CustomAsset>>;
}

export type IssueSeverity = 'error' | 'warning' | 'info';
export type IssueCategory = 'structure' | 'metadata' | 'syntax' | 'assets' | 'contrast';

export type AutoFixAction =
  | { type: 'fix-theme-id'; suggestedId: string }
  | { type: 'fix-version'; suggestedVersion: string }
  | { type: 'fix-color'; key: keyof ThemeColors; suggestedColor: string }
  | { type: 'fix-insets' }
  | { type: 'fix-style-mode'; suggestedMode: ThemeStyleMode };

export interface ValidationIssue {
  id: string;
  severity: IssueSeverity;
  category: IssueCategory;
  title: string;
  detail: string;
  location?: string;
  platform?: PlatformTarget;
  focusScreen?: PreviewScreen;
  focusColorKey?: keyof ThemeColors;
  focusMetaField?: keyof ThemeMeta;
  autoFix?: AutoFixAction;
}

export type DetectedArchiveKind =
  | 'studio-project'
  | 'ios-ktheme'
  | 'android-project'
  | 'android-apk'
  | 'unknown';

export interface InspectedAssetEntry {
  path: string;
  width?: number;
  height?: number;
  byteSize: number;
  isPng: boolean;
  isNinePatch: boolean;
  hasCompiledNinePatchChunk?: boolean;
  ninePatchBorderValid?: boolean;
  scaleTag?: '@1x' | '@2x' | '@3x' | 'xhdpi' | 'xxhdpi' | 'other';
  previewDataUrl?: string;
}

export interface ValidationReport {
  /** Minimum iOS typed-text ratio per surface, before rounding. */
  iosInputContrast?: Partial<Record<'off' | 'blend' | 'glass' | 'keyboard' | 'bottom', number>>;
  kind: DetectedArchiveKind;
  sourceName: string;
  checkedAt: string;
  summary: {
    errors: number;
    warnings: number;
    infos: number;
    passedChecks: number;
  };
  detectedMeta?: {
    name?: string;
    themeId?: string;
    version?: string;
    author?: string;
    styleMode?: string;
    exported?: boolean;
    hasThemeIntentFilter?: boolean;
    signedBlockDetected?: boolean;
  };
  fileCount?: number;
  totalBytes?: number;
  assets?: InspectedAssetEntry[];
  issues: ValidationIssue[];
  canImportToStudio?: boolean;
}
