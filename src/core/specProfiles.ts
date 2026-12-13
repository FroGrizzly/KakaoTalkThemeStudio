export interface ImageDimensionRule {
  baseName: string;
  label: string;
  required: boolean;
  /** Recommended pixel size at @1x (or exact size when exactOnly=true) */
  width1x: number;
  height1x: number;
  exactOnly?: boolean;
  requiresRetinaPair?: boolean;
}

export const SPEC_PROFILE_VERSION = 'KakaoTalk v11+ 호환 기준 프로파일';

export const RESERVED_SAMPLE_THEME_IDS = new Set([
  'com.kakao.talk.theme.sample',
  'com.kakao.talk.theme.apeach',
  'com.kakao.talk.theme.apeachsample',
  'com.kakao.talk.theme.apeachsampleios',
  'com.kakao.talk.theme.ryan',
  'com.kakao.talk.theme.con',
  'com.kakao.talk.theme.default',
]);

export const IOS_REQUIRED_MANIFEST_KEYS = [
  '-kakaotalk-theme-name',
  '-kakaotalk-theme-version',
  '-kakaotalk-theme-id',
] as const;

export const IOS_KNOWN_SELECTORS = new Set([
  'ManifestStyle',
  'SectionTitleStyle-Main',
  'FeatureStyle-Primary',
  'DefaultProfileStyle',
  'MainViewStyle-Primary',
  'MainViewStyle-Secondary',
  'MainViewStyle-Friends',
  'MainViewStyle-ChatRoomList',
  'HeaderStyle-Main',
  'TabBarStyle-Main',
  'BackgroundStyle-ChatRoom',
  'BackgroundStyle-MessageNotificationBar',
  'BackgroundStyle-Passcode',
  'InputBarStyle-Chat',
  'MessageCellStyle-Send',
  'MessageCellStyle-Receive',
  'MessageCellStyle-System',
  'ButtonStyle-AddFriend',
  'ButtonStyle-Passcode',
  'LabelStyle-DirectShare',
  'LabelStyle-MessageNotificationBarName',
  'LabelStyle-MessageNotificationBarMessage',
  'LabelStyle-PasscodeTitle',
  'PasscodeStyle',
  'BottomBannerStyle-Light',
  'BottomBannerStyle-Dark',
]);

export const IOS_IMAGE_SPECS: ImageDimensionRule[] = [
  {
    baseName: 'commonIcoTheme',
    label: '테마 대표 아이콘',
    required: true,
    width1x: 162,
    height1x: 162,
    exactOnly: true,
    requiresRetinaPair: false,
  },
  {
    baseName: 'chatroomBubbleSend01',
    label: '내 말풍선(꼬리)',
    required: true,
    width1x: 52,
    height1x: 38,
    requiresRetinaPair: true,
  },
  {
    baseName: 'chatroomBubbleSend02',
    label: '내 말풍선(연속)',
    required: true,
    width1x: 52,
    height1x: 38,
    requiresRetinaPair: true,
  },
  {
    baseName: 'chatroomBubbleReceive01',
    label: '상대 말풍선(꼬리)',
    required: true,
    width1x: 52,
    height1x: 38,
    requiresRetinaPair: true,
  },
  {
    baseName: 'chatroomBubbleReceive02',
    label: '상대 말풍선(연속)',
    required: true,
    width1x: 52,
    height1x: 38,
    requiresRetinaPair: true,
  },
  {
    baseName: 'maintabIcoFriends',
    label: '친구 탭 아이콘',
    required: false,
    width1x: 28,
    height1x: 28,
    requiresRetinaPair: true,
  },
  {
    baseName: 'maintabIcoChats',
    label: '채팅 탭 아이콘',
    required: false,
    width1x: 28,
    height1x: 28,
    requiresRetinaPair: true,
  },
  {
    baseName: 'maintabIcoNow',
    label: '지금 탭 아이콘',
    required: false,
    width1x: 28,
    height1x: 28,
    requiresRetinaPair: true,
  },
  {
    baseName: 'maintabIcoShopping',
    label: '쇼핑 탭 아이콘',
    required: false,
    width1x: 28,
    height1x: 28,
    requiresRetinaPair: true,
  },
  {
    baseName: 'maintabIcoMore',
    label: '더보기 탭 아이콘',
    required: false,
    width1x: 28,
    height1x: 28,
    requiresRetinaPair: true,
  },
];

// Keys documented in the official Android user-theme guide (KakaoTalk 26.9.0).
export const ANDROID_REQUIRED_COLOR_KEYS = [
  'theme_background_color',
  'theme_title_color',
  'theme_description_color',
  'theme_navigationbar_background_color',
  'theme_chatroom_background_color',
  'theme_chatroom_bubble_me_color',
  'theme_chatroom_bubble_you_color',
] as const;

export const ANDROID_REQUIRED_STRING_KEYS = ['app_name', 'theme_title'] as const;

export const MAX_SINGLE_ASSET_BYTES = 2 * 1024 * 1024; // 2MB
export const MAX_TOTAL_THEME_BYTES = 15 * 1024 * 1024; // 15MB
