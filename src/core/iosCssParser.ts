import { resolveBubbleCap, type BubbleImageMetrics, type BubbleSlot } from './bubbleImage';
import { getContrastRatio, isValidCssHex, normalizeHex } from './colorUtils';
import { cloneThemeProject, THEME_PRESETS } from './presets';
import type { ThemeProject } from './types';

export interface CssDeclaration {
  property: string;
  value: string;
  line: number;
  column: number;
}

export interface CssRuleBlock {
  selector: string;
  line: number;
  column: number;
  declarations: CssDeclaration[];
}

export interface CssSyntaxError {
  message: string;
  line: number;
  column: number;
}

export interface ParsedKakaoCss {
  blocks: CssRuleBlock[];
  errors: CssSyntaxError[];
  manifest: Record<string, string>;
  referencedImages: Array<{ fileName: string; selector: string; line: number }>;
}

function unquote(raw: string): string {
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith("'") && trimmed.endsWith("'")) ||
    (trimmed.startsWith('"') && trimmed.endsWith('"'))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

/**
 * Lightweight line/column-tracking parser tailored for KakaoTalkTheme.css.
 */
export function parseKakaoCss(input: string): ParsedKakaoCss {
  const blocks: CssRuleBlock[] = [];
  const errors: CssSyntaxError[] = [];
  const manifest: Record<string, string> = {};
  const referencedImages: Array<{ fileName: string; selector: string; line: number }> = [];

  let i = 0;
  let line = 1;
  let col = 1;
  const len = input.length;

  const advance = () => {
    const ch = input[i++];
    if (ch === '\n') {
      line += 1;
      col = 1;
    } else {
      col += 1;
    }
    return ch;
  };

  const skipWhitespaceAndComments = () => {
    while (i < len) {
      const ch = input[i];
      if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') {
        advance();
        continue;
      }
      if (ch === '/' && input[i + 1] === '*') {
        const startLine = line;
        const startCol = col;
        advance();
        advance();
        let closed = false;
        while (i < len) {
          if (input[i] === '*' && input[i + 1] === '/') {
            advance();
            advance();
            closed = true;
            break;
          }
          advance();
        }
        if (!closed) {
          errors.push({
            message: '닫히지 않은 주석(/* ... */)이 있습니다.',
            line: startLine,
            column: startCol,
          });
        }
        continue;
      }
      break;
    }
  };

  while (i < len) {
    skipWhitespaceAndComments();
    if (i >= len) break;

    const selLine = line;
    const selCol = col;
    let selector = '';

    while (i < len && input[i] !== '{' && input[i] !== '}') {
      selector += advance();
    }

    selector = selector.trim();

    if (i >= len) {
      if (selector.length > 0) {
        errors.push({
          message: `셀렉터 '${selector}' 뒤에 여는 중괄호 '{'가 없습니다.`,
          line: selLine,
          column: selCol,
        });
      }
      break;
    }

    if (input[i] === '}') {
      errors.push({
        message: "여는 중괄호 없이 닫는 중괄호 '}'가 나타났습니다.",
        line,
        column: col,
      });
      advance();
      continue;
    }

    // Consume '{'
    advance();

    const declarations: CssDeclaration[] = [];
    let blockClosed = false;

    while (i < len) {
      skipWhitespaceAndComments();
      if (i >= len) {
        break;
      }
      if (input[i] === '}') {
        advance();
        blockClosed = true;
        break;
      }

      const declLine = line;
      const declCol = col;
      let property = '';
      while (i < len && input[i] !== ':' && input[i] !== ';' && input[i] !== '}') {
        property += advance();
      }
      property = property.trim();

      if (i >= len || input[i] === '}') {
        if (property) {
          errors.push({
            message: `'${property}' 선언에 콜론(':')과 값이 없습니다.`,
            line: declLine,
            column: declCol,
          });
        }
        continue;
      }

      if (input[i] === ';') {
        advance();
        if (property) {
          errors.push({
            message: `'${property}' 선언에 콜론(':')이 누락되었습니다.`,
            line: declLine,
            column: declCol,
          });
        }
        continue;
      }

      // Consume ':'
      advance();

      let value = '';
      let quote: "'" | '"' | null = null;
      while (i < len) {
        const ch = input[i];
        if (quote) {
          if (ch === '\\' && i + 1 < len) {
            value += advance();
            value += advance();
            continue;
          }
          if (ch === quote) {
            quote = null;
            value += advance();
            continue;
          }
          if (ch === '\n') {
            errors.push({
              message: `'${property}' 값의 문자열 따옴표(${quote})가 닫히지 않았습니다.`,
              line: declLine,
              column: declCol,
            });
            quote = null;
          }
          value += advance();
        } else {
          if (ch === "'" || ch === '"') {
            quote = ch;
            value += advance();
            continue;
          }
          if (ch === ';') {
            advance();
            break;
          }
          if (ch === '}') {
            errors.push({
              message: `'${property}' 선언 끝에 세미콜론(';')이 누락되었습니다.`,
              line: declLine,
              column: declCol,
            });
            break;
          }
          if (ch === '/' && input[i + 1] === '*') {
            skipWhitespaceAndComments();
            continue;
          }
          value += advance();
        }
      }

      const cleanedValue = value.trim();
      if (!property) {
        errors.push({
          message: '속성 이름이 비어 있습니다.',
          line: declLine,
          column: declCol,
        });
        continue;
      }

      declarations.push({
        property,
        value: cleanedValue,
        line: declLine,
        column: declCol,
      });

      if (selector === 'ManifestStyle') {
        manifest[property] = unquote(cleanedValue);
      }

      // Detect referenced PNG image names
      const imgRegex = /['"]([^'"\r\n]+\.png)['"]|[(\s]([^'"\s()]+\.png)(?=[)\s])/gi;
      const padded = ` ${cleanedValue} `;
      let match: RegExpExecArray | null;
      while ((match = imgRegex.exec(padded)) !== null) {
        referencedImages.push({
          fileName: match[1] ?? match[2],
          selector,
          line: declLine,
        });
      }
    }

    if (!blockClosed) {
      errors.push({
        message: `'${selector}' 블록이 닫히지 않았습니다('}' 누락).`,
        line: selLine,
        column: selCol,
      });
    }

    blocks.push({
      selector,
      line: selLine,
      column: selCol,
      declarations,
    });
  }

  return { blocks, errors, manifest, referencedImages };
}

export function iosImageBase(name: string): string {
  return name.replace(/(@[23]x)?\.png$/i, '');
}

/** Use the declared wallpaper even if the archive also contains unused default artwork. */
export function chatBackgroundImage(css: ParsedKakaoCss) {
  const decl = css.blocks.find(b => b.selector === 'BackgroundStyle-ChatRoom')
    ?.declarations.find(d => d.property === '-ios-background-image');
  if (!decl || /^none$/i.test(decl.value)) return;
  const name = unquote(decl.value.replace(/^url\((.*)\)$/i, '$1'));
  return { base: iosImageBase(name), line: decl.line };
}

function escapeCssSingleQuote(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

const formatPt = (n: number) => String(Math.round(n * 100) / 100);

const BUBBLE_IMAGE_DECLS: Array<{
  selector: string;
  imageProp: string;
  insetsProp: string;
  slot: BubbleSlot;
}> = [
  { selector: 'MessageCellStyle-Send', imageProp: '-ios-background-image', insetsProp: '-ios-title-edgeinsets', slot: 'sendBubble1' },
  { selector: 'MessageCellStyle-Send', imageProp: '-ios-group-background-image', insetsProp: '-ios-group-title-edgeinsets', slot: 'sendBubble2' },
  { selector: 'MessageCellStyle-Receive', imageProp: '-ios-background-image', insetsProp: '-ios-title-edgeinsets', slot: 'receiveBubble1' },
  { selector: 'MessageCellStyle-Receive', imageProp: '-ios-group-background-image', insetsProp: '-ios-group-title-edgeinsets', slot: 'receiveBubble2' },
];

/**
 * Reads each bubble's stretch point (`'x.png' <x>px <y>px`) and text edge insets
 * (top, left, bottom, right) from KakaoTalkTheme.css, in 1x pt.
 * Tolerates a missing unit (`44x`) as seen in hand-written themes.
 */
export function extractIosBubbleImageMetrics(
  cssText: string,
): Partial<Record<BubbleSlot, BubbleImageMetrics>> {
  const parsed = parseKakaoCss(cssText);
  const result: Partial<Record<BubbleSlot, BubbleImageMetrics>> = {};
  const numbersIn = (text: string) =>
    Array.from(text.matchAll(/-?\d+(?:\.\d+)?/g)).map((m) => Number(m[0]));

  for (const { selector, imageProp, insetsProp, slot } of BUBBLE_IMAGE_DECLS) {
    const block = parsed.blocks.find((b) => b.selector === selector);
    if (!block) continue;
    const metrics: BubbleImageMetrics = {};
    const imageDecl = block.declarations.find((d) => d.property === imageProp);
    if (imageDecl) {
      const imgMatch = /['"][^'"]+\.png['"]/i.exec(imageDecl.value);
      const trailing = imgMatch
        ? imageDecl.value.slice(imgMatch.index + imgMatch[0].length)
        : imageDecl.value;
      const nums = numbersIn(trailing);
      if (nums.length >= 2 && nums[0] > 0 && nums[1] > 0) metrics.cap = { x: nums[0], y: nums[1] };
    }
    const insetsDecl = block.declarations.find((d) => d.property === insetsProp);
    if (insetsDecl) {
      const nums = numbersIn(insetsDecl.value);
      if (nums.length >= 4) {
        metrics.textInsets = { top: nums[0], left: nums[1], bottom: nums[2], right: nums[3] };
      }
    }
    if (metrics.cap || metrics.textInsets) result[slot] = metrics;
  }
  return result;
}

/**
 * Generates KakaoTalkTheme.css from a Unified ThemeProject IR.
 */
export function generateIosCss(theme: ThemeProject): string {
  const { meta, colors, bubbles, assets } = theme;
  // iOS -ios-background-image uses 2 cap-inset coordinates: <leftCapWidth>px <topCapHeight>px (1x pt)
  const capFor = (slot: BubbleSlot) => {
    const cap = resolveBubbleCap(assets[slot]);
    return `${formatPt(cap.x)}px ${formatPt(cap.y)}px`;
  };
  // Include 5pt outer bubble image margin into title edgeinsets so text sits safely inside the bubble body
  const padTop = Math.max(9, bubbles.insets.top + 1);
  const padBottom = Math.max(9, bubbles.insets.bottom + 1);
  const padHoriz = Math.max(15, Math.max(bubbles.insets.left, bubbles.insets.right) + 4);
  const edgeInsetsText = `${padTop}px ${padHoriz}px ${padBottom}px ${padHoriz}px`;
  const groupEdgeInsetsText = `${padTop}px ${Math.max(13, padHoriz - 1)}px ${padBottom}px ${Math.max(13, padHoriz - 1)}px`;
  // Imported bubble images keep their own text insets so decorated bubbles (characters) stay intact
  const insetsFor = (slot: BubbleSlot, fallback: string) => {
    const own = assets[slot]?.bubbleTextInsets;
    return own
      ? `${formatPt(own.top)}px ${formatPt(own.left)}px ${formatPt(own.bottom)}px ${formatPt(own.right)}px`
      : fallback;
  };

  const defaultProfileBlock = assets.defaultProfile
    ? `\nDefaultProfileStyle {\n    -ios-profile-images: 'profileImg01.png';\n}\n`
    : '';
  const mainBgImageDecl = assets.mainBgImage
    ? `\n    -ios-background-image: 'mainBgImage.png';`
    : '';
  const tabBarBgImageDecl = assets.tabBarBgImage
    ? `\n    -ios-background-image: 'maintabBgImage.png';`
    : '';
  const chatBgImageDecl = assets.chatBgImage
    ? `\n    -ios-background-image: 'chatroomBgImage.png';`
    : '';
  const passcodeBgImageDecl = assets.passcodeBgImage
    ? `\n    -ios-background-image: 'passcodeBgImage.png';`
    : '';
  const passcodeKeypadHighlightDecl = assets.passcodeKeypadPressed
    ? `\n    -ios-keypad-number-highlighted-image: 'passcodeKeypadPressed.png';`
    : '';

  return `/*
 * Generated by KakaoTalk Theme Studio (GitHub Pages)
 * Profile: KakaoTalk iOS .ktheme (v11+ compatible)
 */

ManifestStyle {
    -kakaotalk-theme-name: '${escapeCssSingleQuote(meta.name)}';
    -kakaotalk-theme-version: '${escapeCssSingleQuote(meta.version)}';
    -kakaotalk-theme-url: '${escapeCssSingleQuote(meta.url)}';
    -kakaotalk-author-name: '${escapeCssSingleQuote(meta.author)}';
    -kakaotalk-theme-id: '${escapeCssSingleQuote(meta.themeId)}';
    -kakaotalk-theme-style: '${meta.styleMode}';
}
${defaultProfileBlock}
HeaderStyle-Main {
    background-color: ${normalizeHex(colors.headerBg)};
    -ios-text-color: ${normalizeHex(colors.headerText)};
    -ios-title-color: ${normalizeHex(colors.headerText)};
    -ios-tab-text-color: ${normalizeHex(colors.headerText)};
    -ios-tab-highlighted-text-color: ${normalizeHex(colors.headerText)};
    -ios-icon-color: ${normalizeHex(colors.headerIcon)};
}

MainViewStyle-Primary {
    background-color: ${normalizeHex(colors.mainBg)};
    -ios-background-color: ${normalizeHex(colors.mainBg)};${mainBgImageDecl}
    -ios-text-color: ${normalizeHex(colors.primaryText)};
    -ios-highlighted-text-color: ${normalizeHex(colors.primaryText)};
    -ios-description-text-color: ${normalizeHex(colors.secondaryText)};
    -ios-description-highlighted-text-color: ${normalizeHex(colors.secondaryText)};
    -ios-paragraph-text-color: ${normalizeHex(colors.secondaryText)};
    -ios-selected-background-color: ${normalizeHex(colors.pressedCellBg)};
    -ios-separator-color: ${normalizeHex(colors.divider)};
}

SectionTitleStyle-Main {
    border-color: ${normalizeHex(colors.divider)};
    -ios-text-color: ${normalizeHex(colors.sectionTitle)};
    -ios-text-alpha: 1.0;
}

FeatureStyle-Primary {
    -ios-text-color: ${normalizeHex(colors.primaryText)};
}

TabBarStyle-Main {
    background-color: ${normalizeHex(colors.tabBarBg)};${tabBarBgImageDecl}
    -ios-friends-normal-icon-image: 'maintabIcoFriends.png';
    -ios-friends-selected-icon-image: 'maintabIcoFriendsSelected.png';
    -ios-chats-normal-icon-image: 'maintabIcoChats.png';
    -ios-chats-selected-icon-image: 'maintabIcoChatsSelected.png';
    -ios-openchats-normal-icon-image: 'maintabIcoNow.png';
    -ios-openchats-selected-icon-image: 'maintabIcoNowSelected.png';
    -ios-shopping-normal-icon-image: 'maintabIcoShopping.png';
    -ios-shopping-selected-icon-image: 'maintabIcoShoppingSelected.png';
    -ios-more-normal-icon-image: 'maintabIcoMore.png';
    -ios-more-selected-icon-image: 'maintabIcoMoreSelected.png';
    -ios-badge-background-color: ${normalizeHex(colors.tabBadgeBg)};
    -ios-badge-text-color: ${normalizeHex(colors.tabBadgeText)};
}

BackgroundStyle-ChatRoom {
    background-color: ${normalizeHex(colors.chatBg)};${chatBgImageDecl}
}

BackgroundStyle-MessageNotificationBar {
    background-color: ${normalizeHex(colors.headerBg)};
}

LabelStyle-MessageNotificationBarName {
    -ios-text-color: ${normalizeHex(colors.headerText)};
}

LabelStyle-MessageNotificationBarMessage {
    -ios-text-color: ${normalizeHex(colors.headerText)};
}

MessageCellStyle-System {
    -ios-text-color: ${normalizeHex(colors.dateText)};
}

MessageCellStyle-Send {
    -ios-background-image: 'chatroomBubbleSend01.png' ${capFor('sendBubble1')};
    -ios-selected-background-image: 'chatroomBubbleSend01Selected.png' ${capFor('sendBubble1')};
    -ios-group-background-image: 'chatroomBubbleSend02.png' ${capFor('sendBubble2')};
    -ios-group-selected-background-image: 'chatroomBubbleSend02Selected.png' ${capFor('sendBubble2')};
    -ios-title-edgeinsets: ${insetsFor('sendBubble1', edgeInsetsText)};
    -ios-group-title-edgeinsets: ${insetsFor('sendBubble2', groupEdgeInsetsText)};
    -ios-text-color: ${normalizeHex(colors.sendBubbleText)};
    -ios-selected-text-color: ${normalizeHex(colors.sendBubbleText)};
    -ios-unread-text-color: ${normalizeHex(colors.unreadCountText)};
    -ios-date-text-color: ${normalizeHex(colors.dateText)};
}

MessageCellStyle-Receive {
    -ios-background-image: 'chatroomBubbleReceive01.png' ${capFor('receiveBubble1')};
    -ios-selected-background-image: 'chatroomBubbleReceive01Selected.png' ${capFor('receiveBubble1')};
    -ios-group-background-image: 'chatroomBubbleReceive02.png' ${capFor('receiveBubble2')};
    -ios-group-selected-background-image: 'chatroomBubbleReceive02Selected.png' ${capFor('receiveBubble2')};
    -ios-title-edgeinsets: ${insetsFor('receiveBubble1', edgeInsetsText)};
    -ios-group-title-edgeinsets: ${insetsFor('receiveBubble2', groupEdgeInsetsText)};
    -ios-text-color: ${normalizeHex(colors.receiveBubbleText)};
    -ios-selected-text-color: ${normalizeHex(colors.receiveBubbleText)};
    -ios-unread-text-color: ${normalizeHex(colors.unreadCountText)};
    -ios-date-text-color: ${normalizeHex(colors.dateText)};
}

InputBarStyle-Chat {
    background-color: ${normalizeHex(colors.inputBarBg)};
    -ios-send-normal-background-color: ${normalizeHex(colors.sendBubbleBg)};
    -ios-send-normal-foreground-color: ${normalizeHex(colors.sendBubbleText)};
    -ios-input-field-background-color: ${normalizeHex(colors.inputFieldBg)};
    -ios-input-field-text-color: ${normalizeHex(colors.inputText)};
    -ios-button-text-color: ${normalizeHex(colors.inputAccent)};
}

ButtonStyle-AddFriend {
    -ios-text-color: ${normalizeHex(colors.headerIcon)};
}

BackgroundStyle-Passcode {
    background-color: ${normalizeHex(colors.passcodeBg)};${passcodeBgImageDecl}
}

LabelStyle-PasscodeTitle {
    -ios-text-color: ${normalizeHex(colors.passcodeTitleText)};
}

PasscodeStyle {
    background-color: ${normalizeHex(colors.passcodeBg)};
    -ios-title-text-color: ${normalizeHex(colors.passcodeTitleText)};
    -ios-bullet-first-image: 'passcodeImgCode01.png';
    -ios-bullet-selected-first-image: 'passcodeImgCode01Selected.png';
    -ios-bullet-second-image: 'passcodeImgCode02.png';
    -ios-bullet-selected-second-image: 'passcodeImgCode02Selected.png';
    -ios-bullet-third-image: 'passcodeImgCode03.png';
    -ios-bullet-selected-third-image: 'passcodeImgCode03Selected.png';
    -ios-bullet-fourth-image: 'passcodeImgCode04.png';
    -ios-bullet-selected-fourth-image: 'passcodeImgCode04Selected.png';
    -ios-keypad-background-color: ${normalizeHex(colors.passcodeKeypadBg)};
    -ios-keypad-text-color: ${normalizeHex(colors.passcodeKeypadText)};
    -ios-keypad-text-normal-color: ${normalizeHex(colors.passcodeKeypadText)};${passcodeKeypadHighlightDecl}
}

BottomBannerStyle-${meta.styleMode === 'dark' ? 'Dark' : 'Light'} {
    background-color: ${normalizeHex(colors.headerBg)};
}
`;
}

/**
 * Best-effort reverse importer: maps a parsed KakaoTalkTheme.css back to a ThemeProject.
 */
export function extractThemeFromIosCss(input: string | ParsedKakaoCss): ThemeProject {
  const parsed = typeof input === 'string' ? parseKakaoCss(input) : input;
  const m = parsed.manifest;
  const isDark = m['-kakaotalk-theme-style'] === 'dark';
  const project = cloneThemeProject(
    isDark ? THEME_PRESETS[1].project : THEME_PRESETS[0].project,
  );

  if (m['-kakaotalk-theme-name']) project.meta.name = m['-kakaotalk-theme-name'];
  if (m['-kakaotalk-theme-version']) project.meta.version = m['-kakaotalk-theme-version'];
  if (m['-kakaotalk-author-name']) project.meta.author = m['-kakaotalk-author-name'];
  if (m['-kakaotalk-theme-url']) project.meta.url = m['-kakaotalk-theme-url'];
  if (m['-kakaotalk-theme-id'] || m['-kakaotalk-id']) {
    project.meta.themeId = m['-kakaotalk-theme-id'] || m['-kakaotalk-id'];
  }
  if (m['-kakaotalk-theme-style'] === 'dark' || m['-kakaotalk-theme-style'] === 'light') {
    project.meta.styleMode = m['-kakaotalk-theme-style'];
  }

  const getHex = (selector: string, props: string[]): string | null => {
    const block = parsed.blocks.find((b) => b.selector === selector);
    if (!block) return null;
    for (const p of props) {
      const decl = block.declarations.find((d) => d.property === p);
      if (decl && isValidCssHex(decl.value)) {
        return normalizeHex(decl.value);
      }
    }
    return null;
  };

  const applyColor = (
    key: keyof ThemeProject['colors'],
    selector: string,
    props: string[],
  ) => {
    const val = getHex(selector, props);
    if (val) project.colors[key] = val;
  };

  applyColor('headerBg', 'HeaderStyle-Main', ['background-color']);
  if (!getHex('HeaderStyle-Main', ['background-color'])) {
    applyColor('headerBg', 'BackgroundStyle-MessageNotificationBar', ['background-color']);
  }
  applyColor('headerText', 'HeaderStyle-Main', ['-ios-title-color', '-ios-text-color']);
  applyColor('headerIcon', 'HeaderStyle-Main', ['-ios-icon-color', '-ios-text-color']);

  applyColor('mainBg', 'MainViewStyle-Primary', ['background-color', '-ios-background-color']);
  applyColor('primaryText', 'MainViewStyle-Primary', ['-ios-text-color']);
  applyColor('secondaryText', 'MainViewStyle-Primary', [
    '-ios-description-text-color',
    '-ios-paragraph-text-color',
  ]);
  applyColor('pressedCellBg', 'MainViewStyle-Primary', ['-ios-selected-background-color']);
  applyColor('divider', 'MainViewStyle-Primary', ['-ios-separator-color']);
  applyColor('sectionTitle', 'SectionTitleStyle-Main', ['-ios-text-color']);

  applyColor('tabBarBg', 'TabBarStyle-Main', ['background-color']);
  applyColor('tabBadgeBg', 'TabBarStyle-Main', ['-ios-badge-background-color']);
  applyColor('tabBadgeText', 'TabBarStyle-Main', ['-ios-badge-text-color']);

  applyColor('chatBg', 'BackgroundStyle-ChatRoom', ['background-color']);
  applyColor('sendBubbleText', 'MessageCellStyle-Send', ['-ios-text-color']);
  applyColor('receiveBubbleText', 'MessageCellStyle-Receive', ['-ios-text-color']);
  applyColor('unreadCountText', 'MessageCellStyle-Send', ['-ios-unread-text-color']);
  applyColor('dateText', 'MessageCellStyle-Send', ['-ios-date-text-color']);

  applyColor('inputBarBg', 'InputBarStyle-Chat', ['background-color']);
  applyColor('sendBubbleBg', 'InputBarStyle-Chat', ['-ios-send-normal-background-color']);
  applyColor('inputFieldBg', 'InputBarStyle-Chat', ['-ios-input-field-background-color']);
  applyColor('inputText', 'InputBarStyle-Chat', ['-ios-input-field-text-color']);
  applyColor('inputAccent', 'InputBarStyle-Chat', ['-ios-button-text-color']);

  applyColor('passcodeBg', 'PasscodeStyle', ['background-color']);

  // Derive non-CSS iOS bitmap colors from parsed CSS palette when importing standalone .ktheme
  const inputAccent = getHex('InputBarStyle-Chat', ['-ios-button-text-color']);
  if (inputAccent) {
    // Input buttons may sit on a light field even when the bitmap tab bar is dark.
    const { headerBg, headerIcon, tabBarBg } = project.colors;
    const tabAccent = [inputAccent, headerIcon, headerBg].find(
      color => (getContrastRatio(color, tabBarBg) ?? 0) >= 3,
    ) ?? inputAccent;
    project.colors.tabIconSelected = tabAccent;
    project.colors.passcodeBulletFilled = project.colors.passcodeBg === tabBarBg ? tabAccent : inputAccent;
  }
  const inputFieldBg = getHex('InputBarStyle-Chat', ['-ios-input-field-background-color']);
  if (inputFieldBg && isDark) {
    project.colors.receiveBubbleBg = inputFieldBg;
  }

  applyColor('passcodeTitleText', 'PasscodeStyle', ['-ios-title-text-color']);
  applyColor('passcodeKeypadBg', 'PasscodeStyle', ['-ios-keypad-background-color']);
  applyColor('passcodeKeypadText', 'PasscodeStyle', ['-ios-keypad-text-color']);

  // Parse edge insets if present
  const sendBlock = parsed.blocks.find((b) => b.selector === 'MessageCellStyle-Send');
  const insetDecl = sendBlock?.declarations.find((d) => d.property === '-ios-title-edgeinsets');
  if (insetDecl) {
    const nums = insetDecl.value.match(/\d+/g)?.map(Number);
    if (nums && nums.length === 4) {
      // Guide: edge insets are in top, left, bottom, right order (1x pt)
      project.bubbles.insets = {
        top: nums[0],
        left: nums[1],
        bottom: nums[2],
        right: nums[3],
      };
    }
  }

  return project;
}
