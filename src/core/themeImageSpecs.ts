import type { AssetSlotId, PlatformTarget, PreviewScreen } from './types';

export type MaskOverlayType =
  | 'squircle'
  | 'phone-chat'
  | 'phone-passcode'
  | 'phone-main'
  | 'phone-splash'
  | 'strip'
  | 'bubble'
  | 'icon';

export type AssetGroupId = 'identity' | 'backgrounds' | 'tabbar' | 'passcode' | 'bubbles';

export interface NormalizedRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ThemeImageSpec {
  slot: AssetSlotId;
  group: AssetGroupId;
  label: string;
  shortSpec: string;
  guideNote: string;
  platforms: PlatformTarget;
  previewScreen: PreviewScreen;
  /** Primary export master dimensions (iOS @3x or exact) */
  targetWidth: number;
  targetHeight: number;
  /** Whether a @2x (2/3 scale) companion is generated for iOS */
  generate2x: boolean;
  /** Optional Android xxhdpi target when aspect ratio or size differs from iOS */
  androidWidth?: number;
  androidHeight?: number;
  iosFileName?: string;
  androidFileName?: string;
  maskOverlay: MaskOverlayType;
  /** Visible safe zone where important subjects (faces) should sit (normalized 0..1) */
  safeZone: NormalizedRect;
  /** Preferred eye-line anchor in safe-zone mode (normalized 0..1) */
  faceAnchor: {
    safeX: number;
    safeEyeY: number;
    /** Target face bounding-box height fraction relative to targetHeight */
    targetFaceFill: number;
  };
  /** Whether a bubble should be wrapped with Android 1px 9-patch border */
  androidNinePatch?: boolean;
}

export const ASSET_GROUP_LABELS: Record<AssetGroupId, string> = {
  identity: '대표 아이콘 · 기본 프로필',
  backgrounds: '화면 배경 (안전 영역 지원)',
  tabbar: '하단 탭바 · 아이콘',
  passcode: '잠금화면 암호 도트 · 키패드',
  bubbles: '대화방 말풍선',
};

export const THEME_IMAGE_SPECS: Record<AssetSlotId, ThemeImageSpec> = {
  themeIcon: {
    slot: 'themeIcon',
    group: 'identity',
    label: '테마 대표 아이콘',
    shortSpec: '162×162 (iOS) · 192×192 (Android)',
    guideNote: '정사각 원본을 채우면 앱에서 둥근 사각형으로 자동 마스킹됩니다.',
    platforms: 'both',
    previewScreen: 'themes',
    targetWidth: 162,
    targetHeight: 162,
    generate2x: false,
    androidWidth: 192,
    androidHeight: 192,
    iosFileName: 'commonIcoTheme.png',
    androidFileName: 'ic_launcher.png',
    maskOverlay: 'squircle',
    safeZone: { x: 0.1, y: 0.1, w: 0.8, h: 0.8 },
    faceAnchor: { safeX: 0.5, safeEyeY: 0.43, targetFaceFill: 0.46 },
  },
  defaultProfile: {
    slot: 'defaultProfile',
    group: 'identity',
    label: '기본 프로필 이미지',
    shortSpec: '360×360 (@3x) · 240×240 (@2x/Android)',
    guideNote: '프로필 사진이 없는 친구에 표시됩니다. 얼굴 중앙 정렬 시 머리 여백을 자동 확보합니다.',
    platforms: 'both',
    previewScreen: 'friends',
    targetWidth: 360,
    targetHeight: 360,
    generate2x: true,
    androidWidth: 240,
    androidHeight: 240,
    iosFileName: 'profileImg01.png',
    androidFileName: 'theme_profile_01_image.png',
    maskOverlay: 'squircle',
    safeZone: { x: 0.1, y: 0.1, w: 0.8, h: 0.8 },
    faceAnchor: { safeX: 0.5, safeEyeY: 0.42, targetFaceFill: 0.48 },
  },
  chatBgImage: {
    slot: 'chatBgImage',
    group: 'backgrounds',
    label: '대화방 배경',
    shortSpec: '1125×2436 (iOS) · 1080×1920 (Android)',
    guideNote: '상단 헤더와 하단 입력바에 가리지 않는 중앙 영역에 피사체를 배치하세요.',
    platforms: 'both',
    previewScreen: 'chatroom',
    targetWidth: 1125,
    targetHeight: 2436,
    generate2x: true,
    androidWidth: 1080,
    androidHeight: 1920,
    iosFileName: 'chatroomBgImage.png',
    androidFileName: 'theme_chatroom_background_image.png',
    maskOverlay: 'phone-chat',
    safeZone: { x: 0.08, y: 0.14, w: 0.84, h: 0.72 },
    faceAnchor: { safeX: 0.5, safeEyeY: 0.43, targetFaceFill: 0.24 },
  },
  passcodeBgImage: {
    slot: 'passcodeBgImage',
    group: 'backgrounds',
    label: '암호 잠금화면 배경',
    shortSpec: '1170×1440 (iOS 상단 영역) · 1080×1920 (Android)',
    guideNote:
      'iOS는 키패드 위 상단 영역에만 적용됩니다(상단 34%는 제목·도트). 얼굴은 도트 아래 중앙(34~94%)에 배치합니다.',
    platforms: 'both',
    previewScreen: 'passcode',
    targetWidth: 1170,
    targetHeight: 1440,
    generate2x: true,
    androidWidth: 1080,
    androidHeight: 1920,
    iosFileName: 'passcodeBgImage.png',
    androidFileName: 'theme_passcode_background_image.png',
    maskOverlay: 'phone-passcode',
    safeZone: { x: 0.08, y: 0.34, w: 0.84, h: 0.6 },
    faceAnchor: { safeX: 0.5, safeEyeY: 0.56, targetFaceFill: 0.32 },
  },
  mainBgImage: {
    slot: 'mainBgImage',
    group: 'backgrounds',
    label: '메인(친구·채팅) 배경',
    shortSpec: '1125×2436 (iOS) · 1080×1920 (Android)',
    guideNote: '목록 텍스트 가독성을 위해 배경이 너무 복잡하지 않게 프레이밍하세요.',
    platforms: 'both',
    previewScreen: 'friends',
    targetWidth: 1125,
    targetHeight: 2436,
    generate2x: true,
    androidWidth: 1080,
    androidHeight: 1920,
    iosFileName: 'mainBgImage.png',
    androidFileName: 'theme_background_image.png',
    maskOverlay: 'phone-main',
    safeZone: { x: 0.08, y: 0.14, w: 0.84, h: 0.72 },
    faceAnchor: { safeX: 0.5, safeEyeY: 0.45, targetFaceFill: 0.24 },
  },
  splashImage: {
    slot: 'splashImage',
    group: 'backgrounds',
    label: '스플래시 시작 화면',
    shortSpec: '1080×1920 (Android 전용)',
    guideNote: 'Android 테마 전용 리소스입니다(iOS .ktheme에는 포함되지 않습니다).',
    platforms: 'android',
    previewScreen: 'splash',
    targetWidth: 1080,
    targetHeight: 1920,
    generate2x: true,
    androidWidth: 1080,
    androidHeight: 1920,
    androidFileName: 'theme_splash_image.png',
    maskOverlay: 'phone-splash',
    safeZone: { x: 0.12, y: 0.18, w: 0.76, h: 0.64 },
    faceAnchor: { safeX: 0.5, safeEyeY: 0.44, targetFaceFill: 0.26 },
  },
  tabBarBgImage: {
    slot: 'tabBarBgImage',
    group: 'tabbar',
    label: '하단 탭바 배경',
    shortSpec: '1125×168 (iOS 전용)',
    guideNote:
      '하단 5개 탭 아이콘 뒤에 깔리는 가로 띠 이미지입니다(센터 크롭). Android는 26.9.0부터 탭바 배경 이미지가 없어지고 탭바 배경 색만 씁니다.',
    platforms: 'ios',
    previewScreen: 'friends',
    targetWidth: 1125,
    targetHeight: 168,
    generate2x: true,
    iosFileName: 'maintabBgImage.png',
    maskOverlay: 'strip',
    safeZone: { x: 0.05, y: 0.1, w: 0.9, h: 0.8 },
    faceAnchor: { safeX: 0.5, safeEyeY: 0.5, targetFaceFill: 0.65 },
  },
  tabFriends: {
    slot: 'tabFriends',
    group: 'tabbar',
    label: '친구 탭 아이콘',
    shortSpec: '84×84 (@3x/xxhdpi) · 56×56 (@2x/xhdpi)',
    guideNote: '투명 배경 PNG를 권장합니다.',
    platforms: 'both',
    previewScreen: 'friends',
    targetWidth: 84,
    targetHeight: 84,
    generate2x: true,
    iosFileName: 'maintabIcoFriends.png',
    androidFileName: 'theme_maintab_ico_friends_image.png',
    maskOverlay: 'icon',
    safeZone: { x: 0.12, y: 0.12, w: 0.76, h: 0.76 },
    faceAnchor: { safeX: 0.5, safeEyeY: 0.44, targetFaceFill: 0.5 },
  },
  tabChats: {
    slot: 'tabChats',
    group: 'tabbar',
    label: '채팅 탭 아이콘',
    shortSpec: '84×84 (@3x/xxhdpi) · 56×56 (@2x/xhdpi)',
    guideNote: '투명 배경 PNG를 권장합니다.',
    platforms: 'both',
    previewScreen: 'chats',
    targetWidth: 84,
    targetHeight: 84,
    generate2x: true,
    iosFileName: 'maintabIcoChats.png',
    androidFileName: 'theme_maintab_ico_chats_image.png',
    maskOverlay: 'icon',
    safeZone: { x: 0.12, y: 0.12, w: 0.76, h: 0.76 },
    faceAnchor: { safeX: 0.5, safeEyeY: 0.44, targetFaceFill: 0.5 },
  },
  // Slot id kept as tabOpenChats so saved projects keep loading; the 26.9.0 guide calls the 3rd tab "지금" (Now).
  tabOpenChats: {
    slot: 'tabOpenChats',
    group: 'tabbar',
    label: '지금 탭 아이콘',
    shortSpec: '84×84 (@3x/xxhdpi) · 56×56 (@2x/xhdpi)',
    guideNote: '3번째 "지금" 탭(오픈채팅·숏폼) 아이콘입니다. 투명 배경 PNG를 권장합니다.',
    platforms: 'both',
    previewScreen: 'friends',
    targetWidth: 84,
    targetHeight: 84,
    generate2x: true,
    iosFileName: 'maintabIcoNow.png',
    androidFileName: 'theme_maintab_ico_now_image.png',
    maskOverlay: 'icon',
    safeZone: { x: 0.12, y: 0.12, w: 0.76, h: 0.76 },
    faceAnchor: { safeX: 0.5, safeEyeY: 0.44, targetFaceFill: 0.5 },
  },
  tabShopping: {
    slot: 'tabShopping',
    group: 'tabbar',
    label: '쇼핑 탭 아이콘',
    shortSpec: '84×84 (@3x/xxhdpi) · 56×56 (@2x/xhdpi)',
    guideNote: '투명 배경 PNG를 권장합니다.',
    platforms: 'both',
    previewScreen: 'friends',
    targetWidth: 84,
    targetHeight: 84,
    generate2x: true,
    iosFileName: 'maintabIcoShopping.png',
    androidFileName: 'theme_maintab_ico_shopping_image.png',
    maskOverlay: 'icon',
    safeZone: { x: 0.12, y: 0.12, w: 0.76, h: 0.76 },
    faceAnchor: { safeX: 0.5, safeEyeY: 0.44, targetFaceFill: 0.5 },
  },
  tabMore: {
    slot: 'tabMore',
    group: 'tabbar',
    label: '더보기 탭 아이콘',
    shortSpec: '84×84 (@3x/xxhdpi) · 56×56 (@2x/xhdpi)',
    guideNote: '투명 배경 PNG를 권장합니다.',
    platforms: 'both',
    previewScreen: 'friends',
    targetWidth: 84,
    targetHeight: 84,
    generate2x: true,
    iosFileName: 'maintabIcoMore.png',
    androidFileName: 'theme_maintab_ico_more_image.png',
    maskOverlay: 'icon',
    safeZone: { x: 0.12, y: 0.12, w: 0.76, h: 0.76 },
    faceAnchor: { safeX: 0.5, safeEyeY: 0.44, targetFaceFill: 0.5 },
  },
  sendBubble1: {
    slot: 'sendBubble1',
    group: 'bubbles',
    label: '내 말풍선 (꼬리)',
    shortSpec: '156×114 (@3x) · 104×76 (@2x) · .9.png 자동 생성',
    guideNote: 'Android 내보내기 시 1px 9-Patch 늘림 테두리가 자동 적용됩니다.',
    platforms: 'both',
    previewScreen: 'chatroom',
    targetWidth: 156,
    targetHeight: 114,
    generate2x: true,
    iosFileName: 'chatroomBubbleSend01.png',
    androidFileName: 'theme_chatroom_bubble_me_01_image.9.png',
    maskOverlay: 'bubble',
    safeZone: { x: 0.16, y: 0.16, w: 0.68, h: 0.68 },
    faceAnchor: { safeX: 0.5, safeEyeY: 0.48, targetFaceFill: 0.5 },
    androidNinePatch: true,
  },
  sendBubble2: {
    slot: 'sendBubble2',
    group: 'bubbles',
    label: '내 말풍선 (연속)',
    shortSpec: '156×114 (@3x) · 104×76 (@2x) · .9.png 자동 생성',
    guideNote: '연속으로 보낸 메시지에 쓰이는 꼬리 없는 말풍선입니다.',
    platforms: 'both',
    previewScreen: 'chatroom',
    targetWidth: 156,
    targetHeight: 114,
    generate2x: true,
    iosFileName: 'chatroomBubbleSend02.png',
    androidFileName: 'theme_chatroom_bubble_me_02_image.9.png',
    maskOverlay: 'bubble',
    safeZone: { x: 0.16, y: 0.16, w: 0.68, h: 0.68 },
    faceAnchor: { safeX: 0.5, safeEyeY: 0.48, targetFaceFill: 0.5 },
    androidNinePatch: true,
  },
  receiveBubble1: {
    slot: 'receiveBubble1',
    group: 'bubbles',
    label: '상대 말풍선 (꼬리)',
    shortSpec: '156×114 (@3x) · 104×76 (@2x) · .9.png 자동 생성',
    guideNote: 'Android 내보내기 시 1px 9-Patch 늘림 테두리가 자동 적용됩니다.',
    platforms: 'both',
    previewScreen: 'chatroom',
    targetWidth: 156,
    targetHeight: 114,
    generate2x: true,
    iosFileName: 'chatroomBubbleReceive01.png',
    androidFileName: 'theme_chatroom_bubble_you_01_image.9.png',
    maskOverlay: 'bubble',
    safeZone: { x: 0.16, y: 0.16, w: 0.68, h: 0.68 },
    faceAnchor: { safeX: 0.5, safeEyeY: 0.48, targetFaceFill: 0.5 },
    androidNinePatch: true,
  },
  receiveBubble2: {
    slot: 'receiveBubble2',
    group: 'bubbles',
    label: '상대 말풍선 (연속)',
    shortSpec: '156×114 (@3x) · 104×76 (@2x) · .9.png 자동 생성',
    guideNote: '상대가 연속으로 보낸 메시지에 쓰이는 꼬리 없는 말풍선입니다.',
    platforms: 'both',
    previewScreen: 'chatroom',
    targetWidth: 156,
    targetHeight: 114,
    generate2x: true,
    iosFileName: 'chatroomBubbleReceive02.png',
    androidFileName: 'theme_chatroom_bubble_you_02_image.9.png',
    maskOverlay: 'bubble',
    safeZone: { x: 0.16, y: 0.16, w: 0.68, h: 0.68 },
    faceAnchor: { safeX: 0.5, safeEyeY: 0.48, targetFaceFill: 0.5 },
    androidNinePatch: true,
  },
  passcodeBullet1: {
    slot: 'passcodeBullet1',
    group: 'passcode',
    label: '암호 도트 1번',
    shortSpec: '132×132 (@3x/xxhdpi) · 88×88 (@2x/xhdpi)',
    guideNote: '잠금화면 1번째 암호 입력 표시 도트입니다. 투명 배경 PNG를 권장합니다.',
    platforms: 'both',
    previewScreen: 'passcode',
    targetWidth: 132,
    targetHeight: 132,
    generate2x: true,
    iosFileName: 'passcodeImgCode01.png',
    androidFileName: 'theme_passcode_01_image.png',
    maskOverlay: 'icon',
    safeZone: { x: 0.1, y: 0.1, w: 0.8, h: 0.8 },
    faceAnchor: { safeX: 0.5, safeEyeY: 0.45, targetFaceFill: 0.55 },
  },
  passcodeBullet2: {
    slot: 'passcodeBullet2',
    group: 'passcode',
    label: '암호 도트 2번',
    shortSpec: '132×132 (@3x/xxhdpi) · 88×88 (@2x/xhdpi)',
    guideNote: '잠금화면 2번째 암호 입력 표시 도트입니다.',
    platforms: 'both',
    previewScreen: 'passcode',
    targetWidth: 132,
    targetHeight: 132,
    generate2x: true,
    iosFileName: 'passcodeImgCode02.png',
    androidFileName: 'theme_passcode_02_image.png',
    maskOverlay: 'icon',
    safeZone: { x: 0.1, y: 0.1, w: 0.8, h: 0.8 },
    faceAnchor: { safeX: 0.5, safeEyeY: 0.45, targetFaceFill: 0.55 },
  },
  passcodeBullet3: {
    slot: 'passcodeBullet3',
    group: 'passcode',
    label: '암호 도트 3번',
    shortSpec: '132×132 (@3x/xxhdpi) · 88×88 (@2x/xhdpi)',
    guideNote: '잠금화면 3번째 암호 입력 표시 도트입니다.',
    platforms: 'both',
    previewScreen: 'passcode',
    targetWidth: 132,
    targetHeight: 132,
    generate2x: true,
    iosFileName: 'passcodeImgCode03.png',
    androidFileName: 'theme_passcode_03_image.png',
    maskOverlay: 'icon',
    safeZone: { x: 0.1, y: 0.1, w: 0.8, h: 0.8 },
    faceAnchor: { safeX: 0.5, safeEyeY: 0.45, targetFaceFill: 0.55 },
  },
  passcodeBullet4: {
    slot: 'passcodeBullet4',
    group: 'passcode',
    label: '암호 도트 4번',
    shortSpec: '132×132 (@3x/xxhdpi) · 88×88 (@2x/xhdpi)',
    guideNote: '잠금화면 4번째 암호 입력 표시 도트입니다.',
    platforms: 'both',
    previewScreen: 'passcode',
    targetWidth: 132,
    targetHeight: 132,
    generate2x: true,
    iosFileName: 'passcodeImgCode04.png',
    androidFileName: 'theme_passcode_04_image.png',
    maskOverlay: 'icon',
    safeZone: { x: 0.1, y: 0.1, w: 0.8, h: 0.8 },
    faceAnchor: { safeX: 0.5, safeEyeY: 0.45, targetFaceFill: 0.55 },
  },
  passcodeKeypadPressed: {
    slot: 'passcodeKeypadPressed',
    group: 'passcode',
    label: '키패드 눌림 하이라이트',
    shortSpec: '180×180 (@3x) · 120×120 (@2x) · iOS',
    guideNote: 'iOS 암호 키패드 숫자를 눌렀을 때 표시되는 배경 하이라이트입니다.',
    platforms: 'ios',
    previewScreen: 'passcode',
    targetWidth: 180,
    targetHeight: 180,
    generate2x: true,
    iosFileName: 'passcodeKeypadPressed.png',
    maskOverlay: 'icon',
    safeZone: { x: 0.1, y: 0.1, w: 0.8, h: 0.8 },
    faceAnchor: { safeX: 0.5, safeEyeY: 0.5, targetFaceFill: 0.5 },
  },
};

export const ORDERED_ASSET_GROUPS: AssetGroupId[] = [
  'identity',
  'backgrounds',
  'tabbar',
  'passcode',
  'bubbles',
];

export function getSpecsByGroup(group: AssetGroupId): ThemeImageSpec[] {
  return Object.values(THEME_IMAGE_SPECS).filter((s) => s.group === group);
}
