import {
  ArrowUp,
  Ban,
  Bell,
  Check,
  ChevronLeft,
  Eye,
  EyeOff,
  Gift,
  Grid,
  Heart,
  Lock,
  Maximize2,
  Menu,
  MessageCircle,
  MoreHorizontal,
  Navigation,
  Phone,
  Plus,
  Search,
  Settings,
  Share2,
  ShoppingBag,
  Smile,
  User,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { getContrastRatio, getRelativeLuminance, parseCssHex } from '../core/colorUtils';
import { resolveChipPillBg } from '../core/headerPushContrast';
import { lowestInputContrast, resolveInputSurfaces } from '../core/inputContrast';
import { glassSamples } from '../core/glassBackdrop';
import { bubbleBorderImageLayout, type BubbleSlot } from '../core/bubbleImage';
import { computePreviewFitScale } from '../core/previewFit';
import { runViewTransition } from '../core/viewTransition';
import type { PlatformTarget, PreviewScreen, ThemeProject } from '../core/types';
import { useStudioStore } from '../store/useStudioStore';
import { RhythmText } from './RhythmText';

// RESCENE members in the preview use their own photo (Wikimedia Commons, K-POPIT, CC BY 4.0;
// face-centered crop + resize only). Credits: public/preview/members/CREDITS.md
const MEMBER_PHOTOS: Record<string, string> = Object.fromEntries(
  [
    ['원이', 'woni'],
    ['리브', 'liv'],
    ['미나미', 'minami'],
    ['메이', 'may'],
    ['제나', 'zena'],
  ].map(([name, file]) => [name, `${import.meta.env.BASE_URL}preview/members/${file}.jpg`]),
);

// Group room: the 1:1 chatroom's story (원이's missing snacks) with more members joining in.
type GroupChatEntry =
  | { kind: 'system'; text: string }
  | { kind: 'receive'; name: string; bubbles: string[][]; time: string }
  | {
      kind: 'send';
      bubbles: string[][];
      time: string;
      unread: number;
      /** Reply (답장) quoted above the first bubble */
      reply?: { to: string; text: string };
    }
  | { kind: 'typing'; name: string };

const GROUP_CHAT: GroupChatEntry[] = [
  {
    kind: 'receive',
    name: '원이',
    bubbles: [['누가 내 과자먹었냐?'], ['투게더에 약과까지 다 없어졌어', '분명 아침엔 있었는데']],
    time: '오후 2:10',
  },
  { kind: 'receive', name: '메이', bubbles: [['저 아니에요']], time: '오후 2:10' },
  { kind: 'receive', name: '제나', bubbles: [['저도 아니에요 오늘 과자 구경도 못 했어요']], time: '오후 2:10' },
  {
    kind: 'send',
    bubbles: [['제가 안 먹었어요'], ['비포즈 중에 한 명일껄요?']],
    time: '오후 2:11',
    unread: 2,
    reply: { to: '원이', text: '누가 내 과자먹었냐?' },
  },
  { kind: 'receive', name: '미나미', bubbles: [['저 아니에요 ㅠㅠ']], time: '오후 2:11' },
  { kind: 'typing', name: '리브' },
];
const GROUP_CHAT_LAST_LINE = '저 아니에요 ㅠㅠ';

const SCREEN_TABS: Array<{ id: PreviewScreen; label: string }> = [
  { id: 'friends', label: '친구' },
  { id: 'chats', label: '채팅' },
  { id: 'now', label: '지금' },
  { id: 'shortform', label: '숏폼' },
  { id: 'more', label: '더보기' },
  { id: 'chatroom', label: '대화방' },
  { id: 'passcode', label: '잠금' },
  { id: 'banners', label: '배너·알림' },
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

/** Hatched overlay + label for an area a user theme cannot change. Parent must be positioned. */
function UnsupportedMark({ label, className = 'inset-0' }: { label: string; className?: string }) {
  return (
    <div
      aria-label={`테마 미지원: ${label}`}
      className={`pointer-events-none absolute z-20 flex items-center justify-center ${className}`}
      style={{
        backgroundImage:
          'repeating-linear-gradient(135deg, rgba(225,29,72,0.28) 0 4px, rgba(225,29,72,0.06) 4px 9px)',
        outline: '1.5px dashed rgba(225,29,72,0.8)',
        outlineOffset: -1.5,
      }}
    >
      <span className="rounded bg-rose-600 px-1.5 py-0.5 text-[9px] leading-tight font-bold whitespace-nowrap text-white shadow">
        {label}
      </span>
    </div>
  );
}

function PhoneMockup({
  project,
  os,
  screen,
  pressed,
  showNinePatch,
  showContrast,
  showUnsupported = false,
  liquidGlass = false,
  showInAppPush = false,
  isPrimary = false,
  hideLabel = false,
  fixedFullSize = false,
}: {
  project: ThemeProject;
  os: 'ios' | 'android';
  screen: PreviewScreen;
  pressed: boolean;
  showNinePatch: boolean;
  showContrast: boolean;
  showUnsupported?: boolean;
  liquidGlass?: boolean;
  showInAppPush?: boolean;
  isPrimary?: boolean;
  hideLabel?: boolean;
  fixedFullSize?: boolean;
}) {
  const { colors, bubbles, meta, assets } = project;
  const [enteredDigits, setEnteredDigits] = useState(2);
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const sendBg = pressed ? colors.sendBubblePressedBg : colors.sendBubbleBg;
  const recvBg = pressed ? colors.receiveBubblePressedBg : colors.receiveBubbleBg;
  const bubbleRadius = `${bubbles.cornerRadius}px`;
  const bubblePad = `${bubbles.insets.top}px ${bubbles.insets.right}px ${bubbles.insets.bottom}px ${bubbles.insets.left}px`;

  // Bubble images are drawn like KakaoTalk does: only the 1px column/row at the cap stretches,
  // so decorations (e.g. a character above the bubble) keep their size, and text sits at the
  // image's own edge insets.
  const imageBubble = (slot: BubbleSlot, textColor: string) => {
    const asset = assets[slot];
    if (!asset) return null;
    const layout = bubbleBorderImageLayout(asset);
    const insets = asset.bubbleTextInsets ?? bubbles.insets;
    const src = pressed && asset.dataUrlSelected ? asset.dataUrlSelected : asset.dataUrl;
    const { slice, border } = layout;
    const style: CSSProperties = {
      position: 'relative',
      isolation: 'isolate',
      color: textColor,
      padding: `${insets.top}px ${insets.right}px ${insets.bottom}px ${insets.left}px`,
      minWidth: layout.widthPt,
      minHeight: layout.heightPt,
      boxShadow: 'none',
      outline: showNinePatch ? '1.5px dashed var(--dw-color-danger)' : undefined,
    };
    const layer = (
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          zIndex: -1,
          borderStyle: 'solid',
          borderWidth: `${border.top}px ${border.right}px ${border.bottom}px ${border.left}px`,
          borderImageSource: `url(${src})`,
          borderImageSlice: `${slice.top} ${slice.right} ${slice.bottom} ${slice.left} fill`,
          borderImageRepeat: 'stretch',
        }}
      />
    );
    return { style, layer };
  };
  const recvImage = imageBubble('receiveBubble1', colors.receiveBubbleText);
  const sendImage = imageBubble('sendBubble1', colors.sendBubbleText);
  const sendGroupImage = imageBubble('sendBubble2', colors.sendBubbleText);
  const recvGroupImage = imageBubble('receiveBubble2', colors.receiveBubbleText);
  const recvGroupStyle: CSSProperties = recvGroupImage?.style ?? {
    backgroundColor: recvBg,
    color: colors.receiveBubbleText,
    borderRadius: bubbleRadius,
    padding: bubblePad,
    outline: showNinePatch ? '1.5px dashed var(--dw-color-danger)' : undefined,
  };
  const [typed, setTyped] = useState(false);
  // Open the chat room at its latest message, like KakaoTalk does
  const chatScrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = chatScrollRef.current;
    if (screen === 'chatroom' && el) el.scrollTop = el.scrollHeight;
  }, [screen]);
  // Time the current screen was opened, shown as KakaoTalk's "오후 3:05" style
  const enteredAt = useMemo(() => new Date(), [screen]);
  const enteredAtLabel = `${enteredAt.getHours() < 12 ? '오전' : '오후'} ${
    enteredAt.getHours() % 12 || 12
  }:${String(enteredAt.getMinutes()).padStart(2, '0')}`;

  // Friends & chats tabs: the main background (color + image) runs behind the status bar and header.
  const isChatScreen = screen === 'chatroom';
  const isMainScreen =
    screen === 'friends' ||
    screen === 'chats' ||
    screen === 'now' ||
    screen === 'more' ||
    screen === 'banners';
  // Guide 26.9.0: only the friends & chats tabs take the background image.
  // The 더보기 and 지금 tabs list a background color only.
  const showsMainBgImage = screen !== 'now' && screen !== 'more';
  // KakaoTalk draws the same main background image two ways (KakaoTalk team's answer to a theme maker):
  // - full background: cover-scaled; vertical overflow keeps the BOTTOM, horizontal overflow the center
  // - header (status bar + navigation): width-fit, then the TOP of the image, header height
  const mainBgImageUrl =
    assets.mainBgImage && showsMainBgImage ? `url(${assets.mainBgImage.dataUrl})` : undefined;
  const mainBackground: CSSProperties = {
    backgroundColor: colors.mainBg,
    backgroundImage: mainBgImageUrl,
    backgroundSize: 'cover',
    backgroundPosition: 'center bottom',
  };
  /** Status bar (h-8) + navigation (h-11) */
  const MAIN_HEADER_HEIGHT = 76;

  const isLightColor = (hex: string) => {
    const c = parseCssHex(hex);
    return c ? getRelativeLuminance(c) > 0.4 : true;
  };
  const tint = (hex: string, percent: number) =>
    `color-mix(in srgb, ${hex} ${percent}%, transparent)`;

  // Top filter chips (친구/소식, 전체/안읽음/가족/통화…).
  // On iOS KakaoTalk, unselected chip labels inherit HeaderStyle-Main (-ios-tab-text-color / -ios-text-color)
  // over a light/dark system pill, so low-contrast headerText immediately shows up here.
  const chipPillBg = resolveChipPillBg(colors.mainBg, meta.styleMode);
  const chipTextColor = os === 'ios' ? colors.headerText : colors.primaryText;
  const isDarkTheme = meta.styleMode === 'dark' || !isLightColor(colors.mainBg);

  type ChipItem = string | { label: string; badge?: string };
  const renderChips = (items: ChipItem[], activeIndex: number) => (
    <div className="relative flex shrink-0 items-center gap-1.5 overflow-hidden px-4 pt-1 pb-2">
      {items.map((raw, idx) => {
        const item = typeof raw === 'string' ? { label: raw } : raw;
        const active = idx === activeIndex;
        return (
          <span
            key={item.label}
            className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
              active
                ? isDarkTheme
                  ? 'bg-white text-neutral-900'
                  : 'bg-neutral-900 text-white'
                : ''
            }`}
            style={
              active
                ? undefined
                : {
                    backgroundColor: chipPillBg,
                    color: chipTextColor,
                  }
            }
          >
            <span>{item.label}</span>
            {item.badge && (
              <span
                className="rounded-full px-1.5 py-0.5 text-[9px] leading-none font-bold"
                style={{
                  backgroundColor: colors.tabBadgeBg,
                  color: colors.tabBadgeText,
                }}
              >
                {item.badge}
              </span>
            )}
          </span>
        );
      })}
      {showContrast && (
        <div className="pointer-events-none absolute top-0.5 right-3">
          <ContrastPill fg={chipTextColor} bg={chipPillBg} label="칩" />
        </div>
      )}
    </div>
  );

  // In-app push notification banner (BackgroundStyle-MessageNotificationBar + Name/Message labels).
  const renderInAppPushBanner = (withStatusBar: boolean) => (
    <div
      className={`${
        withStatusBar
          ? 'absolute inset-x-0 top-0 z-20 rounded-b-2xl px-3.5 pb-2 shadow-lg'
          : 'relative mx-2 mt-1 rounded-2xl px-3 py-2 shadow-lg'
      }`}
      style={{ backgroundColor: colors.headerBg }}
    >
      {withStatusBar && (
        <div
          className="flex h-7 items-center justify-between px-1.5 text-[11px] font-semibold"
          style={{ color: colors.headerText }}
        >
          <span>9:41</span>
          {os === 'ios' ? (
            <div className="h-3.5 w-16 rounded-full bg-black" />
          ) : (
            <div className="h-2.5 w-2.5 rounded-full bg-black" />
          )}
          <span className="text-[10px]">5G 100%</span>
        </div>
      )}
      <div className="flex items-center gap-2.5 pt-0.5">
        {renderAvatar('원이', 'h-8 w-8', 'rounded-[11px]', '알림 보낸 사람')}
        <div className="min-w-0 flex-1">
          <div className="truncate text-[11px] font-bold" style={{ color: colors.headerText }}>
            원이
          </div>
          <div className="truncate text-[10px]" style={{ color: colors.headerText, opacity: 0.85 }}>
            누가 내 과자먹었냐?
          </div>
        </div>
        {showContrast ? (
          <ContrastPill fg={colors.headerText} bg={colors.headerBg} label="푸시" />
        ) : (
          <span className="shrink-0 text-[9px] font-medium" style={{ color: colors.headerText, opacity: 0.72 }}>
            앱내 푸시
          </span>
        )}
      </div>
      <div className="mt-1.5 flex justify-center">
        <span
          className="h-1 w-8 rounded-full"
          style={{ backgroundColor: colors.headerText, opacity: 0.35 }}
        />
      </div>
    </div>
  );

  const inputSurfaces = resolveInputSurfaces(colors, meta.styleMode, glassSamples(assets.chatBgImage));
  const glass = liquidGlass && os === 'ios' ? inputSurfaces.glass : null;
  const glassContrast = glass && showContrast
    ? lowestInputContrast(colors.inputAccent, inputSurfaces.ios.filter(s => s.mode === 'bottom'))
    : undefined;
  const inputBackground = os === 'ios'
    ? glassContrast?.bg ?? glass?.bg ?? inputSurfaces.field ?? colors.inputFieldBg
    : inputSurfaces.bar ?? colors.inputBarBg;
  const glassStyle: CSSProperties | undefined = glass ? {
    backgroundColor: glass.overlay,
    backdropFilter: 'blur(10px) saturate(1.25)',
    WebkitBackdropFilter: 'blur(10px) saturate(1.25)',
    boxShadow: 'inset 0 1px 1px rgba(255,255,255,.7), inset 0 -1px 1px rgba(0,0,0,.12), 0 1px 5px rgba(0,0,0,.1)',
  } : undefined;
  const inputButtonBg = isLightColor(colors.inputBarBg)
    ? 'rgba(0, 0, 0, 0.06)'
    : 'rgba(255, 255, 255, 0.10)';
  // iOS app reads -ios-button-text-color for the input text and placeholder (ChatInputBarView+Style).
  const inputTextColor = os === 'ios' ? colors.inputAccent : colors.inputText;

  // Members show their own photo; everyone else falls back to the theme's default profile image.
  const renderAvatar = (name: string, sizeClass: string, radiusClass: string, alt: string) =>
    MEMBER_PHOTOS[name] || assets.defaultProfile ? (
      <img
        src={MEMBER_PHOTOS[name] ?? assets.defaultProfile?.dataUrl}
        alt={alt}
        className={`${sizeClass} ${radiusClass} shrink-0 object-cover`}
      />
    ) : (
      <div
        className={`flex ${sizeClass} ${radiusClass} shrink-0 items-center justify-center text-xs font-semibold`}
        style={{ backgroundColor: tint(colors.primaryText, 10), color: colors.primaryText }}
      >
        {name[0]}
      </div>
    );

  // Bubble styles for the group room: first bubble of a run has a tail, the rest use the group image.
  const tailRadius = bubbles.tailStyle === 'none' ? bubbleRadius : bubbles.tailStyle === 'sharp' ? '2px' : '5px';
  const ninePatchOutline = showNinePatch ? '1.5px dashed var(--dw-color-danger)' : undefined;
  const recvFirstStyle: CSSProperties = recvImage?.style ?? {
    backgroundColor: recvBg,
    color: colors.receiveBubbleText,
    borderRadius: bubbleRadius,
    borderTopLeftRadius: tailRadius,
    padding: bubblePad,
    outline: ninePatchOutline,
  };
  const sendFirstStyle: CSSProperties = sendImage?.style ?? {
    backgroundColor: sendBg,
    color: colors.sendBubbleText,
    borderRadius: bubbleRadius,
    borderTopRightRadius: tailRadius,
    padding: bubblePad,
    outline: ninePatchOutline,
  };
  const sendGroupStyle: CSSProperties = sendGroupImage?.style ?? {
    backgroundColor: sendBg,
    color: colors.sendBubbleText,
    borderRadius: bubbleRadius,
    padding: bubblePad,
    outline: ninePatchOutline,
  };
  const lines = (text: string[]) =>
    text.map((line, i) => (
      <span key={i}>
        {i > 0 && <br />}
        {line}
      </span>
    ));

  // Contrast pills go on the first receive and first send message only
  const firstRecvIdx = GROUP_CHAT.findIndex((e) => e.kind === 'receive');
  const firstSendIdx = GROUP_CHAT.findIndex((e) => e.kind === 'send');
  // min-h-0 lets the list shrink inside the flex column so it scrolls instead of overflowing
  const renderChatMessages = () => (
    <div ref={chatScrollRef} className="min-h-0 flex-1 space-y-2.5 overflow-y-auto px-3 py-2">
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
      {GROUP_CHAT.map((entry, i) => {
        if (entry.kind === 'system') {
          // MessageCellStyle-System: invite/join lines use the system text color
          return (
            <div key={i} className="flex flex-col items-center gap-1">
              <span
                className="rounded-full bg-black/10 px-2.5 py-0.5 text-[10px]"
                style={{ color: colors.dateText }}
              >
                {entry.text}
              </span>
              {showContrast && (
                <ContrastPill fg={colors.dateText} bg={colors.chatBg} min={3.0} label="시스템 메시지" />
              )}
            </div>
          );
        }
        if (entry.kind === 'typing') {
          // Typing indicator (입력 중), drawn with the receive bubble image
          return (
            <div key={i} className="flex items-start gap-2" aria-label={`${entry.name} 입력 중`}>
              {renderAvatar(entry.name, 'h-8 w-8', 'rounded-xl', `${entry.name} 프로필`)}
              <div>
                <div className="mb-1 text-[10px] font-medium" style={{ color: colors.dateText }}>
                  {entry.name}
                </div>
                <div className="relative flex items-center gap-1 text-xs leading-relaxed shadow-xs" style={recvFirstStyle}>
                  {recvImage?.layer}
                  {[0, 1, 2].map((d) => (
                    <span
                      key={d}
                      className="inline-block h-1.5 w-1.5 animate-pulse rounded-full"
                      style={{
                        backgroundColor: colors.receiveBubbleText,
                        opacity: 0.55,
                        animationDelay: `${d * 200}ms`,
                      }}
                    />
                  ))}
                </div>
              </div>
            </div>
          );
        }
        if (entry.kind === 'receive') {
          return (
            <div key={i} className="flex items-start gap-2">
              {renderAvatar(entry.name, 'h-8 w-8', 'rounded-xl', `${entry.name} 프로필`)}
              <div className="max-w-[72%]">
                <div className="mb-1 text-[10px] font-medium" style={{ color: colors.dateText }}>
                  {entry.name}
                </div>
                {entry.bubbles.map((text, j) => (
                  <div key={j} className={`flex items-end gap-1.5 ${j > 0 ? 'mt-1' : ''}`}>
                    <div
                      className="relative text-xs leading-relaxed break-keep shadow-xs"
                      style={j === 0 ? recvFirstStyle : recvGroupStyle}
                    >
                      {j === 0 ? recvImage?.layer : recvGroupImage?.layer}
                      {lines(text)}
                      {showNinePatch && j === 0 && (
                        <div className="pointer-events-none absolute inset-0 border border-cyan-400/80" />
                      )}
                    </div>
                    {j === entry.bubbles.length - 1 && (
                      <span className="shrink-0 text-[9px]" style={{ color: colors.dateText }}>
                        {entry.time}
                      </span>
                    )}
                  </div>
                ))}
                {showContrast && i === firstRecvIdx && (
                  <div className="mt-1">
                    <ContrastPill fg={colors.receiveBubbleText} bg={recvBg} label="상대 말풍선" />
                  </div>
                )}
              </div>
            </div>
          );
        }
        return (
          <div key={i} className="flex flex-col items-end gap-1">
            {entry.bubbles.map((text, j) => (
              <div key={j} className="flex items-end justify-end gap-1.5">
                {j === entry.bubbles.length - 1 && (
                  <div className="flex flex-col items-end leading-tight">
                    <span className="text-[10px] font-bold" style={{ color: colors.unreadCountText }}>
                      {entry.unread}
                    </span>
                    <span className="text-[9px]" style={{ color: colors.dateText }}>
                      {entry.time}
                    </span>
                  </div>
                )}
                <div
                  className="relative max-w-[180px] text-xs leading-relaxed break-keep shadow-xs"
                  style={j === 0 ? sendFirstStyle : sendGroupStyle}
                >
                  {j === 0 ? sendImage?.layer : sendGroupImage?.layer}
                  {j === 0 && entry.reply && (
                    // Reply (답장): quoted message above a divider, all in the bubble text color
                    <div className="mb-1 border-b pb-1" style={{ borderColor: tint(colors.sendBubbleText, 25) }}>
                      <div className="text-[10px] font-bold">{entry.reply.to}에게 답장</div>
                      <div className="truncate text-[10px] opacity-70">{entry.reply.text}</div>
                    </div>
                  )}
                  {lines(text)}
                  {showNinePatch && j === 0 && (
                    <div className="pointer-events-none absolute inset-1 border border-emerald-500/80" />
                  )}
                </div>
              </div>
            ))}
            {showContrast && i === firstSendIdx && (
              <div className="flex gap-1">
                <ContrastPill fg={colors.unreadCountText} bg={colors.chatBg} min={3.0} label="안읽음" />
                <ContrastPill fg={colors.sendBubbleText} bg={sendBg} label="내 말풍선" />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );

  const renderSectionTitle = (title: string, extra?: ReactNode) => (
    <div
      className="flex items-center justify-between px-4 pt-3 pb-1.5"
      style={{ borderTop: `1px solid ${colors.divider}` }}
    >
      <span className="text-[11px] font-medium" style={{ color: colors.sectionTitle }}>
        {title}
      </span>
      {extra}
    </div>
  );

  const tabItems = [
    { icon: User, label: '친구', slot: 'tabFriends' as const },
    { icon: MessageCircle, label: '채팅', badge: '3', slot: 'tabChats' as const },
    { icon: Users, label: '지금', slot: 'tabOpenChats' as const },
    { icon: ShoppingBag, label: '쇼핑', slot: 'tabShopping' as const },
    { icon: MoreHorizontal, label: '더보기', slot: 'tabMore' as const },
  ];

  const renderTabIcon = (item: (typeof tabItems)[number], active: boolean) => {
    const Icon = item.icon;
    const customIcon = assets[item.slot];
    return (
      <div className="relative flex flex-col items-center gap-0.5">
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
            style={{ backgroundColor: colors.tabBadgeBg, color: colors.tabBadgeText }}
          >
            {item.badge}
          </span>
        )}
      </div>
    );
  };

  // Guide: short-form tab switches the tab bar to #111113; the tab banner bubble prefers a dark color.
  const SHORT_FORM_TAB_BAR = 'var(--short-form-bar)';
  const darkSurface = isLightColor(colors.mainBg)
    ? 'var(--preview-dark-surface)'
    : `color-mix(in srgb, ${colors.primaryText} 18%, ${colors.mainBg})`;

  const renderTabBar = (
    activeIndex: number,
    opts: { shortForm?: boolean; banner?: string } = {},
  ) => {
    const barBg = opts.shortForm ? SHORT_FORM_TAB_BAR : colors.tabBarBg;
    return (
      <div
        className="relative flex h-13 shrink-0 items-center justify-around border-t bg-cover bg-center px-1"
        style={{
          backgroundColor: barBg,
          // Android dropped the tab bar background image in 26.9.0 (color only)
          backgroundImage:
            os === 'ios' && assets.tabBarBgImage && !opts.shortForm
              ? `url(${assets.tabBarBgImage.dataUrl})`
              : undefined,
          borderColor: opts.shortForm ? 'transparent' : colors.divider,
        }}
      >
        {tabItems.map((item, idx) => (
          <div key={item.label} className="relative">
            {renderTabIcon(item, idx === activeIndex)}
            {opts.banner && idx === 2 && (
              <div
                className="pointer-events-none absolute bottom-9 left-1/2 z-10 -translate-x-1/2 rounded-lg px-2 py-1 text-[10px] font-semibold whitespace-nowrap text-white shadow-md"
                style={{ backgroundColor: darkSurface }}
              >
                {opts.banner}
                <span
                  className="absolute -bottom-1 left-1/2 h-2 w-2 -translate-x-1/2 rotate-45"
                  style={{ backgroundColor: darkSurface }}
                />
              </div>
            )}
          </div>
        ))}
        {showContrast && (
          <div className="pointer-events-none absolute -top-3 right-2">
            <ContrastPill fg={colors.tabIconSelected} bg={colors.tabBarBg} min={3.0} label="탭" />
          </div>
        )}
        {showUnsupported && os === 'android' && !opts.shortForm && (
          <UnsupportedMark label="탭바 이미지 미지원(26.9~) · 색만" />
        )}
      </div>
    );
  };

  return (
    <div className="flex flex-col items-center">
      {!hideLabel && (
        <div className="mb-2 flex items-center gap-2 text-xs font-medium text-slate-600">
          <span className="rounded-md border border-slate-300 bg-white px-2 py-0.5 font-semibold text-slate-800">
            {os === 'ios' ? 'iOS (.ktheme)' : 'Android (APK 리소스)'}
          </span>
          <span className="text-[11px] text-slate-500">
            {os === 'ios' ? 'Edge-Insets 1x' : '9-Patch (.9.png)'}
          </span>
        </div>
      )}

      {/* Device Shell — scales smoothly on narrow 375px iPhone screens; fixed 294x584 inside auto-fit fullscreen */}
      <div
        data-primary={isPrimary ? 'true' : undefined}
        className={`phone-mockup-shell relative isolate flex flex-col overflow-hidden border-[6px] border-slate-900 bg-slate-900 shadow-xl ${
          fixedFullSize
            ? 'h-[584px] w-[294px]'
            : 'h-[548px] w-[276px] sm:h-[584px] sm:w-[294px]'
        } ${os === 'ios' ? 'rounded-[38px]' : 'rounded-[28px]'}`}
        style={
          isMainScreen
            ? mainBackground
            : screen === 'shortform'
              ? { backgroundColor: SHORT_FORM_TAB_BAR }
              : undefined
        }
      >
        {isMainScreen && mainBgImageUrl && (
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-0 top-0 -z-10"
            style={{
              height: MAIN_HEADER_HEIGHT,
              backgroundColor: colors.mainBg,
              backgroundImage: mainBgImageUrl,
              backgroundSize: '100% auto',
              backgroundPosition: 'top center',
              backgroundRepeat: 'no-repeat',
            }}
          />
        )}
        {showUnsupported && (screen === 'now' || screen === 'more') && assets.mainBgImage && (
          <UnsupportedMark
            label="이 탭은 배경 이미지 없이 배경색만 나와요"
            className="inset-x-0 top-[76px] bottom-13"
          />
        )}
        {showInAppPush && screen !== 'banners' && screen !== 'splash' && renderInAppPushBanner(true)}
        {/* Status Bar */}
        <div
          className="relative flex h-8 shrink-0 items-center justify-between px-5 text-[11px] font-semibold"
          style={{
            backgroundColor:
              isMainScreen || screen === 'shortform'
                ? 'transparent'
                : isChatScreen
                ? colors.chatBg
                : screen === 'passcode'
                  ? colors.passcodeBg
                  : colors.headerBg,
            color:
              screen === 'shortform'
                ? 'var(--short-form-ink)'
                : screen === 'passcode'
                ? colors.passcodeTitleText
                : isChatScreen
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
          {showUnsupported && (
            <UnsupportedMark label="시스템 영역 · 흰/검정만" />
          )}
        </div>

        {/* Screen Body */}
        <div key={screen} className="preview-screen-body flex min-h-0 flex-1 flex-col">
        {screen === 'friends' && (
          <div className="flex min-h-0 flex-1 flex-col">
            {/* Friends tab navigation: my profile on the left, actions on the right */}
            <div className="relative flex h-11 shrink-0 items-center justify-between px-4">
              <div className="flex min-w-0 items-center gap-2">
                {renderAvatar('리마인', 'h-7 w-7', 'rounded-[11px]', '내 프로필')}
                <span className="truncate text-[15px] font-bold" style={{ color: colors.headerText }}>
                  리마인
                </span>
              </div>
              <div className="flex items-center gap-3" style={{ color: colors.headerIcon }}>
                <Search className="h-4 w-4" />
                <UserPlus className="h-4 w-4" />
                <Settings className="h-4 w-4" />
              </div>
              {showContrast && (
                <div className="pointer-events-none absolute top-1 right-24">
                  <ContrastPill fg={colors.headerText} bg={colors.mainBg} label="헤더" />
                </div>
              )}
            </div>

            {renderChips(['친구', '소식'], 0)}

            <div className="min-h-0 flex-1 overflow-y-auto">
              {/* Updated profiles rail */}
              {renderSectionTitle(
                '업데이트한 프로필',
                showContrast ? (
                  <ContrastPill fg={colors.primaryText} bg={colors.mainBg} label="본문" />
                ) : undefined,
              )}
              <div className="flex gap-3 overflow-hidden px-4 pt-1 pb-3">
                {['원이', '리브', '미나미', '메이'].map((name) => (
                  <div key={name} className="flex w-12 shrink-0 flex-col items-center gap-1">
                    <div
                      className="rounded-[16px] p-0.5"
                      style={{ boxShadow: `0 0 0 1.5px ${colors.tabIconSelected}` }}
                    >
                      {renderAvatar(name, 'h-10 w-10', 'rounded-[14px]', `${name} 프로필`)}
                    </div>
                    <span className="w-full truncate text-center text-[10px]" style={{ color: colors.primaryText }}>
                      {name}
                    </span>
                  </div>
                ))}
              </div>

              {renderSectionTitle('생일인 친구')}
              <div className="flex items-center gap-3 px-4 py-2">
                {renderAvatar('제나', 'h-9 w-9', 'rounded-[14px]', '제나 프로필')}
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px] font-semibold" style={{ color: colors.primaryText }}>
                    제나
                  </div>
                  <div className="truncate text-[11px]" style={{ color: colors.secondaryText }}>
                    오늘 생일이에요 · 축하 메시지를 보내 보세요
                  </div>
                </div>
                <div
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full"
                  style={{ backgroundColor: tint(colors.primaryText, 10), color: colors.primaryText }}
                >
                  <Gift className="h-3.5 w-3.5" />
                </div>
              </div>

              {[
                { title: '즐겨찾기 2', friends: [
                  { name: '원이', status: '오이쉬' },
                  { name: '리브', status: '액~션~~ 가면' },
                ] },
                { title: '친구 24', friends: [
                  { name: '미나미', status: '마떼루요' },
                  { name: '메이', status: '나쁜 어른의 표본이세요' },
                  { name: '제나', status: '아뉘이~' },
                ] },
              ].map((section) => (
                <div key={section.title}>
                  {renderSectionTitle(section.title)}
                  {section.friends.map((friend, i) => (
                    <div
                      key={friend.name}
                      className="flex items-center gap-3 px-4 py-2"
                      style={{
                        backgroundColor:
                          pressed && i === 0 && section.title.startsWith('즐겨찾기')
                            ? colors.pressedCellBg
                            : 'transparent',
                      }}
                    >
                      {renderAvatar(friend.name, 'h-9 w-9', 'rounded-[14px]', `${friend.name} 프로필`)}
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[13px] font-semibold" style={{ color: colors.primaryText }}>
                          {friend.name}
                        </div>
                        {friend.status && (
                          <div className="truncate text-[11px]" style={{ color: colors.secondaryText }}>
                            {friend.status}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ))}
            </div>
            {renderTabBar(0)}
          </div>
        )}

        {screen === 'chats' && (
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="relative flex h-11 shrink-0 items-center justify-between px-4">
              <span className="text-base font-bold" style={{ color: colors.headerText }}>
                채팅
              </span>
              <div className="flex items-center gap-3" style={{ color: colors.headerIcon }}>
                <Search className="h-4 w-4" />
                <MessageCircle className="h-4 w-4" />
                <Settings className="h-4 w-4" />
              </div>
              {showContrast && (
                <div className="pointer-events-none absolute top-1 right-24">
                  <ContrastPill fg={colors.headerText} bg={colors.mainBg} label="헤더" />
                </div>
              )}
            </div>

            {renderChips(
              [
                '전체',
                { label: '안읽음', badge: '5' },
                { label: '가족', badge: '1' },
                '통화',
              ],
              0,
            )}

            <div className="min-h-0 flex-1 overflow-y-auto">
              {[
                {
                  name: '디자인 팀 방',
                  msg: '새 .ktheme 파일 올려뒀어요! 확인 부탁드려요',
                  time: '오후 2:14',
                  unread: 3,
                },
                {
                  name: '리센느 숙소',
                  count: 6,
                  msg: GROUP_CHAT_LAST_LINE,
                  time: '오후 2:11',
                  unread: 0,
                  members: ['원이', '리브', '미나미', '메이'],
                },
                {
                  name: '원이',
                  msg: '비포즈 중에 한 명일껄요?',
                  time: '오후 2:11',
                  unread: 0,
                  roomImage: MEMBER_PHOTOS['원이'],
                },
                {
                  name: '비포즈',
                  msg: '운동 끝나고 투게더에 약과 콜?',
                  time: enteredAtLabel,
                  unread: 2,
                  // Owner-provided room photo, only downscaled to the thumbnail size (no crop)
                  roomImage: `${import.meta.env.BASE_URL}preview/bpos-room.jpg`,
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
                  // My own chat room shows my profile (same avatar as 리마인 on the Friends tab)
                  self: true,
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
                  {'members' in chat && chat.members ? (
                    // Group room: 2x2 grid of member photos, like KakaoTalk's group room thumbnail
                    <div className="grid h-10 w-10 shrink-0 grid-cols-2 gap-px overflow-hidden rounded-2xl">
                      {chat.members.map((m) => (
                        <img key={m} src={MEMBER_PHOTOS[m]} alt={`${m} 프로필`} className="h-full w-full object-cover" />
                      ))}
                    </div>
                  ) : 'self' in chat && chat.self ? (
                    renderAvatar('리마인', 'h-10 w-10', 'rounded-2xl', '내 프로필')
                  ) : 'roomImage' in chat && chat.roomImage ? (
                    <img
                      src={chat.roomImage}
                      alt={`${chat.name} 방 이미지`}
                      className="h-10 w-10 shrink-0 rounded-2xl object-cover"
                    />
                  ) : (
                    <div
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl text-xs font-bold"
                      style={{
                        backgroundColor: i === 0 ? colors.sendBubbleBg : tint(colors.primaryText, 10),
                        color: i === 0 ? colors.sendBubbleText : colors.primaryText,
                      }}
                    >
                      {chat.name[0]}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="truncate text-[13px] font-semibold"
                        style={{ color: colors.primaryText }}
                      >
                        {chat.name}
                        {'count' in chat && chat.count ? (
                          <span className="ml-1 font-medium" style={{ color: colors.secondaryText }}>
                            {chat.count}
                          </span>
                        ) : null}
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

        {isChatScreen && (
          <div
            className="relative flex min-h-0 flex-1 flex-col bg-cover bg-center"
            style={{
              backgroundColor: colors.chatBg,
              backgroundImage: assets.chatBgImage ? `url(${assets.chatBgImage.dataUrl})` : undefined,
            }}
          >
            <div
              className={`relative z-10 flex h-11 shrink-0 items-center ${glass ? 'gap-1 px-2' : 'gap-1.5 px-3'}`}
              style={{
                color: colors.dateText,
                backgroundColor: glass ? tint(colors.chatBg, 45) : undefined,
                backdropFilter: glass ? 'blur(10px)' : undefined,
                WebkitBackdropFilter: glass ? 'blur(10px)' : undefined,
              }}
            >
              <div className={glass ? 'flex h-8 w-8 items-center justify-center rounded-full' : ''} style={glassStyle}>
                <ChevronLeft className="h-5 w-5" />
              </div>
              <span className={`min-w-0 flex-1 truncate text-sm font-bold ${glass ? 'pl-12 text-center' : ''}`}>
                리센느 숙소 <span className="font-medium opacity-60">6</span>
              </span>
              <div className={glass ? 'flex h-8 items-center gap-2 rounded-full px-2' : 'flex items-center gap-3'} style={glassStyle}>
                <Search className="h-4 w-4" />
                {glass ? <><Phone className="h-4 w-4" /><Menu className="h-4 w-4" /></> : <Bell className="h-4 w-4" />}
              </div>
            </div>

            {/* Messages */}
            {renderChatMessages()}

            {/* Glass replaces both the bar and the inner field with one floating surface. */}
            <button
              type="button"
              onClick={() => setTyped((t) => !t)}
              className={`flex min-h-11 shrink-0 cursor-pointer items-center gap-2 text-left ${
                glass ? 'mx-2 my-1 rounded-full px-1.5' : 'px-2.5 py-2'
              }`}
              style={glassStyle ?? { backgroundColor: colors.inputBarBg }}
              title="클릭해 메시지 입력 전/후 상태를 바꿔 보세요"
            >
              <span
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full"
                style={{ backgroundColor: glass ? undefined : inputButtonBg, color: glass ? colors.dateText : colors.inputAccent }}
              >
                <Plus className="h-4 w-4" />
              </span>
              <span
                className={`flex min-w-0 flex-1 items-center gap-1 ${
                  os === 'ios' && !glass ? 'h-7 rounded-full py-1 pr-0.5 pl-3' : ''
                }`}
                style={os === 'ios' && !glass ? { backgroundColor: colors.inputFieldBg } : undefined}
              >
                <span
                  className={`min-w-0 flex-1 truncate ${glass ? 'text-sm' : 'text-xs'}`}
                  style={{ color: inputTextColor, opacity: typed ? 1 : 0.55 }}
                >
                  {typed ? '카카오톡 테마' : '메시지 입력'}
                </span>
                {!typed && os === 'ios' && (
                  <span
                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full"
                    style={{ color: colors.inputAccent }}
                  >
                    <Smile className="h-4 w-4" />
                  </span>
                )}
              </span>
              {typed ? (
                <span
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full"
                  style={{ backgroundColor: colors.sendBubbleBg, color: colors.sendBubbleText }}
                >
                  <ArrowUp className="h-4 w-4" strokeWidth={2.6} />
                </span>
              ) : (
                os !== 'ios' && (
                  <span
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full"
                    style={{ backgroundColor: inputButtonBg, color: colors.inputAccent }}
                  >
                    <Smile className="h-4 w-4" />
                  </span>
                )
              )}
            </button>
            {showContrast && (
              <div className="pointer-events-none absolute right-2 bottom-14">
                <ContrastPill
                  fg={inputTextColor}
                  bg={inputBackground}
                  label={glass ? '입력 글자 예상' : '입력 글자'}
                />
              </div>
            )}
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
          // Both guides (26.9.0): the passcode background image fills only the upper panel above the
          // keypad, center-cropped. Android also paints the status bar with the passcode background color.
          const iosUpperOnly = true;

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

        {screen === 'themes' && (() => {
          const modeOptions = [
            { id: 'system', label: '시스템 설정 모드', desc: '기기 설정에 따라 라이트/다크 자동 전환' },
            { id: 'light', label: '라이트 모드', desc: '' },
            { id: 'dark', label: '다크 모드', desc: '' },
          ];
          const radio = (on: boolean) => (
            <span
              className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full border"
              style={{
                borderColor: on ? colors.tabIconSelected : colors.divider,
                backgroundColor: on ? colors.tabIconSelected : 'transparent',
              }}
            >
              {on && <Check className="h-2.5 w-2.5" style={{ color: colors.mainBg }} strokeWidth={3} />}
            </span>
          );
          const sectionLabel = (text: string) => (
            <div className="px-4 pt-3 pb-1 text-[11px] font-medium" style={{ color: colors.sectionTitle }}>
              {text}
            </div>
          );
          return (
            <div className="flex min-h-0 flex-1 flex-col" style={{ backgroundColor: colors.mainBg }}>
              <div
                className="flex h-11 shrink-0 items-center gap-2 border-b px-3"
                style={{ backgroundColor: colors.headerBg, borderColor: colors.divider }}
              >
                <ChevronLeft className="h-4 w-4" style={{ color: colors.headerIcon }} />
                <span className="text-sm font-bold" style={{ color: colors.headerText }}>
                  테마
                </span>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto pb-3">
                {sectionLabel('기본')}
                {modeOptions.map((opt) => (
                  <div key={opt.id} className="flex items-center gap-3 px-4 py-2">
                    {radio(false)}
                    <div className="min-w-0 flex-1">
                      <div className="text-[13px]" style={{ color: colors.primaryText }}>
                        {opt.label}
                      </div>
                      {opt.desc && (
                        <div className="text-[10px]" style={{ color: colors.secondaryText }}>
                          {opt.desc}
                        </div>
                      )}
                    </div>
                  </div>
                ))}

                {sectionLabel('사용자 테마')}
                <div
                  className="flex items-center gap-3 px-4 py-2"
                  style={{ backgroundColor: pressed ? colors.pressedCellBg : 'transparent' }}
                >
                  {radio(true)}
                  {assets.themeIcon ? (
                    <img
                      src={assets.themeIcon.dataUrl}
                      alt="테마 아이콘"
                      className="h-10 w-10 shrink-0 rounded-xl object-cover"
                    />
                  ) : (
                    <div
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
                      style={{ backgroundColor: colors.chatBg }}
                    >
                      <div
                        className="flex h-6 w-8 items-center justify-center rounded-lg text-[10px] font-bold"
                        style={{ backgroundColor: colors.sendBubbleBg, color: colors.sendBubbleText }}
                      >
                        •••
                      </div>
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px] font-semibold" style={{ color: colors.primaryText }}>
                      {meta.name || '이름 없는 테마'}
                    </div>
                    <div className="truncate text-[10px]" style={{ color: colors.secondaryText }}>
                      버전 {meta.version} · {meta.styleMode === 'dark' ? '다크' : '라이트'}
                    </div>
                  </div>
                </div>
                <div
                  className="mx-4 mt-2 rounded-lg p-2.5 text-[10px] leading-relaxed"
                  style={{ backgroundColor: tint(colors.primaryText, 6), color: colors.secondaryText }}
                >
                  <div>ID: {meta.themeId}</div>
                  <div>
                    {os === 'ios'
                      ? `-kakaotalk-theme-style: '${meta.styleMode}'`
                      : `theme_style meta-data: ${
                          meta.styleMode === 'dark' ? 'dark' : '없음 (Light로 동작)'
                        }`}
                  </div>
                </div>
              </div>
            </div>
          );
        })()}

        {screen === 'now' && (
          // Guide: 3rd/4th tab body = MainViewStyle-Secondary (iOS) / theme_body_secondary_cell_color (Android).
          // No dedicated studio colors yet, so the main background and text colors stand in.
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="flex h-11 shrink-0 items-center justify-between px-4">
              <span className="text-base font-bold" style={{ color: colors.headerText }}>
                지금
              </span>
              <div className="flex items-center gap-3" style={{ color: colors.headerIcon }}>
                <Search className="h-4 w-4" />
                <Settings className="h-4 w-4" />
              </div>
            </div>
            {renderChips(['오픈채팅', '숏폼'], 0)}
            <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto px-4 pb-3">
              <div className="pt-1 text-[13px] font-bold" style={{ color: colors.primaryText }}>
                지금 뜨는 커뮤니티
              </div>
              {[
                { title: '해외 여행 사진방', meta: '1시간 전 · 참여 중', body: '에펠탑은 언제 봐도 로망 그 자체네요!', comments: 256 },
                { title: '수도권 날씨 실시간 대화방', meta: '30분 전 · 일상', body: '오늘 아침 바람 완전 가을 같지 않나요?', comments: 16 },
                { title: '힐링 명언 모음방', meta: '2시간 전 · 사진 5장', body: '스트레스 한계에 도달하면 아무것도 안 합니다 ㅋㅋ', comments: 42 },
              ].map((room, i) => (
                <div
                  key={room.title}
                  className="rounded-xl p-3"
                  style={{
                    backgroundColor: pressed && i === 0 ? colors.pressedCellBg : tint(colors.primaryText, 6),
                  }}
                >
                  <div className="flex items-center gap-2">
                    {renderAvatar(room.title, 'h-7 w-7', 'rounded-[10px]', `${room.title} 대표 이미지`)}
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[12px] font-semibold" style={{ color: colors.primaryText }}>
                        {room.title}
                      </div>
                      <div className="truncate text-[10px]" style={{ color: colors.secondaryText }}>
                        {room.meta}
                      </div>
                    </div>
                  </div>
                  <p className="mt-2 line-clamp-2 text-[11px] leading-snug" style={{ color: colors.primaryText }}>
                    {room.body}
                  </p>
                  <div className="mt-1.5 text-[10px]" style={{ color: colors.secondaryText }}>
                    댓글 {room.comments}
                  </div>
                </div>
              ))}
            </div>
            {renderTabBar(2)}
          </div>
        )}

        {screen === 'shortform' && (
          <div className="flex min-h-0 flex-1 flex-col text-white">
            <div className="flex h-11 shrink-0 items-center justify-between px-4">
              <span className="text-base font-bold">지금</span>
              <div className="flex items-center gap-3">
                <Search className="h-4 w-4" />
                <Settings className="h-4 w-4" />
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1.5 px-4 pt-1 pb-2">
              {['오픈채팅', '숏폼'].map((label, idx) => (
                <span
                  key={label}
                  className="rounded-full px-3 py-1 text-[11px] font-semibold"
                  style={{
                    backgroundColor: idx === 1 ? 'var(--short-form-ink)' : 'rgba(255,255,255,0.14)',
                    color: idx === 1 ? SHORT_FORM_TAB_BAR : 'var(--short-form-ink)',
                  }}
                >
                  {label}
                </span>
              ))}
            </div>
            {/* Video card placeholder: flat gradient only (no generated imagery) */}
            <div className="relative mx-2 mb-2 min-h-0 flex-1 overflow-hidden rounded-xl bg-gradient-to-b from-slate-600 to-slate-900">
              <div className="absolute right-2 bottom-16 flex flex-col items-center gap-3 text-[9px]">
                {[
                  { label: '60.8만', icon: Heart },
                  { label: '1,342', icon: MessageCircle },
                  { label: '톡공유', icon: Share2 },
                ].map(({ label, icon: Icon }) => (
                  <div key={label} className="flex flex-col items-center gap-0.5">
                    <Icon className="h-5 w-5" />
                    {label}
                  </div>
                ))}
              </div>
              <div className="absolute right-12 bottom-3 left-3">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold">
                  <span className="h-6 w-6 rounded-full bg-white/30" />
                  멍뭉이의 하루
                  <span className="rounded-full border border-white/60 px-1.5 py-0.5 text-[9px]">
                    친구추가
                  </span>
                </div>
                <p className="mt-1.5 line-clamp-2 text-[11px] leading-snug text-white/90">
                  엄마 아빠를 대하는 강아지의 극심한 온도차
                </p>
                <div className="mt-1 text-[9px] text-white/70">조회수 9.1만</div>
              </div>
            </div>
            {renderTabBar(2, { shortForm: true })}
          </div>
        )}

        {screen === 'more' && (
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="flex h-11 shrink-0 items-center justify-between px-4">
              <span className="text-base font-bold" style={{ color: colors.headerText }}>
                더보기
              </span>
              <div className="flex items-center gap-3" style={{ color: colors.headerIcon }}>
                <Search className="h-4 w-4" />
                <Bell className="h-4 w-4" />
                <Settings className="h-4 w-4" />
              </div>
            </div>
            {renderChips(['홈', '지갑', '게임', '마이'], 0)}
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 pb-3">
              {/* Weather card: guide uses the title color at 6% for the card, 70% for the GPS icon, 20% for its border */}
              <div className="rounded-xl p-3" style={{ backgroundColor: tint(colors.primaryText, 6) }}>
                <div className="flex items-center justify-between">
                  <span className="text-[11px]" style={{ color: colors.primaryText }}>
                    서울 중구
                  </span>
                  <span
                    className="flex h-5 w-5 items-center justify-center rounded-full border"
                    style={{ borderColor: tint(colors.primaryText, 20), color: tint(colors.primaryText, 70) }}
                  >
                    <Navigation className="h-2.5 w-2.5" />
                  </span>
                </div>
                <div className="mt-1 flex items-end justify-between">
                  <div>
                    <div className="text-xl font-bold" style={{ color: colors.primaryText }}>
                      18°
                    </div>
                    <div className="text-[10px]" style={{ color: colors.primaryText }}>
                      어제보다 2°C 높아요.
                    </div>
                  </div>
                  <div className="text-right text-[10px]">
                    <div style={{ color: colors.secondaryText }}>미세먼지</div>
                    <div className="font-semibold" style={{ color: colors.primaryText }}>
                      나쁨
                    </div>
                  </div>
                </div>
              </div>

              <div className="rounded-xl p-3" style={{ backgroundColor: tint(colors.primaryText, 6) }}>
                <div className="grid grid-cols-4 gap-y-3">
                  {['선물하기', '받은선물', '이모티콘', '톡딜', '라이브쇼핑', '메이커스', '캘린더', '예약하기'].map(
                    (label) => (
                      <div key={label} className="flex flex-col items-center gap-1">
                        <span
                          className="flex h-8 w-8 items-center justify-center rounded-xl"
                          style={{ backgroundColor: tint(colors.primaryText, 8), color: colors.primaryText }}
                        >
                          <Grid className="h-4 w-4" />
                        </span>
                        <span className="text-[9px]" style={{ color: colors.primaryText }}>
                          {label}
                        </span>
                      </div>
                    ),
                  )}
                </div>
                {/* Pagination dots: focused = title color, default = tab text / feature browse color */}
                <div className="mt-2.5 flex justify-center gap-1">
                  {[0, 1, 2].map((i) => (
                    <span
                      key={i}
                      className="h-1.5 w-1.5 rounded-full"
                      style={{
                        backgroundColor: i === 0 ? colors.primaryText : tint(colors.primaryText, 25),
                      }}
                    />
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-1.5 text-[12px] font-bold" style={{ color: colors.primaryText }}>
                  카카오 나우
                </div>
                <div
                  className="flex items-center gap-2.5 rounded-xl p-2.5"
                  style={{ backgroundColor: tint(colors.primaryText, 6) }}
                >
                  <span className="h-10 w-10 shrink-0 rounded-lg" style={{ backgroundColor: tint(colors.primaryText, 12) }} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[11px] font-semibold" style={{ color: colors.primaryText }}>
                      겨울 컬렉션 바로가기
                    </div>
                    <span
                      className="mt-0.5 inline-block rounded px-1 text-[8px] font-bold"
                      style={{ backgroundColor: colors.secondaryText, color: colors.mainBg }}
                    >
                      AD
                    </span>
                  </div>
                </div>
              </div>
            </div>
            {renderTabBar(4)}
          </div>
        )}

        {screen === 'banners' && (
          <div className="relative flex min-h-0 flex-1 flex-col">
            <div className="flex h-11 shrink-0 items-center justify-between px-4">
              <span className="text-base font-bold" style={{ color: colors.headerText }}>
                채팅
              </span>
              <div className="flex items-center gap-3" style={{ color: colors.headerIcon }}>
                <Search className="h-4 w-4" />
                <Settings className="h-4 w-4" />
              </div>
            </div>
            {renderChips(
              [
                '전체',
                { label: '안읽음', badge: '5' },
                { label: '가족', badge: '1' },
                '통화',
              ],
              0,
            )}
            <div className="min-h-0 flex-1 overflow-hidden">
              {['디자인 팀 방', '원이', '안드로이드 빌드 채널'].map((name) => (
                <div key={name} className="flex items-center gap-3 px-4 py-2.5">
                  {renderAvatar(name, 'h-9 w-9', 'rounded-[14px]', `${name} 프로필`)}
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px] font-semibold" style={{ color: colors.primaryText }}>
                      {name}
                    </div>
                    <div className="truncate text-[11px]" style={{ color: colors.secondaryText }}>
                      새 메시지가 도착했어요
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Message notification bar (top, using actual BackgroundStyle-MessageNotificationBar colors) */}
            <div className="absolute inset-x-0 top-0 z-10">{renderInAppPushBanner(false)}</div>

            {/* Direct share (전달 완료) bar */}
            <div
              className="absolute right-2 bottom-[118px] left-2 flex items-center justify-between rounded-xl px-3 py-2 shadow-md"
              style={{ backgroundColor: colors.primaryText }}
            >
              <div className="min-w-0">
                <div className="truncate text-[11px] font-semibold" style={{ color: colors.mainBg }}>
                  원이
                </div>
                <div className="truncate text-[10px]" style={{ color: colors.mainBg, opacity: 0.85 }}>
                  전달 완료했어요
                </div>
              </div>
              <span className="shrink-0 text-[11px] font-bold" style={{ color: colors.tabIconSelected }}>
                채팅방 가기
              </span>
            </div>

            {/* Bottom (AD) banner above the tab bar */}
            <div className="flex shrink-0 items-center gap-2.5 px-3 py-2" style={{ backgroundColor: darkSurface }}>
              <span className="h-9 w-9 shrink-0 rounded-lg bg-white/20" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[11px] font-semibold text-white">오늘의 카카오가 궁금하다면?</div>
                <div className="truncate text-[10px] text-white/75">카카오소식 보러가기</div>
              </div>
              <span
                className="shrink-0 rounded px-1 text-[8px] font-bold"
                style={{ backgroundColor: colors.secondaryText, color: colors.mainBg }}
              >
                AD
              </span>
            </div>
            {renderTabBar(1, { banner: '새 커뮤니티 소식' })}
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
        </div>

        {/* Home indicator */}
        <div
          className="flex h-4 shrink-0 items-center justify-center"
          style={{
            backgroundColor:
              isChatScreen
                ? (glass ? colors.chatBg : colors.inputBarBg)
                : screen === 'passcode'
                  ? colors.passcodeKeypadBg
                  : screen === 'themes'
                    ? colors.mainBg
                    : screen === 'shortform'
                      ? SHORT_FORM_TAB_BAR
                      : colors.tabBarBg,
          }}
        >
          <div className="h-1 w-24 rounded-full bg-slate-400/50" />
        </div>
      </div>
    </div>
  );
}

function GlassSwitch({ fullscreen = false }: { fullscreen?: boolean }) {
  const enabled = useStudioStore(s => s.showLiquidGlass);
  const toggle = useStudioStore(s => s.toggleLiquidGlass);
  return (
    <button
      type="button"
      role="switch"
      aria-label="iOS 26 리퀴드 글래스 미리보기"
      aria-checked={enabled}
      title="대화방 상단과 입력창의 미리보기만 바뀝니다. 테마 파일과 대비 검사는 그대로 유지됩니다."
      onClick={toggle}
      className={`inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-semibold whitespace-nowrap max-[360px]:flex-col max-[360px]:gap-0.5 max-[360px]:px-1 ${
        fullscreen ? 'bg-white/10 text-white hover:bg-white/20' : 'border border-border bg-surface text-text-primary hover:bg-canvas'
      }`}
    >
      리퀴드 글래스
      <span
        aria-hidden="true"
        className={`inline-flex h-6 w-12 items-center justify-between rounded-full px-1 text-[10px] font-bold ${
          enabled ? 'bg-accent text-accent-foreground' : 'flex-row-reverse bg-canvas text-text-secondary ring-1 ring-inset ring-border-strong'
        }`}
      >
        {enabled ? '켬' : '끔'}
        <span className="size-4 rounded-full bg-current" />
      </span>
    </button>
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
    showUnsupportedOverlay,
    showLiquidGlass,
    showInAppPush,
    lastGallerySlug,
    setMode,
    setPreviewScreen,
    setPreviewPlatform,
    togglePressedState,
    toggleNinePatchOverlay,
    toggleContrastOverlay,
    toggleUnsupportedOverlay,
    toggleInAppPush,
  } = useStudioStore();

  const [fullscreenOpen, setFullscreenOpen] = useState(false);
  const [immersiveHudHidden, setImmersiveHudHidden] = useState(false);
  const [stageSize, setStageSize] = useState({ width: 0, height: 0 });
  const selectedScreen = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    selectedScreen.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [previewScreen]);

  const fullscreenStageRef = useRef<HTMLDivElement | null>(null);
  const openTriggerRef = useRef<HTMLButtonElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);

  // Measure fullscreen stage cleanly with ResizeObserver so 100% of PhoneMockup fits any iPhone viewport
  useEffect(() => {
    if (!fullscreenOpen) return;
    const node = fullscreenStageRef.current;
    if (!node) return;

    const update = () => {
      const rect = node.getBoundingClientRect();
      setStageSize({ width: rect.width, height: rect.height });
    };
    update();

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(update);
      ro.observe(node);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [fullscreenOpen, immersiveHudHidden]);

  // Focus entry/return & keyboard navigation (Esc to close, ArrowLeft/Right to switch screens)
  useEffect(() => {
    if (!fullscreenOpen) return;
    const raf = requestAnimationFrame(() => closeButtonRef.current?.focus());

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setFullscreenOpen(false);
        return;
      }
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        const idx = SCREEN_TABS.findIndex((t) => t.id === previewScreen);
        if (idx < 0) return;
        const delta = e.key === 'ArrowRight' ? 1 : -1;
        const next = SCREEN_TABS[(idx + delta + SCREEN_TABS.length) % SCREEN_TABS.length];
        setPreviewScreen(next.id);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKeyDown);
      openTriggerRef.current?.focus();
    };
  }, [fullscreenOpen, previewScreen, setPreviewScreen]);

  const showBothInFullscreen = previewPlatform === 'both';
  const canPreviewGlass = previewScreen === 'chatroom' && previewPlatform !== 'android';
  const [frameW, frameH] = [294, 584];
  const fsContentW = showBothInFullscreen ? frameW * 2 + 24 : frameW;
  const fsContentH = showBothInFullscreen ? frameH + 32 : frameH;
  const fsScale = computePreviewFitScale({
    availW: stageSize.width,
    availH: stageSize.height,
    contentW: fsContentW,
    contentH: fsContentH,
    padding: immersiveHudHidden ? 8 : 12,
    minScale: 0.42,
    maxScale: 1.32,
  });

  const activeScreenLabel =
    SCREEN_TABS.find((t) => t.id === previewScreen)?.label ?? previewScreen;

  return (
    <section
      aria-label="실시간 테마 미리보기"
      className="flex min-h-0 flex-1 flex-col overflow-hidden"
    >
      {/* Preview control strip — compact 2-row swipeable rails on phone & tablet, wrapping on wide desktop */}
      <div inert={fullscreenOpen} className="preview-controls grid grid-cols-[auto_minmax(0,1fr)] items-start gap-1.5 border-b border-border bg-surface px-3 py-2 sm:px-4 xl:gap-2 xl:py-2.5">
        {/* Back to Gallery (pinned) + Screen tabs */}
        <div className="col-span-2 flex min-w-0 items-center gap-1.5">
          {lastGallerySlug && (
            <button
              type="button"
              onClick={() => runViewTransition(() => setMode('gallery'), 'to-gallery')}
              className="inline-flex min-h-[38px] shrink-0 items-center gap-0.5 rounded-xl border border-border bg-canvas px-2.5 py-1.5 text-xs font-bold text-text-primary transition-colors hover:bg-surface sm:min-h-0 sm:rounded-lg sm:px-2"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              <span><RhythmText text="갤러리" /></span>
            </button>
          )}
          <div
            role="group"
            aria-label="미리보기 화면 선택"
            className="no-scrollbar flex min-w-0 flex-1 flex-nowrap items-center gap-1 overflow-x-auto xl:flex-wrap"
          >
            {SCREEN_TABS.map((tab) => {
              const selected = previewScreen === tab.id;
              return (
                <button
                  key={tab.id}
                  ref={selected ? selectedScreen : undefined}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setPreviewScreen(tab.id)}
                  className={`min-h-[38px] shrink-0 rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors sm:min-h-0 sm:rounded-lg sm:px-2.5 ${
                    selected
                      ? 'bg-accent text-accent-foreground shadow-xs'
                      : 'text-text-secondary hover:bg-canvas hover:text-text-primary'
                  }`}
                >
                  <RhythmText text={tab.label} />
                </button>
              );
            })}
          </div>
        </div>

        {/* Fullscreen CTA + Platform & visual overlays */}
        {canPreviewGlass && <GlassSwitch />}
        <div className={`no-scrollbar flex min-w-0 flex-nowrap items-center gap-1.5 overflow-x-auto xl:flex-wrap xl:gap-2 ${canPreviewGlass ? '' : 'col-span-2'}`}>
          <button
            ref={openTriggerRef}
            type="button"
            aria-expanded={fullscreenOpen}
            aria-label="미리보기 전체보기"
            onClick={() => {
              setImmersiveHudHidden(false);
              setFullscreenOpen(true);
            }}
            className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-xl bg-accent px-3 py-1.5 text-xs font-bold text-accent-foreground shadow-xs hover:bg-black sm:min-h-0 sm:rounded-lg sm:px-2.5"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            <span className={canPreviewGlass ? 'hidden sm:inline' : undefined}><RhythmText text="전체보기" /></span>
          </button>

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
                  className={`min-h-[34px] shrink-0 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors max-[360px]:px-1 sm:min-h-0 sm:rounded-md sm:px-2 ${
                    active ? 'bg-surface text-text-primary shadow-xs' : 'text-text-secondary hover:text-text-primary'
                  }`}
                >
                  <RhythmText text={p.label} />
                </button>
              );
            })}
          </div>

          <button
            type="button"
            aria-pressed={showInAppPush}
            onClick={toggleInAppPush}
            title="상단 앱 내 메시지 푸시 배너의 배경·글자 대비를 미리 확인합니다"
            className={`inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-xl border px-2.5 py-1 text-xs font-medium transition-colors sm:min-h-0 sm:rounded-lg sm:px-2 ${
              showInAppPush
                ? 'border-amber-500 bg-amber-50 text-amber-900'
                : 'border-border bg-surface text-text-secondary hover:bg-canvas'
            }`}
          >
            <Bell className="h-3.5 w-3.5" />
            <span><RhythmText text="앱내 푸시" /></span>
          </button>

          <button
            type="button"
            aria-pressed={showPressedState}
            onClick={togglePressedState}
            className={`inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-xl border px-2.5 py-1 text-xs font-medium transition-colors sm:min-h-0 sm:rounded-lg sm:px-2 ${
              showPressedState
                ? 'border-amber-500 bg-amber-50 text-amber-900'
                : 'border-border bg-surface text-text-secondary hover:bg-canvas'
            }`}
          >
            <span>{showPressedState ? '✓' : ''}</span>
            <span><RhythmText text="선택 상태" /></span>
          </button>

          <button
            type="button"
            aria-pressed={showNinePatchOverlay}
            onClick={toggleNinePatchOverlay}
            className={`inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-xl border px-2.5 py-1 text-xs font-medium transition-colors sm:min-h-0 sm:rounded-lg sm:px-2 ${
              showNinePatchOverlay
                ? 'border-cyan-600 bg-cyan-50 text-cyan-900'
                : 'border-border bg-surface text-text-secondary hover:bg-canvas'
            }`}
          >
            <Grid className="h-3.5 w-3.5" />
            <span><RhythmText text="인셋·9-Patch" /></span>
          </button>

          <button
            type="button"
            aria-pressed={showContrastOverlay}
            onClick={toggleContrastOverlay}
            className={`inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-xl border px-2.5 py-1 text-xs font-medium transition-colors sm:min-h-0 sm:rounded-lg sm:px-2 ${
              showContrastOverlay
                ? 'border-emerald-600 bg-emerald-50 text-emerald-900'
                : 'border-border bg-surface text-text-secondary hover:bg-canvas'
            }`}
          >
            <Eye className="h-3.5 w-3.5" />
            <span><RhythmText text="대비 수치" /></span>
          </button>

          <button
            type="button"
            aria-pressed={showUnsupportedOverlay}
            onClick={toggleUnsupportedOverlay}
            title="테마로 바꿀 수 없는 영역을 빗금으로 표시합니다"
            className={`inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-xl border px-2.5 py-1 text-xs font-medium transition-colors sm:min-h-0 sm:rounded-lg sm:px-2 ${
              showUnsupportedOverlay
                ? 'border-rose-600 bg-rose-50 text-rose-900'
                : 'border-border bg-surface text-text-secondary hover:bg-canvas'
            }`}
          >
            <Ban className="h-3.5 w-3.5" />
            <span><RhythmText text="미지원 영역" /></span>
          </button>
        </div>
      </div>

      {/* Preview stage */}
      <div className="stage-grid flex flex-1 items-start justify-center overflow-auto px-3 py-4 sm:items-center-safe sm:p-6">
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
              showUnsupported={showUnsupportedOverlay}
              liquidGlass={showLiquidGlass}
              showInAppPush={showInAppPush}
              isPrimary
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
              showUnsupported={showUnsupportedOverlay}
              liquidGlass={showLiquidGlass}
              showInAppPush={showInAppPush}
              isPrimary={previewPlatform === 'android'}
            />
          )}
        </div>
      </div>

      {/* Fullscreen Auto-Fit Preview Overlay (zero top/bottom Studio chrome clipping on iPhone) */}
      {fullscreenOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="테마 미리보기 전체보기"
          className="fixed inset-0 z-50 flex flex-col bg-slate-950 text-white"
        >
          {/* Minimal Top HUD */}
          <div className="safe-top flex shrink-0 items-center justify-between gap-2 px-3 py-2">
            {!immersiveHudHidden ? (
              <div className="flex min-w-0 items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur-md">
                <span className="truncate">{project.meta.name}</span>
                <span className="text-white/50">·</span>
                <span className="shrink-0 text-amber-300">{activeScreenLabel}</span>
              </div>
            ) : (
              <div />
            )}

            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                aria-pressed={immersiveHudHidden}
                onClick={() => setImmersiveHudHidden((v) => !v)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-white/12 px-3.5 text-xs font-semibold text-white backdrop-blur-md hover:bg-white/20"
              >
                {immersiveHudHidden ? (
                  <>
                    <Eye className="h-3.5 w-3.5" />
                    <span>컨트롤 보기</span>
                  </>
                ) : (
                  <>
                    <EyeOff className="h-3.5 w-3.5" />
                    <span>화면만 보기</span>
                  </>
                )}
              </button>
              <button
                ref={closeButtonRef}
                type="button"
                aria-label="전체보기 닫기"
                onClick={() => setFullscreenOpen(false)}
                className="inline-flex min-h-[40px] items-center gap-1 rounded-full bg-white px-3.5 text-xs font-bold text-slate-950 shadow-sm hover:bg-slate-200"
              >
                <X className="h-4 w-4" />
                <span>닫기</span>
              </button>
            </div>
          </div>

          {/* Auto-Fit Center Stage — 100% of phone frame fits without scrolling */}
          <div
            ref={fullscreenStageRef}
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                setImmersiveHudHidden((v) => !v);
              }
            }}
            className="flex min-h-0 flex-1 items-center justify-center overflow-hidden px-2"
          >
            <div
              style={{
                width: `${Math.round(fsContentW * fsScale)}px`,
                height: `${Math.round(fsContentH * fsScale)}px`,
              }}
              className="relative shrink-0"
            >
              <div
                style={{
                  width: `${fsContentW}px`,
                  height: `${fsContentH}px`,
                  transform: `scale(${fsScale})`,
                  transformOrigin: 'top left',
                }}
                className="flex items-start justify-center gap-6"
              >
                {(previewPlatform === 'ios' || previewPlatform === 'both') && (
                  <PhoneMockup
                    project={project}
                    os="ios"
                    screen={previewScreen}
                    pressed={showPressedState}
                    showNinePatch={showNinePatchOverlay}
                    showContrast={showContrastOverlay}
                    showUnsupported={showUnsupportedOverlay}
                    liquidGlass={showLiquidGlass}
                    showInAppPush={showInAppPush}
                    hideLabel={!showBothInFullscreen}
                    fixedFullSize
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
                    showUnsupported={showUnsupportedOverlay}
                    liquidGlass={showLiquidGlass}
                    showInAppPush={showInAppPush}
                    hideLabel={!showBothInFullscreen}
                    fixedFullSize
                  />
                )}
              </div>
            </div>
          </div>

          {/* Compact Bottom Floating Control Pill (hidden in immersive mode) */}
          {!immersiveHudHidden && (
            <div className="safe-bottom shrink-0 px-3 pt-1 pb-2">
              <div className="mx-auto grid max-w-3xl grid-cols-[auto_minmax(0,1fr)] items-center gap-1.5 rounded-2xl border border-white/15 bg-white/10 p-2 backdrop-blur-md sm:flex sm:justify-between">
                <div
                  role="tablist"
                  aria-label="전체보기 화면 전환"
                  className="no-scrollbar col-span-2 flex flex-nowrap gap-1 overflow-x-auto"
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
                        className={`inline-flex min-h-[38px] shrink-0 items-center gap-1 rounded-xl px-3 text-xs font-bold transition-colors ${
                          selected
                            ? 'bg-amber-300 text-slate-950'
                            : 'bg-white/10 text-white/90 hover:bg-white/20'
                        }`}
                      >
                        {selected && <span aria-hidden="true">✓</span>}
                        <span>{tab.label}</span>
                      </button>
                    );
                  })}
                </div>

                {canPreviewGlass && <GlassSwitch fullscreen />}
                <div className={`no-scrollbar flex min-w-0 flex-nowrap items-center gap-1.5 overflow-x-auto ${canPreviewGlass ? '' : 'col-span-2'}`}>
                  <div
                    role="group"
                    aria-label="전체보기 플랫폼 선택"
                    className="flex shrink-0 rounded-xl bg-black/35 p-0.5"
                  >
                    {PLATFORM_MODES.map((p) => {
                      const active = previewPlatform === p.id;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setPreviewPlatform(p.id)}
                          className={`min-h-11 min-w-11 shrink-0 rounded-lg px-2.5 text-xs font-semibold transition-colors max-[360px]:px-1 ${
                            active ? 'bg-white text-slate-950' : 'text-white/80 hover:text-white'
                          }`}
                        >
                          {p.label}
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    aria-pressed={showInAppPush}
                    onClick={toggleInAppPush}
                    className={`inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-xl px-2.5 text-xs font-semibold transition-colors ${
                      showInAppPush
                        ? 'bg-amber-300 text-slate-950'
                        : 'bg-white/10 text-white/90 hover:bg-white/20'
                    }`}
                  >
                    <Bell className="h-3.5 w-3.5" />
                    <span>앱내 푸시</span>
                  </button>

                  <button
                    type="button"
                    aria-pressed={showPressedState}
                    onClick={togglePressedState}
                    className={`inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-xl px-2.5 text-xs font-semibold transition-colors ${
                      showPressedState
                        ? 'bg-amber-300 text-slate-950'
                        : 'bg-white/10 text-white/90 hover:bg-white/20'
                    }`}
                  >
                    {showPressedState && <span aria-hidden="true">✓</span>}
                    <span>선택 상태</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
