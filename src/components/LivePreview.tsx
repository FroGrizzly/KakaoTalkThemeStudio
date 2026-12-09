import {
  Bell,
  ChevronLeft,
  Eye,
  Grid,
  Hash,
  Lock,
  MessageCircle,
  MoreHorizontal,
  Plus,
  Search,
  Send,
  Settings,
  ShoppingBag,
  Smile,
  User,
  Users,
} from 'lucide-react';
import { useState } from 'react';
import { getContrastRatio } from '../core/colorUtils';
import type { PlatformTarget, PreviewScreen, ThemeProject } from '../core/types';
import { useStudioStore } from '../store/useStudioStore';

const SCREEN_TABS: Array<{ id: PreviewScreen; label: string }> = [
  { id: 'friends', label: '친구' },
  { id: 'chats', label: '채팅' },
  { id: 'chatroom', label: '대화방' },
  { id: 'passcode', label: '잠금' },
  { id: 'themes', label: '테마 목록' },
  { id: 'splash', label: '스플래시' },
];

const PLATFORM_MODES: Array<{ id: PlatformTarget; label: string }> = [
  { id: 'ios', label: 'iOS' },
  { id: 'android', label: 'Android' },
  { id: 'both', label: '비교' },
];

function ContrastPill({
  fg,
  bg,
  min = 4.5,
  label,
}: {
  fg: string;
  bg: string;
  min?: number;
  label: string;
}) {
  const ratio = getContrastRatio(fg, bg);
  if (ratio === null) return null;
  const pass = ratio >= min;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-semibold shadow-sm ${
        pass
          ? 'border-emerald-600/40 bg-emerald-950/90 text-emerald-200'
          : 'border-rose-500/60 bg-rose-950/95 text-rose-100'
      }`}
    >
      <span>{pass ? '✓' : '⚠'}</span>
      <span>{label}</span>
      <span>{ratio.toFixed(1)}:1</span>
    </span>
  );
}

function PhoneMockup({
  project,
  os,
  screen,
  pressed,
  showNinePatch,
  showContrast,
}: {
  project: ThemeProject;
  os: 'ios' | 'android';
  screen: PreviewScreen;
  pressed: boolean;
  showNinePatch: boolean;
  showContrast: boolean;
}) {
  const { colors, bubbles, meta, assets } = project;
  const [enteredDigits, setEnteredDigits] = useState(2);
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const sendBg = pressed ? colors.sendBubblePressedBg : colors.sendBubbleBg;
  const recvBg = pressed ? colors.receiveBubblePressedBg : colors.receiveBubbleBg;
  const bubbleRadius = `${bubbles.cornerRadius}px`;
  const bubblePad = `${bubbles.insets.top}px ${bubbles.insets.right}px ${bubbles.insets.bottom}px ${bubbles.insets.left}px`;

  const renderTabBar = (activeIndex: number) => {
    const items = [
      { icon: User, label: '친구', slot: 'tabFriends' as const },
      { icon: MessageCircle, label: '채팅', badge: '3', slot: 'tabChats' as const },
      { icon: Users, label: '오픈채팅', slot: 'tabOpenChats' as const },
      { icon: ShoppingBag, label: '쇼핑', slot: 'tabShopping' as const },
      { icon: MoreHorizontal, label: '더보기', slot: 'tabMore' as const },
    ];
    return (
      <div
        className="relative flex h-13 shrink-0 items-center justify-around border-t bg-cover bg-center px-1"
        style={{
          backgroundColor: colors.tabBarBg,
          backgroundImage: assets.tabBarBgImage
            ? `url(${assets.tabBarBgImage.dataUrl})`
            : undefined,
          borderColor: colors.divider,
        }}
      >
        {items.map((item, idx) => {
          const Icon = item.icon;
          const active = idx === activeIndex;
          const customIcon = assets[item.slot];
          return (
            <div key={item.label} className="relative flex flex-col items-center gap-0.5">
              {customIcon ? (
                <img
                  src={active && customIcon.dataUrlSelected ? customIcon.dataUrlSelected : customIcon.dataUrl}
                  alt={item.label}
                  className={`h-7 w-7 object-contain ${
                    active || customIcon.dataUrlSelected ? 'opacity-100' : 'opacity-65'
                  }`}
                />
              ) : (
                <Icon
                  className="h-5 w-5"
                  style={{ color: active ? colors.tabIconSelected : colors.tabIconNormal }}
                  strokeWidth={active ? 2.4 : 1.8}
                />
              )}
              {item.badge && (
                <span
                  className="absolute -top-1.5 -right-2.5 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[9px] font-bold"
                  style={{
                    backgroundColor: colors.tabBadgeBg,
                    color: colors.tabBadgeText,
                  }}
                >
                  {item.badge}
                </span>
              )}
            </div>
          );
        })}
        {showContrast && (
          <div className="pointer-events-none absolute -top-3 right-2">
            <ContrastPill
              fg={colors.tabIconSelected}
              bg={colors.tabBarBg}
              min={3.0}
              label="탭"
            />
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="flex flex-col items-center">
      <div className="mb-2 flex items-center gap-2 text-xs font-medium text-slate-600">
        <span className="rounded-md border border-slate-300 bg-white px-2 py-0.5 font-semibold text-slate-800">
          {os === 'ios' ? 'iOS (.ktheme)' : 'Android (APK 리소스)'}
        </span>
        <span className="text-[11px] text-slate-500">
          {os === 'ios' ? 'Edge-Insets 1x' : '9-Patch (.9.png)'}
        </span>
      </div>

      {/* Device Shell — scales smoothly on narrow 375px iPhone screens */}
      <div
        className={`relative flex h-[548px] w-[276px] flex-col overflow-hidden border-[6px] border-slate-900 bg-slate-900 shadow-xl sm:h-[584px] sm:w-[294px] ${
          os === 'ios' ? 'rounded-[38px]' : 'rounded-[28px]'
        }`}
      >
        {/* Status Bar */}
        <div
          className="flex h-8 shrink-0 items-center justify-between px-5 text-[11px] font-semibold"
          style={{
            backgroundColor:
              screen === 'chatroom'
                ? colors.chatBg
                : screen === 'passcode'
                  ? colors.passcodeBg
                  : colors.headerBg,
            color:
              screen === 'passcode'
                ? colors.passcodeTitleText
                : screen === 'chatroom'
                  ? colors.dateText
                  : colors.headerText,
          }}
        >
          <span>9:41</span>
          {os === 'ios' ? (
            <div className="h-3.5 w-16 rounded-full bg-black" />
          ) : (
            <div className="h-2.5 w-2.5 rounded-full bg-black" />
          )}
          <span className="text-[10px]">5G 100%</span>
        </div>

        {/* Screen Body */}
        {screen === 'friends' && (
          <div
            className="flex min-h-0 flex-1 flex-col bg-cover bg-center"
            style={{
              backgroundColor: colors.mainBg,
              backgroundImage: assets.mainBgImage ? `url(${assets.mainBgImage.dataUrl})` : undefined,
            }}
          >
            <div
              className="relative flex h-11 shrink-0 items-center justify-between px-4"
              style={{ backgroundColor: assets.mainBgImage ? 'transparent' : colors.headerBg }}
            >
              <span className="text-base font-bold" style={{ color: colors.headerText }}>
                친구
              </span>
              <div className="flex items-center gap-3" style={{ color: colors.headerIcon }}>
                <Search className="h-4 w-4" />
                <Settings className="h-4 w-4" />
              </div>
              {showContrast && (
                <div className="pointer-events-none absolute top-1 right-16">
                  <ContrastPill fg={colors.headerText} bg={colors.headerBg} label="헤더" />
                </div>
              )}
            </div>

            <div className="flex-1 overflow-y-auto">
              {/* My profile */}
              <div
                className="flex items-center gap-3 px-4 py-3"
                style={{
                  backgroundColor: pressed ? colors.pressedCellBg : 'transparent',
                  borderBottom: `1px solid ${colors.divider}`,
                }}
              >
                {assets.defaultProfile ? (
                  <img
                    src={assets.defaultProfile.dataUrl}
                    alt="내 기본 프로필"
                    className="h-11 w-11 shrink-0 rounded-2xl object-cover"
                  />
                ) : (
                  <div
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-sm font-bold"
                    style={{ backgroundColor: colors.sendBubbleBg, color: colors.sendBubbleText }}
                  >
                    나
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-bold" style={{ color: colors.primaryText }}>
                    {meta.author || '내 프로필'}
                  </div>
                  <div className="truncate text-xs" style={{ color: colors.secondaryText }}>
                    {meta.name} 테마 작업 중
                  </div>
                </div>
              </div>

              {/* Section title */}
              <div className="flex items-center justify-between px-4 pt-3 pb-1.5">
                <span className="text-[11px] font-medium" style={{ color: colors.sectionTitle }}>
                  즐겨찾기 3
                </span>
                {showContrast && (
                  <ContrastPill fg={colors.primaryText} bg={colors.mainBg} label="본문" />
                )}
              </div>

              {[
                { name: '민지', status: '주말에 카페 갈 사람 ☕', initial: '민' },
                { name: '도윤', status: '새 iOS 테마 적용해봤다', initial: '도' },
                { name: '서연', status: '점심 메뉴 추천 받아요', initial: '서' },
                { name: '현우', status: '회의 10분 전', initial: '현' },
              ].map((friend, i) => (
                <div
                  key={friend.name}
                  className="flex items-center gap-3 px-4 py-2.5"
                  style={{
                    backgroundColor: pressed && i === 0 ? colors.pressedCellBg : 'transparent',
                  }}
                >
                  {assets.defaultProfile ? (
                    <img
                      src={assets.defaultProfile.dataUrl}
                      alt={`${friend.name} 기본 프로필`}
                      className="h-9 w-9 shrink-0 rounded-[14px] object-cover"
                    />
                  ) : (
                    <div
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[14px] text-xs font-semibold"
                      style={{
                        backgroundColor: colors.inputFieldBg,
                        color: colors.primaryText,
                      }}
                    >
                      {friend.initial}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div
                      className="truncate text-[13px] font-semibold"
                      style={{ color: colors.primaryText }}
                    >
                      {friend.name}
                    </div>
                    <div
                      className="truncate text-[11px]"
                      style={{ color: colors.secondaryText }}
                    >
                      {friend.status}
                    </div>
                  </div>
                </div>
              ))}
            </div>
            {renderTabBar(0)}
          </div>
        )}

        {screen === 'chats' && (
          <div
            className="flex min-h-0 flex-1 flex-col bg-cover bg-center"
            style={{
              backgroundColor: colors.mainBg,
              backgroundImage: assets.mainBgImage ? `url(${assets.mainBgImage.dataUrl})` : undefined,
            }}
          >
            <div
              className="flex h-11 shrink-0 items-center justify-between px-4"
              style={{ backgroundColor: assets.mainBgImage ? 'transparent' : colors.headerBg }}
            >
              <span className="text-base font-bold" style={{ color: colors.headerText }}>
                채팅
              </span>
              <div className="flex items-center gap-3" style={{ color: colors.headerIcon }}>
                <Search className="h-4 w-4" />
                <MessageCircle className="h-4 w-4" />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto">
              {[
                {
                  name: '디자인 팀 방',
                  msg: '새 .ktheme 파일 올려뒀어요! 확인 부탁드려요',
                  time: '오후 2:14',
                  unread: 3,
                },
                {
                  name: '민지',
                  msg: '말풍선 여백 딱 보기 좋아요',
                  time: '오후 1:08',
                  unread: 0,
                },
                {
                  name: '안드로이드 빌드 채널',
                  msg: '9-patch 체크 통과했습니다',
                  time: '오전 11:42',
                  unread: 1,
                },
                {
                  name: '나와의 채팅',
                  msg: `${meta.name}.ktheme`,
                  time: '어제',
                  unread: 0,
                },
              ].map((chat, i) => (
                <div
                  key={chat.name}
                  className="flex items-center gap-3 px-4 py-3"
                  style={{
                    backgroundColor: pressed && i === 0 ? colors.pressedCellBg : 'transparent',
                    borderBottom: `1px solid ${colors.divider}`,
                  }}
                >
                  <div
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl text-xs font-bold"
                    style={{
                      backgroundColor: i === 0 ? colors.sendBubbleBg : colors.inputFieldBg,
                      color: i === 0 ? colors.sendBubbleText : colors.primaryText,
                    }}
                  >
                    {chat.name[0]}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="truncate text-[13px] font-semibold"
                        style={{ color: colors.primaryText }}
                      >
                        {chat.name}
                      </span>
                      <span
                        className="shrink-0 text-[10px]"
                        style={{ color: colors.secondaryText }}
                      >
                        {chat.time}
                      </span>
                    </div>
                    <div className="mt-0.5 flex items-center justify-between gap-2">
                      <span
                        className="truncate text-[11px]"
                        style={{ color: colors.secondaryText }}
                      >
                        {chat.msg}
                      </span>
                      {chat.unread > 0 && (
                        <span
                          className="flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full px-1 text-[10px] font-bold"
                          style={{
                            backgroundColor: colors.tabBadgeBg,
                            color: colors.tabBadgeText,
                          }}
                        >
                          {chat.unread}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              ))}
              {showContrast && (
                <div className="flex justify-center pt-3">
                  <ContrastPill fg={colors.secondaryText} bg={colors.mainBg} label="미리보기 글자" />
                </div>
              )}
            </div>
            {renderTabBar(1)}
          </div>
        )}

        {screen === 'chatroom' && (
          <div
            className="relative flex min-h-0 flex-1 flex-col bg-cover bg-center"
            style={{
              backgroundColor: colors.chatBg,
              backgroundImage: assets.chatBgImage ? `url(${assets.chatBgImage.dataUrl})` : undefined,
            }}
          >
            {/* Chat header */}
            <div className="flex h-11 shrink-0 items-center justify-between px-3">
              <div className="flex items-center gap-1.5" style={{ color: colors.dateText }}>
                <ChevronLeft className="h-5 w-5" />
                <span className="text-sm font-bold">민지</span>
              </div>
              <div className="flex items-center gap-3" style={{ color: colors.dateText }}>
                <Search className="h-4 w-4" />
                <Bell className="h-4 w-4" />
              </div>
            </div>

            {/* Messages */}
            <div className="flex-1 space-y-2.5 overflow-y-auto px-3 py-2">
              <div className="flex flex-col items-center gap-1">
                <span
                  className="rounded-full bg-black/10 px-2.5 py-0.5 text-[10px] font-medium"
                  style={{ color: colors.dateText }}
                >
                  2026년 12월 9일 수요일
                </span>
                {showContrast && (
                  <ContrastPill fg={colors.dateText} bg={colors.chatBg} min={3.0} label="날짜" />
                )}
              </div>

              {/* Receive message with tail */}
              <div className="flex items-start gap-2">
                {assets.defaultProfile ? (
                  <img
                    src={assets.defaultProfile.dataUrl}
                    alt="상대 프로필"
                    className="h-8 w-8 shrink-0 rounded-xl object-cover"
                  />
                ) : (
                  <div
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-[11px] font-bold"
                    style={{
                      backgroundColor: colors.receiveBubbleBg,
                      color: colors.receiveBubbleText,
                    }}
                  >
                    민
                  </div>
                )}
                <div className="max-w-[72%]">
                  <div className="mb-1 text-[10px] font-medium" style={{ color: colors.dateText }}>
                    민지
                  </div>
                  <div className="flex items-end gap-1.5">
                    <div
                      className="relative bg-cover bg-center text-xs leading-relaxed shadow-xs"
                      style={{
                        backgroundColor: recvBg,
                        backgroundImage: assets.receiveBubble1
                          ? `url(${assets.receiveBubble1.dataUrl})`
                          : undefined,
                        color: colors.receiveBubbleText,
                        borderRadius: bubbleRadius,
                        borderTopLeftRadius:
                          bubbles.tailStyle === 'none'
                            ? bubbleRadius
                            : bubbles.tailStyle === 'sharp'
                              ? '2px'
                              : '5px',
                        padding: bubblePad,
                        outline: showNinePatch ? '1.5px dashed var(--dw-color-danger)' : undefined,
                      }}
                    >
                      새로 만든 테마 느낌 어때요?
                      {showNinePatch && (
                        <div className="pointer-events-none absolute inset-0 border border-cyan-400/80" />
                      )}
                    </div>
                    <span className="shrink-0 text-[9px]" style={{ color: colors.dateText }}>
                      오후 2:10
                    </span>
                  </div>
                  {showContrast && (
                    <div className="mt-1">
                      <ContrastPill
                        fg={colors.receiveBubbleText}
                        bg={recvBg}
                        label="상대 말풍선"
                      />
                    </div>
                  )}
                </div>
              </div>

              {/* Send message 1 (with tail) */}
              <div className="flex flex-col items-end gap-1">
                <div className="flex items-end justify-end gap-1.5">
                  <div className="flex flex-col items-end leading-tight">
                    <span
                      className="text-[10px] font-bold"
                      style={{ color: colors.unreadCountText }}
                    >
                      1
                    </span>
                    <span className="text-[9px]" style={{ color: colors.dateText }}>
                      오후 2:11
                    </span>
                  </div>
                  <div
                    className="relative max-w-[180px] bg-cover bg-center text-xs leading-relaxed shadow-xs"
                    style={{
                      backgroundColor: sendBg,
                      backgroundImage: assets.sendBubble1
                        ? `url(${assets.sendBubble1.dataUrl})`
                        : undefined,
                      color: colors.sendBubbleText,
                      borderRadius: bubbleRadius,
                      borderTopRightRadius:
                        bubbles.tailStyle === 'none'
                          ? bubbleRadius
                          : bubbles.tailStyle === 'sharp'
                            ? '2px'
                            : '5px',
                      padding: bubblePad,
                      outline: showNinePatch ? '1.5px dashed var(--dw-color-danger)' : undefined,
                    }}
                  >
                    iOS랑 Android 둘 다 깔끔하게 나와요!
                    {showNinePatch && (
                      <div className="pointer-events-none absolute inset-1 border border-emerald-500/80" />
                    )}
                  </div>
                </div>
                {/* Consecutive bubble (no tail) */}
                <div
                  className="max-w-[170px] bg-cover bg-center text-xs leading-relaxed shadow-xs"
                  style={{
                    backgroundColor: sendBg,
                    backgroundImage: assets.sendBubble2
                      ? `url(${assets.sendBubble2.dataUrl})`
                      : undefined,
                    color: colors.sendBubbleText,
                    borderRadius: bubbleRadius,
                    padding: bubblePad,
                    outline: showNinePatch ? '1.5px dashed var(--dw-color-danger)' : undefined,
                  }}
                >
                  연속 말풍선 간격 확인 중
                </div>
                {showContrast && (
                  <div className="flex gap-1">
                    <ContrastPill
                      fg={colors.unreadCountText}
                      bg={colors.chatBg}
                      min={3.0}
                      label="안읽음"
                    />
                    <ContrastPill fg={colors.sendBubbleText} bg={sendBg} label="내 말풍선" />
                  </div>
                )}
              </div>
            </div>

            {/* Input bar */}
            <div
              className="flex shrink-0 items-center gap-2 px-2.5 py-2"
              style={{ backgroundColor: colors.inputBarBg }}
            >
              <Plus className="h-5 w-5 shrink-0" style={{ color: colors.inputAccent }} />
              <div
                className="flex flex-1 items-center justify-between rounded-full px-3 py-1.5 text-xs"
                style={{
                  backgroundColor: colors.inputFieldBg,
                  color: colors.inputText,
                }}
              >
                <span className="truncate opacity-80">메시지 입력</span>
                <div className="flex items-center gap-1.5" style={{ color: colors.inputAccent }}>
                  <Smile className="h-4 w-4" />
                  <Hash className="h-3.5 w-3.5" />
                </div>
              </div>
              <div
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full"
                style={{
                  backgroundColor: colors.sendBubbleBg,
                  color: colors.sendBubbleText,
                }}
              >
                <Send className="h-3.5 w-3.5" />
              </div>
            </div>
          </div>
        )}

        {screen === 'passcode' && (() => {
          const bulletSlots = [
            'passcodeBullet1',
            'passcodeBullet2',
            'passcodeBullet3',
            'passcodeBullet4',
          ] as const;
          const hasCustomBullets = bulletSlots.some((slot) => Boolean(assets[slot]));
          const keypadPressedImg = os === 'ios' ? assets.passcodeKeypadPressed?.dataUrl : undefined;

          const handleKeypadClick = (k: string) => {
            if (!k) return;
            if (k === '⌫') {
              setEnteredDigits((c) => Math.max(0, c - 1));
            } else {
              setEnteredDigits((c) => (c >= 4 ? 1 : c + 1));
            }
          };

          const bgUrl = assets.passcodeBgImage
            ? `url(${assets.passcodeBgImage.dataUrl})`
            : undefined;
          // Real iOS KakaoTalk renders BackgroundStyle-Passcode image ONLY inside the upper panel
          // above the numeric keypad (~58% height, centered AspectFill). Android uses full-screen bg.
          const iosUpperOnly = os === 'ios';

          return (
            <div
              className={`flex min-h-0 flex-1 flex-col justify-between ${
                !iosUpperOnly ? 'bg-cover bg-center' : ''
              }`}
              style={{
                backgroundColor: colors.passcodeBg,
                backgroundImage: !iosUpperOnly ? bgUrl : undefined,
              }}
            >
              <div
                className={`flex min-h-0 flex-1 flex-col items-center px-6 text-center ${
                  iosUpperOnly ? 'bg-cover bg-center' : ''
                } ${assets.passcodeBgImage ? 'pt-6' : 'pt-12'}`}
                style={{
                  backgroundColor: iosUpperOnly ? colors.passcodeBg : undefined,
                  backgroundImage: iosUpperOnly ? bgUrl : undefined,
                }}
              >
                {!assets.passcodeBgImage && (
                  <Lock className="mb-3 h-6 w-6" style={{ color: colors.passcodeTitleText }} />
                )}
                <div className="text-sm font-bold" style={{ color: colors.passcodeTitleText }}>
                  암호를 입력해 주세요
                </div>
                <div
                  className={`flex items-center ${hasCustomBullets ? 'mt-3 gap-3' : 'mt-5 gap-3.5'}`}
                >
                  {bulletSlots.map((slot, idx) => {
                    const filled = idx < enteredDigits;
                    const asset = assets[slot];
                    if (asset) {
                      const imgSrc = filled ? asset.dataUrlSelected || asset.dataUrl : asset.dataUrl;
                      return (
                        <img
                          key={slot}
                          src={imgSrc}
                          alt={`암호 도트 ${idx + 1} (${filled ? '입력됨' : '미입력'})`}
                          className={`h-9 w-9 object-contain transition-transform ${
                            filled ? 'scale-105' : 'scale-100'
                          }`}
                        />
                      );
                    }
                    return (
                      <span
                        key={slot}
                        className="h-3.5 w-3.5 rounded-full transition-colors"
                        style={{
                          backgroundColor: filled
                            ? colors.passcodeBulletFilled
                            : colors.passcodeBulletEmpty,
                        }}
                      />
                    );
                  })}
                </div>
                {showContrast && (
                  <div className="mt-3">
                    <ContrastPill
                      fg={colors.passcodeTitleText}
                      bg={colors.passcodeBg}
                      label="암호 안내"
                    />
                  </div>
                )}
              </div>

              <div
                className="grid grid-cols-3 gap-y-1 px-4 py-4 text-center"
                style={{ backgroundColor: colors.passcodeKeypadBg }}
              >
                {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'].map((k, idx) => {
                  if (!k) {
                    return <div key={idx} className="h-11" />;
                  }
                  const isHighlighted =
                    activeKey === k || (pressed && k === '5');
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => handleKeypadClick(k)}
                      onPointerDown={() => setActiveKey(k)}
                      onPointerUp={() => setActiveKey(null)}
                      onPointerLeave={() => setActiveKey(null)}
                      onPointerCancel={() => setActiveKey(null)}
                      className="relative flex h-11 cursor-pointer items-center justify-center rounded-full text-lg font-medium select-none"
                      style={{ color: colors.passcodeKeypadText }}
                      title="클릭해 암호 입력 도트와 키패드 눌림 효과를 확인하세요"
                    >
                      {isHighlighted && keypadPressedImg ? (
                        <img
                          src={keypadPressedImg}
                          alt=""
                          aria-hidden="true"
                          className="pointer-events-none absolute h-11 w-11 object-contain"
                        />
                      ) : isHighlighted ? (
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute h-10 w-10 rounded-full opacity-20"
                          style={{ backgroundColor: colors.passcodeBulletFilled }}
                        />
                      ) : null}
                      <span className="relative z-10">{k}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })()}

        {screen === 'themes' && (
          <div className="flex min-h-0 flex-1 flex-col" style={{ backgroundColor: colors.mainBg }}>
            <div
              className="flex h-11 shrink-0 items-center gap-2 border-b px-3"
              style={{ backgroundColor: colors.headerBg, borderColor: colors.divider }}
            >
              <ChevronLeft className="h-4 w-4" style={{ color: colors.headerIcon }} />
              <span className="text-sm font-bold" style={{ color: colors.headerText }}>
                테마 설정
              </span>
            </div>
            <div className="space-y-3 p-4">
              <div className="text-[11px] font-medium" style={{ color: colors.sectionTitle }}>
                사용자 테마
              </div>
              <div
                className="flex items-center gap-3 rounded-xl border p-3"
                style={{
                  borderColor: colors.divider,
                  backgroundColor: pressed ? colors.pressedCellBg : 'transparent',
                }}
              >
                {assets.themeIcon ? (
                  <img
                    src={assets.themeIcon.dataUrl}
                    alt="테마 아이콘"
                    className="h-12 w-12 shrink-0 rounded-xl object-cover"
                  />
                ) : (
                  <div
                    className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl"
                    style={{ backgroundColor: colors.chatBg }}
                  >
                    <div
                      className="flex h-7 w-9 items-center justify-center rounded-lg text-[10px] font-bold"
                      style={{
                        backgroundColor: colors.sendBubbleBg,
                        color: colors.sendBubbleText,
                      }}
                    >
                      •••
                    </div>
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-bold" style={{ color: colors.primaryText }}>
                    {meta.name || '이름 없는 테마'}
                  </div>
                  <div className="truncate text-[11px]" style={{ color: colors.secondaryText }}>
                    v{meta.version} · {meta.author}
                  </div>
                </div>
                <span
                  className="shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold"
                  style={{
                    backgroundColor: colors.sendBubbleBg,
                    color: colors.sendBubbleText,
                  }}
                >
                  적용 중
                </span>
              </div>

              <div
                className="rounded-lg p-3 text-[11px] leading-relaxed"
                style={{
                  backgroundColor: colors.inputFieldBg,
                  color: colors.secondaryText,
                }}
              >
                <div>ID: {meta.themeId}</div>
                <div>스타일: {meta.styleMode === 'dark' ? '다크 모드' : '라이트 모드'}</div>
              </div>
            </div>
          </div>
        )}

        {screen === 'splash' && (
          <div
            className="flex min-h-0 flex-1 flex-col items-center justify-center bg-cover bg-center p-6 text-center"
            style={{
              backgroundColor: colors.sendBubbleBg,
              backgroundImage:
                os === 'android' && assets.splashImage
                  ? `url(${assets.splashImage.dataUrl})`
                  : undefined,
            }}
          >
            {os === 'ios' ? (
              <div className="rounded-xl bg-black/75 px-4 py-3 text-xs leading-relaxed text-white">
                <div className="font-bold">iOS .ktheme 미지원 화면</div>
                <p className="mt-1 text-[11px] text-slate-200">
                  스플래시 이미지는 Android 테마 전용 리소스입니다. 상단에서 Android 또는 비교
                  모드로 확인하세요.
                </p>
              </div>
            ) : !assets.splashImage ? (
              <div className="space-y-2">
                <div
                  className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl text-xl font-black shadow-md"
                  style={{
                    backgroundColor: colors.headerBg,
                    color: colors.headerText,
                  }}
                >
                  KT
                </div>
                <div className="text-sm font-bold" style={{ color: colors.sendBubbleText }}>
                  {meta.name}
                </div>
                <div className="text-[11px] opacity-80" style={{ color: colors.sendBubbleText }}>
                  Android 스플래시 (1080×1920)
                </div>
              </div>
            ) : null}
          </div>
        )}

        {/* Home indicator */}
        <div
          className="flex h-4 shrink-0 items-center justify-center"
          style={{
            backgroundColor:
              screen === 'chatroom'
                ? colors.inputBarBg
                : screen === 'passcode'
                  ? colors.passcodeKeypadBg
                  : screen === 'themes'
                    ? colors.mainBg
                    : colors.tabBarBg,
          }}
        >
          <div className="h-1 w-24 rounded-full bg-slate-400/50" />
        </div>
      </div>
    </div>
  );
}

export function LivePreview() {
  const {
    project,
    previewScreen,
    previewPlatform,
    showPressedState,
    showNinePatchOverlay,
    showContrastOverlay,
    setPreviewScreen,
    setPreviewPlatform,
    togglePressedState,
    toggleNinePatchOverlay,
    toggleContrastOverlay,
  } = useStudioStore();

  return (
    <section
      aria-label="실시간 테마 미리보기"
      className="flex min-h-0 flex-1 flex-col overflow-hidden"
    >
      {/* Preview control strip — swipeable single-row strips on iPhone */}
      <div className="flex flex-col gap-2 border-b border-border bg-white px-3 py-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-4 sm:py-2.5">
        {/* Screen tabs */}
        <div
          role="tablist"
          aria-label="미리보기 화면 선택"
          className="no-scrollbar flex flex-nowrap gap-1 overflow-x-auto sm:flex-wrap"
        >
          {SCREEN_TABS.map((tab) => {
            const selected = previewScreen === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={selected}
                onClick={() => setPreviewScreen(tab.id)}
                className={`min-h-[38px] shrink-0 rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors sm:min-h-0 sm:rounded-lg sm:px-2.5 ${
                  selected
                    ? 'bg-accent text-accent-foreground shadow-xs'
                    : 'text-text-secondary hover:bg-canvas hover:text-text-primary'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Platform & visual overlays */}
        <div className="no-scrollbar flex flex-nowrap items-center gap-1.5 overflow-x-auto sm:flex-wrap sm:gap-2">
          <div
            role="group"
            aria-label="플랫폼 프레임 선택"
            className="flex shrink-0 rounded-xl border border-border bg-canvas p-0.5 sm:rounded-lg"
          >
            {PLATFORM_MODES.map((p) => {
              const active = previewPlatform === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setPreviewPlatform(p.id)}
                  className={`min-h-[34px] shrink-0 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors sm:min-h-0 sm:rounded-md sm:px-2 ${
                    active ? 'bg-white text-text-primary shadow-xs' : 'text-text-secondary hover:text-text-primary'
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            aria-pressed={showPressedState}
            onClick={togglePressedState}
            className={`inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-xl border px-2.5 py-1 text-xs font-medium transition-colors sm:min-h-0 sm:rounded-lg sm:px-2 ${
              showPressedState
                ? 'border-amber-500 bg-amber-50 text-amber-900'
                : 'border-border bg-white text-text-secondary hover:bg-canvas'
            }`}
          >
            <span>{showPressedState ? '✓' : ''}</span>
            <span>선택 상태</span>
          </button>

          <button
            type="button"
            aria-pressed={showNinePatchOverlay}
            onClick={toggleNinePatchOverlay}
            className={`inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-xl border px-2.5 py-1 text-xs font-medium transition-colors sm:min-h-0 sm:rounded-lg sm:px-2 ${
              showNinePatchOverlay
                ? 'border-cyan-600 bg-cyan-50 text-cyan-900'
                : 'border-border bg-white text-text-secondary hover:bg-canvas'
            }`}
          >
            <Grid className="h-3.5 w-3.5" />
            <span>인셋·9-Patch</span>
          </button>

          <button
            type="button"
            aria-pressed={showContrastOverlay}
            onClick={toggleContrastOverlay}
            className={`inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-xl border px-2.5 py-1 text-xs font-medium transition-colors sm:min-h-0 sm:rounded-lg sm:px-2 ${
              showContrastOverlay
                ? 'border-emerald-600 bg-emerald-50 text-emerald-900'
                : 'border-border bg-white text-text-secondary hover:bg-canvas'
            }`}
          >
            <Eye className="h-3.5 w-3.5" />
            <span>대비 수치</span>
          </button>
        </div>
      </div>

      {/* Preview stage */}
      <div className="stage-grid flex flex-1 items-start justify-center overflow-auto px-3 py-4 sm:items-center sm:p-6">
        <div
          className={`flex flex-wrap items-start justify-center gap-8 ${
            previewPlatform === 'both' ? '' : ''
          }`}
        >
          {(previewPlatform === 'ios' || previewPlatform === 'both') && (
            <PhoneMockup
              project={project}
              os="ios"
              screen={previewScreen}
              pressed={showPressedState}
              showNinePatch={showNinePatchOverlay}
              showContrast={showContrastOverlay}
            />
          )}
          {(previewPlatform === 'android' || previewPlatform === 'both') && (
            <PhoneMockup
              project={project}
              os="android"
              screen={previewScreen}
              pressed={showPressedState}
              showNinePatch={showNinePatchOverlay}
              showContrast={showContrastOverlay}
            />
          )}
        </div>
      </div>
    </section>
  );
}
