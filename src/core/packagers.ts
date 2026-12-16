import JSZip from 'jszip';
import { prepareGlassBackdrop } from './glassBackdrop';
import {
  generateAndroidBuildWorkflowYaml,
  generateAndroidColorsXml,
  generateAndroidMainActivityJava,
  generateAndroidManifestXml,
  generateAndroidStringsXml,
  generateAppBuildGradle,
} from './androidParsers';
import {
  renderBubblePng,
  renderPasscodeBulletPng,
  renderTabIconPng,
  renderThemeIconPng,
} from './assetRenderer';
import {
  BUBBLE_IOS_BASE_NAMES,
  BUBBLE_SLOTS,
  bubbleMasterScale,
  resolveBubbleCap,
  wrapBubbleAsNinePatch,
  type BubbleSlot,
} from './bubbleImage';
import { chatBackgroundImage, extractIosBubbleImageMetrics, extractThemeFromIosCss, generateIosCss, parseKakaoCss } from './iosCssParser';
import {
  bytesToDataUrl,
  dataUrlToBytes,
  decodePngRgba,
  inspectPngBytes,
  rgbaPixelHex,
} from './pngUtils';
import type { AssetSlotId, CustomAsset, ThemeProject } from './types';
import { ANDROID_LEGACY_TAB3_BASE } from './kakaoVersionCompat';

function addIosRetinaPair(
  imagesFolder: JSZip,
  baseName: string,
  render: (scale: 2 | 3) => Uint8Array,
): void {
  imagesFolder.file(`${baseName}@2x.png`, render(2));
  imagesFolder.file(`${baseName}@3x.png`, render(3));
}

function getIosAssetBytes(
  asset: CustomAsset | undefined,
  scale: 2 | 3,
  fallback: () => Uint8Array,
): Uint8Array {
  if (!asset) return fallback();
  if (scale === 2 && asset.dataUrl2x) {
    return dataUrlToBytes(asset.dataUrl2x);
  }
  return dataUrlToBytes(asset.dataUrl);
}

function getIosSelectedAssetBytes(
  asset: CustomAsset | undefined,
  scale: 2 | 3,
  fallback: () => Uint8Array,
): Uint8Array {
  if (!asset) return fallback();
  if (scale === 2 && asset.dataUrlSelected2x) {
    return dataUrlToBytes(asset.dataUrlSelected2x);
  }
  // dataUrlSelected is the @3x master; never ship it as @2x
  if (scale === 3 && asset.dataUrlSelected) {
    return dataUrlToBytes(asset.dataUrlSelected);
  }
  return getIosAssetBytes(asset, scale, fallback);
}

function getAndroidSelectedAssetBytes(
  asset: CustomAsset | undefined,
  scale: 2 | 3,
  fallback: () => Uint8Array,
): Uint8Array {
  if (!asset) return fallback();
  if (scale === 3 && asset.dataUrlSelected) {
    return dataUrlToBytes(asset.dataUrlSelected);
  }
  if (scale === 2 && asset.dataUrlSelected2x) {
    return dataUrlToBytes(asset.dataUrlSelected2x);
  }
  return getAndroidAssetBytes(asset, scale, fallback);
}

function getAndroidAssetBytes(
  asset: CustomAsset | undefined,
  scale: 2 | 3,
  fallback: () => Uint8Array,
): Uint8Array {
  if (!asset) return fallback();
  if (scale === 3) {
    return dataUrlToBytes(asset.dataUrlAndroid ?? asset.dataUrl);
  }
  return dataUrlToBytes(
    asset.dataUrlAndroidXhdpi ?? asset.dataUrl2x ?? asset.dataUrlAndroid ?? asset.dataUrl,
  );
}

/**
 * Builds an iOS .ktheme ZIP archive strictly flattened at the root (KakaoTalkTheme.css + Images/).
 * Uses exact @2x/@3x cropped variants when available and omits Android-only slots like splashImage.
 */
export async function buildKthemeUint8Array(theme: ThemeProject): Promise<Uint8Array> {
  const zip = new JSZip();
  zip.file('KakaoTalkTheme.css', generateIosCss(theme));

  const images = zip.folder('Images');
  if (!images) {
    throw new Error('Images 폴더를 생성하지 못했습니다.');
  }

  // Theme list icon (162x162px exact)
  images.file('commonIcoTheme.png', renderThemeIconPng(theme));

  // Optional default profile image (profileImg01@2x/@3x)
  if (theme.assets.defaultProfile) {
    addIosRetinaPair(images, 'profileImg01', (scale) =>
      getIosAssetBytes(theme.assets.defaultProfile, scale, () => renderThemeIconPng(theme)),
    );
  }

  // Chat bubbles (normal & selected, tail & group)
  addIosRetinaPair(images, 'chatroomBubbleSend01', (scale) =>
    getIosAssetBytes(theme.assets.sendBubble1, scale, () =>
      renderBubblePng({
        bgColor: theme.colors.sendBubbleBg,
        bubbles: theme.bubbles,
        side: 'send',
        withTail: true,
        scale,
      }),
    ),
  );
  addIosRetinaPair(images, 'chatroomBubbleSend01Selected', (scale) =>
    getIosSelectedAssetBytes(theme.assets.sendBubble1, scale, () =>
      renderBubblePng({
        bgColor: theme.colors.sendBubblePressedBg,
        bubbles: theme.bubbles,
        side: 'send',
        withTail: true,
        scale,
      }),
    ),
  );
  addIosRetinaPair(images, 'chatroomBubbleSend02', (scale) =>
    getIosAssetBytes(theme.assets.sendBubble2, scale, () =>
      renderBubblePng({
        bgColor: theme.colors.sendBubbleBg,
        bubbles: theme.bubbles,
        side: 'send',
        withTail: false,
        scale,
      }),
    ),
  );
  addIosRetinaPair(images, 'chatroomBubbleSend02Selected', (scale) =>
    getIosSelectedAssetBytes(theme.assets.sendBubble2, scale, () =>
      renderBubblePng({
        bgColor: theme.colors.sendBubblePressedBg,
        bubbles: theme.bubbles,
        side: 'send',
        withTail: false,
        scale,
      }),
    ),
  );

  const receiveBorder = theme.meta.styleMode === 'dark' ? theme.colors.divider : undefined;

  addIosRetinaPair(images, 'chatroomBubbleReceive01', (scale) =>
    getIosAssetBytes(theme.assets.receiveBubble1, scale, () =>
      renderBubblePng({
        bgColor: theme.colors.receiveBubbleBg,
        borderColor: receiveBorder,
        bubbles: theme.bubbles,
        side: 'receive',
        withTail: true,
        scale,
      }),
    ),
  );
  addIosRetinaPair(images, 'chatroomBubbleReceive01Selected', (scale) =>
    getIosSelectedAssetBytes(theme.assets.receiveBubble1, scale, () =>
      renderBubblePng({
        bgColor: theme.colors.receiveBubblePressedBg,
        borderColor: receiveBorder,
        bubbles: theme.bubbles,
        side: 'receive',
        withTail: true,
        scale,
      }),
    ),
  );
  addIosRetinaPair(images, 'chatroomBubbleReceive02', (scale) =>
    getIosAssetBytes(theme.assets.receiveBubble2, scale, () =>
      renderBubblePng({
        bgColor: theme.colors.receiveBubbleBg,
        borderColor: receiveBorder,
        bubbles: theme.bubbles,
        side: 'receive',
        withTail: false,
        scale,
      }),
    ),
  );
  addIosRetinaPair(images, 'chatroomBubbleReceive02Selected', (scale) =>
    getIosSelectedAssetBytes(theme.assets.receiveBubble2, scale, () =>
      renderBubblePng({
        bgColor: theme.colors.receiveBubblePressedBg,
        borderColor: receiveBorder,
        bubbles: theme.bubbles,
        side: 'receive',
        withTail: false,
        scale,
      }),
    ),
  );

  // Main tab icons (5 tabs x normal/selected)
  const tabDefs: Array<{
    kind: 'friends' | 'chats' | 'openchats' | 'shopping' | 'more';
    base: string;
    slot: 'tabFriends' | 'tabChats' | 'tabOpenChats' | 'tabShopping' | 'tabMore';
  }> = [
    { kind: 'friends', base: 'maintabIcoFriends', slot: 'tabFriends' },
    { kind: 'chats', base: 'maintabIcoChats', slot: 'tabChats' },
    // 3rd tab is "지금" (Now); the CSS property keeps the -ios-openchats-* name per the guide.
    { kind: 'openchats', base: 'maintabIcoNow', slot: 'tabOpenChats' },
    { kind: 'shopping', base: 'maintabIcoShopping', slot: 'tabShopping' },
    { kind: 'more', base: 'maintabIcoMore', slot: 'tabMore' },
  ];

  for (const tab of tabDefs) {
    addIosRetinaPair(images, tab.base, (scale) =>
      getIosAssetBytes(theme.assets[tab.slot], scale, () =>
        renderTabIconPng(tab.kind, theme.colors.tabIconNormal, scale),
      ),
    );
    addIosRetinaPair(images, `${tab.base}Selected`, (scale) =>
      getIosSelectedAssetBytes(theme.assets[tab.slot], scale, () =>
        renderTabIconPng(tab.kind, theme.colors.tabIconSelected, scale),
      ),
    );
  }

  // Passcode bullets (all 4 slots: custom asset if present, else empty hollow ring + filled accent dot)
  const bulletSlots = [
    { idx: 1, slot: 'passcodeBullet1' as const },
    { idx: 2, slot: 'passcodeBullet2' as const },
    { idx: 3, slot: 'passcodeBullet3' as const },
    { idx: 4, slot: 'passcodeBullet4' as const },
  ];
  for (const { idx, slot } of bulletSlots) {
    addIosRetinaPair(images, `passcodeImgCode0${idx}`, (scale) =>
      getIosAssetBytes(theme.assets[slot], scale, () =>
        renderPasscodeBulletPng(theme.colors.passcodeBulletEmpty, scale, false),
      ),
    );
    addIosRetinaPair(images, `passcodeImgCode0${idx}Selected`, (scale) =>
      getIosSelectedAssetBytes(theme.assets[slot], scale, () =>
        renderPasscodeBulletPng(theme.colors.passcodeBulletFilled, scale, true),
      ),
    );
  }
  if (theme.assets.passcodeKeypadPressed) {
    addIosRetinaPair(images, 'passcodeKeypadPressed', (scale) =>
      getIosAssetBytes(theme.assets.passcodeKeypadPressed, scale, () => new Uint8Array()),
    );
  }

  // Optional custom backgrounds (exact @2x/@3x pairing)
  if (theme.assets.mainBgImage) {
    addIosRetinaPair(images, 'mainBgImage', (scale) =>
      getIosAssetBytes(theme.assets.mainBgImage, scale, () => new Uint8Array()),
    );
  }
  if (theme.assets.tabBarBgImage) {
    addIosRetinaPair(images, 'maintabBgImage', (scale) =>
      getIosAssetBytes(theme.assets.tabBarBgImage, scale, () => new Uint8Array()),
    );
  }
  if (theme.assets.chatBgImage) {
    addIosRetinaPair(images, 'chatroomBgImage', (scale) =>
      getIosAssetBytes(theme.assets.chatBgImage, scale, () => new Uint8Array()),
    );
  }
  if (theme.assets.passcodeBgImage) {
    addIosRetinaPair(images, 'passcodeBgImage', (scale) =>
      getIosAssetBytes(theme.assets.passcodeBgImage, scale, () => new Uint8Array()),
    );
  }

  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

export async function buildKthemeBlob(theme: ThemeProject): Promise<Blob> {
  const bytes = await buildKthemeUint8Array(theme);
  return new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/octet-stream' });
}

export interface AndroidExportOptions {
  includeGithubWorkflow?: boolean;
  /**
   * Also write the 3rd tab icon under its pre-25.8 name (theme_maintab_ico_openchat_*),
   * so users on older KakaoTalk versions see the custom icon too. Default on.
   */
  includeLegacyTabAliases?: boolean;
}

/**
 * Builds a complete client-side Android KakaoTalk Theme Gradle project ZIP
 * with genuine .9.png bubbles, density-matched custom assets, and optional GitHub Actions APK build workflow.
 */
export async function buildAndroidProjectUint8Array(
  theme: ThemeProject,
  options: AndroidExportOptions = {},
): Promise<Uint8Array> {
  const { includeGithubWorkflow = true, includeLegacyTabAliases = true } = options;
  const zip = new JSZip();
  const safeName = theme.meta.themeId.split('.').pop() || 'customtheme';

  zip.file(
    'settings.gradle',
    `pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}
rootProject.name = '${safeName}'
include ':app'
`,
  );

  zip.file(
    'build.gradle',
    `plugins {
    id 'com.android.application' version '8.7.3' apply false
}
`,
  );

  zip.file(
    'gradle.properties',
    `org.gradle.jvmargs=-Xmx2048m -Dfile.encoding=UTF-8
android.useAndroidX=false
`,
  );

  zip.file(
    'README.md',
    `# ${theme.meta.name} (Android KakaoTalk Theme)

- Package ID: \`${theme.meta.themeId}\`
- Version: \`${theme.meta.version}\` (versionCode \`${theme.meta.versionCode}\`)
- Author: ${theme.meta.author}

## 빌드 방법
1. Android Studio에서 이 폴더를 열고 **Build > Build Bundle(s) / APK(s) > Build APK(s)**를 실행합니다.
2. 또는 터미널에서 \`gradle assembleDebug\`를 실행합니다.
${
  includeGithubWorkflow
    ? '3. GitHub 저장소에 푸시하면 `.github/workflows/build-apk.yml`이 Debug APK를 Artifact로 자동 생성합니다.\n'
    : ''
}`,
  );

  if (includeGithubWorkflow) {
    zip.file('.github/workflows/build-apk.yml', generateAndroidBuildWorkflowYaml(theme));
  }

  zip.file('app/build.gradle', generateAppBuildGradle(theme));
  zip.file('app/src/main/AndroidManifest.xml', generateAndroidManifestXml(theme));

  const pkgPath = theme.meta.themeId.replace(/\./g, '/');
  zip.file(
    `app/src/main/java/${pkgPath}/MainActivity.java`,
    generateAndroidMainActivityJava(theme),
  );

  // Values
  zip.file('app/src/main/theme/values/colors.xml', generateAndroidColorsXml(theme));
  zip.file('app/src/main/theme/values/strings.xml', generateAndroidStringsXml(theme));

  // Launcher icon (prefer Android 192x192 variant if cropped)
  const launcherBytes = theme.assets.themeIcon?.dataUrlAndroid
    ? dataUrlToBytes(theme.assets.themeIcon.dataUrlAndroid)
    : renderThemeIconPng(theme);
  zip.file('app/src/main/res/mipmap-xxhdpi/ic_launcher.png', launcherBytes);

  // Density drawables (xhdpi = 2x, xxhdpi = 3x)
  const densities: Array<{ dir: string; scale: 2 | 3 }> = [
    { dir: 'app/src/main/theme/drawable-xhdpi', scale: 2 },
    { dir: 'app/src/main/theme/drawable-xxhdpi', scale: 3 },
  ];

  for (const { dir, scale } of densities) {
    // Bubbles (.9.png — use wrapped custom 9-patch if provided, else procedural 9-patch)
    zip.file(
      `${dir}/theme_chatroom_bubble_me_01_image.9.png`,
      getAndroidAssetBytes(theme.assets.sendBubble1, scale, () =>
        renderBubblePng({
          bgColor: theme.colors.sendBubbleBg,
          bubbles: theme.bubbles,
          side: 'send',
          withTail: true,
          scale,
          ninePatch: true,
        }),
      ),
    );
    zip.file(
      `${dir}/theme_chatroom_bubble_me_02_image.9.png`,
      getAndroidAssetBytes(theme.assets.sendBubble2, scale, () =>
        renderBubblePng({
          bgColor: theme.colors.sendBubbleBg,
          bubbles: theme.bubbles,
          side: 'send',
          withTail: false,
          scale,
          ninePatch: true,
        }),
      ),
    );
    zip.file(
      `${dir}/theme_chatroom_bubble_you_01_image.9.png`,
      getAndroidAssetBytes(theme.assets.receiveBubble1, scale, () =>
        renderBubblePng({
          bgColor: theme.colors.receiveBubbleBg,
          borderColor: theme.meta.styleMode === 'dark' ? theme.colors.divider : undefined,
          bubbles: theme.bubbles,
          side: 'receive',
          withTail: true,
          scale,
          ninePatch: true,
        }),
      ),
    );
    zip.file(
      `${dir}/theme_chatroom_bubble_you_02_image.9.png`,
      getAndroidAssetBytes(theme.assets.receiveBubble2, scale, () =>
        renderBubblePng({
          bgColor: theme.colors.receiveBubbleBg,
          borderColor: theme.meta.styleMode === 'dark' ? theme.colors.divider : undefined,
          bubbles: theme.bubbles,
          side: 'receive',
          withTail: false,
          scale,
          ninePatch: true,
        }),
      ),
    );

    // Main tab icons
    const androidTabs: Array<{
      kind: 'friends' | 'chats' | 'openchats' | 'shopping' | 'more';
      fileBase: string;
      slot: 'tabFriends' | 'tabChats' | 'tabOpenChats' | 'tabShopping' | 'tabMore';
    }> = [
      { kind: 'friends', fileBase: 'theme_maintab_ico_friends', slot: 'tabFriends' },
      { kind: 'chats', fileBase: 'theme_maintab_ico_chats', slot: 'tabChats' },
      { kind: 'openchats', fileBase: 'theme_maintab_ico_now', slot: 'tabOpenChats' },
      { kind: 'shopping', fileBase: 'theme_maintab_ico_shopping', slot: 'tabShopping' },
      { kind: 'more', fileBase: 'theme_maintab_ico_more', slot: 'tabMore' },
    ];

    for (const t of androidTabs) {
      zip.file(
        `${dir}/${t.fileBase}_image.png`,
        getAndroidAssetBytes(theme.assets[t.slot], scale, () =>
          renderTabIconPng(t.kind, theme.colors.tabIconNormal, scale),
        ),
      );
      zip.file(
        `${dir}/${t.fileBase}_focused_image.png`,
        getAndroidSelectedAssetBytes(theme.assets[t.slot], scale, () =>
          renderTabIconPng(t.kind, theme.colors.tabIconSelected, scale),
        ),
      );
      if (t.kind === 'openchats' && includeLegacyTabAliases) {
        zip.file(
          `${dir}/${ANDROID_LEGACY_TAB3_BASE}_image.png`,
          getAndroidAssetBytes(theme.assets[t.slot], scale, () =>
            renderTabIconPng(t.kind, theme.colors.tabIconNormal, scale),
          ),
        );
        zip.file(
          `${dir}/${ANDROID_LEGACY_TAB3_BASE}_focused_image.png`,
          getAndroidSelectedAssetBytes(theme.assets[t.slot], scale, () =>
            renderTabIconPng(t.kind, theme.colors.tabIconSelected, scale),
          ),
        );
      }
    }

    // Optional custom Android drawables
    if (theme.assets.defaultProfile) {
      zip.file(
        `${dir}/theme_profile_01_image.png`,
        getAndroidAssetBytes(theme.assets.defaultProfile, scale, () => new Uint8Array()),
      );
    }
    if (theme.assets.mainBgImage) {
      zip.file(
        `${dir}/theme_background_image.png`,
        getAndroidAssetBytes(theme.assets.mainBgImage, scale, () => new Uint8Array()),
      );
    }
    if (theme.assets.chatBgImage) {
      zip.file(
        `${dir}/theme_chatroom_background_image.png`,
        getAndroidAssetBytes(theme.assets.chatBgImage, scale, () => new Uint8Array()),
      );
    }
    if (theme.assets.passcodeBgImage) {
      zip.file(
        `${dir}/theme_passcode_background_image.png`,
        getAndroidAssetBytes(theme.assets.passcodeBgImage, scale, () => new Uint8Array()),
      );
    }
    const androidBulletSlots = [
      { idx: '01', slot: 'passcodeBullet1' as const },
      { idx: '02', slot: 'passcodeBullet2' as const },
      { idx: '03', slot: 'passcodeBullet3' as const },
      { idx: '04', slot: 'passcodeBullet4' as const },
    ];
    for (const { idx, slot } of androidBulletSlots) {
      const asset = theme.assets[slot];
      if (!asset) continue;
      zip.file(
        `${dir}/theme_passcode_${idx}_image.png`,
        getAndroidAssetBytes(asset, scale, () => new Uint8Array()),
      );
      if (asset.dataUrlSelected || asset.dataUrlSelected2x) {
        zip.file(
          `${dir}/theme_passcode_${idx}_checked_image.png`,
          getIosSelectedAssetBytes(asset, scale, () => new Uint8Array()),
        );
      }
    }
    // No Android tab bar background image since 26.9.0: theme_navigationbar_background_color replaces it.
    if (theme.assets.splashImage) {
      zip.file(
        `${dir}/theme_splash_image.png`,
        getAndroidAssetBytes(theme.assets.splashImage, scale, () => new Uint8Array()),
      );
    }
  }

  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

export async function buildAndroidProjectBlob(
  theme: ThemeProject,
  options?: AndroidExportOptions,
): Promise<Blob> {
  const bytes = await buildAndroidProjectUint8Array(theme, options);
  return new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/zip' });
}

/**
 * Reverse-imports a .ktheme (or iOS theme .zip) archive into an editable ThemeProject.
 */
export async function importKthemeFromBytes(bytes: Uint8Array): Promise<ThemeProject> {
  const zip = await JSZip.loadAsync(bytes);
  const paths = Object.keys(zip.files).filter(
    (p) => !zip.files[p].dir && !p.startsWith('__MACOSX/'),
  );

  const cssPath = paths.find((p) => p.endsWith('KakaoTalkTheme.css'));
  if (!cssPath) {
    throw new Error('아카이브에서 KakaoTalkTheme.css를 찾을 수 없습니다.');
  }

  const cssText = await zip.files[cssPath].async('string');
  const parsed = parseKakaoCss(cssText);
  const project = extractThemeFromIosCss(parsed);

  const tryLoadAsset = async (
    slot: AssetSlotId,
    masterPatterns: RegExp[],
    x2Patterns?: RegExp[],
  ) => {
    const matchPath = masterPatterns.map(re => paths.find(p => re.test(p))).find(Boolean);
    if (!matchPath) return;
    const raw = await zip.files[matchPath].async('uint8array');
    const info = inspectPngBytes(raw);
    if (!info.isPng) return;

    let dataUrl2x: string | undefined;
    let width2x: number | undefined;
    let height2x: number | undefined;
    if (x2Patterns) {
      const match2x = paths.find((p) => x2Patterns.some((re) => re.test(p)));
      if (match2x && match2x !== matchPath) {
        const raw2x = await zip.files[match2x].async('uint8array');
        const info2x = inspectPngBytes(raw2x);
        if (info2x.isPng) {
          dataUrl2x = bytesToDataUrl(raw2x, 'image/png');
          width2x = info2x.width;
          height2x = info2x.height;
        }
      }
    }

    project.assets[slot] = {
      slot,
      fileName: matchPath.split('/').pop() || matchPath,
      dataUrl: bytesToDataUrl(raw, 'image/png'),
      width: info.width ?? 0,
      height: info.height ?? 0,
      byteSize: raw.byteLength,
      dataUrl2x,
      width2x,
      height2x,
    };
  };

  await tryLoadAsset('themeIcon', [/Images\/commonIcoTheme\.png$/i]);
  await tryLoadAsset(
    'defaultProfile',
    [/Images\/profileImg01@3x\.png$/i, /Images\/profileImg01\.png$/i],
    [/Images\/profileImg01@2x\.png$/i],
  );
  await tryLoadAsset(
    'mainBgImage',
    [/Images\/mainBgImage@3x\.png$/i, /Images\/mainBgImage\.png$/i],
    [/Images\/mainBgImage@2x\.png$/i],
  );
  await tryLoadAsset(
    'tabBarBgImage',
    [/Images\/maintabBgImage@3x\.png$/i, /Images\/maintabBgImage\.png$/i],
    [/Images\/maintabBgImage@2x\.png$/i],
  );
  const wallpaper = chatBackgroundImage(parsed);
  if (wallpaper) {
    const base = wallpaper.base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pattern = (scale: string) => new RegExp(`(?:^|/)Images/${base}${scale}\\.png$`, 'i');
    await tryLoadAsset('chatBgImage', [pattern('@3x'), pattern(''), pattern('@2x')], [pattern('@2x')]);
    await prepareGlassBackdrop(project.assets.chatBgImage);
  }
  await tryLoadAsset(
    'passcodeBgImage',
    [/Images\/passcodeBgImage@3x\.png$/i, /Images\/passcodeBgImage\.png$/i],
    [/Images\/passcodeBgImage@2x\.png$/i],
  );
  const tryLoadTabAsset = async (
    slot: 'tabFriends' | 'tabChats' | 'tabOpenChats' | 'tabShopping' | 'tabMore',
    baseName: string,
  ) => {
    await tryLoadAsset(
      slot,
      [new RegExp(`Images/${baseName}@3x\\.png$`, 'i'), new RegExp(`Images/${baseName}\\.png$`, 'i')],
      [new RegExp(`Images/${baseName}@2x\\.png$`, 'i')],
    );
    const asset = project.assets[slot];
    if (!asset) return;
    const sel3 = paths.find((p) => new RegExp(`Images/${baseName}Selected@3x\\.png$`, 'i').test(p));
    const sel2 = paths.find((p) => new RegExp(`Images/${baseName}Selected@2x\\.png$`, 'i').test(p));
    if (sel3) {
      const raw = await zip.files[sel3].async('uint8array');
      if (inspectPngBytes(raw).isPng) asset.dataUrlSelected = bytesToDataUrl(raw, 'image/png');
    }
    if (sel2) {
      const raw = await zip.files[sel2].async('uint8array');
      if (inspectPngBytes(raw).isPng) asset.dataUrlSelected2x = bytesToDataUrl(raw, 'image/png');
    }
  };

  await tryLoadTabAsset('tabFriends', 'maintabIcoFriends');
  await tryLoadTabAsset('tabChats', 'maintabIcoChats');
  await tryLoadTabAsset('tabOpenChats', 'maintabIcoNow');
  // Themes exported before the guide renamed the 3rd tab
  if (!project.assets.tabOpenChats) await tryLoadTabAsset('tabOpenChats', 'maintabIcoOpenChats');
  await tryLoadTabAsset('tabShopping', 'maintabIcoShopping');
  await tryLoadTabAsset('tabMore', 'maintabIcoMore');

  const tryLoadPasscodeBullet = async (
    slot: 'passcodeBullet1' | 'passcodeBullet2' | 'passcodeBullet3' | 'passcodeBullet4',
    baseName: string,
  ) => {
    await tryLoadAsset(
      slot,
      [new RegExp(`Images/${baseName}@3x\\.png$`, 'i'), new RegExp(`Images/${baseName}\\.png$`, 'i')],
      [new RegExp(`Images/${baseName}@2x\\.png$`, 'i')],
    );
    const asset = project.assets[slot];
    if (!asset) return;
    const sel3 = paths.find((p) => new RegExp(`Images/${baseName}Selected@3x\\.png$`, 'i').test(p));
    const sel2 = paths.find((p) => new RegExp(`Images/${baseName}Selected@2x\\.png$`, 'i').test(p));
    if (sel3) {
      const raw = await zip.files[sel3].async('uint8array');
      if (inspectPngBytes(raw).isPng) asset.dataUrlSelected = bytesToDataUrl(raw, 'image/png');
    }
    if (sel2) {
      const raw = await zip.files[sel2].async('uint8array');
      if (inspectPngBytes(raw).isPng) asset.dataUrlSelected2x = bytesToDataUrl(raw, 'image/png');
    }
  };

  const bulletSlotIds = ['passcodeBullet1', 'passcodeBullet2', 'passcodeBullet3', 'passcodeBullet4'] as const;
  for (const [i, slot] of bulletSlotIds.entries()) {
    // Guide name is passcodeImgCode01..04; themes exported by earlier studio versions used passcodeImgCode1..4.
    await tryLoadPasscodeBullet(slot, `passcodeImgCode0${i + 1}`);
    if (!project.assets[slot]) await tryLoadPasscodeBullet(slot, `passcodeImgCode${i + 1}`);
  }
  await tryLoadAsset(
    'passcodeKeypadPressed',
    [/Images\/passcodeKeypadPressed@3x\.png$/i, /Images\/passcodeKeypadPressed\.png$/i],
    [/Images\/passcodeKeypadPressed@2x\.png$/i],
  );

  // Bubble images are kept as-is (they may carry decorations such as a character drawn above
  // the bubble), together with their own stretch point and text insets from the CSS.
  const bubbleMetrics = extractIosBubbleImageMetrics(cssText);
  const readPng = async (patterns: RegExp[]) => {
    const matchPath = paths.find((p) => patterns.some((re) => re.test(p)));
    if (!matchPath) return null;
    const raw = await zip.files[matchPath].async('uint8array');
    return inspectPngBytes(raw).isPng ? raw : null;
  };
  const scalePatterns = (base: string, scale: '@3x' | '@2x' | '') => [
    new RegExp(`Images/${base}${scale}\\.png$`, 'i'),
  ];

  const bubbleFill: Partial<Record<BubbleSlot, { normal?: string; selected?: string }>> = {};
  for (const slot of BUBBLE_SLOTS) {
    const base = BUBBLE_IOS_BASE_NAMES[slot];
    await tryLoadAsset(
      slot,
      [...scalePatterns(base, '@3x'), ...scalePatterns(base, '')],
      scalePatterns(base, '@2x'),
    );
    const asset = project.assets[slot];
    if (!asset) continue;

    const metrics = bubbleMetrics[slot];
    if (metrics?.cap) asset.bubbleCap = metrics.cap;
    if (metrics?.textInsets) asset.bubbleTextInsets = metrics.textInsets;

    const sel3 = await readPng(scalePatterns(`${base}Selected`, '@3x'));
    const sel2 = await readPng(scalePatterns(`${base}Selected`, '@2x'));
    if (sel3) asset.dataUrlSelected = bytesToDataUrl(sel3, 'image/png');
    if (sel2) asset.dataUrlSelected2x = bytesToDataUrl(sel2, 'image/png');

    // Masters are @3x unless the archive only ships 1x/@2x images
    const masterScale = bubbleMasterScale(asset);
    const cap = resolveBubbleCap(asset);
    const textInsets = asset.bubbleTextInsets ?? project.bubbles.insets;
    const master = await decodePngRgba(dataUrlToBytes(asset.dataUrl));
    if (master) {
      // Bubble fill = the pixel at the stretch point, which is always inside the bubble body
      bubbleFill[slot] = {
        normal: rgbaPixelHex(master, cap.x * masterScale, cap.y * masterScale) ?? undefined,
      };
      if (masterScale === 3) {
        const nine = wrapBubbleAsNinePatch(master, cap, textInsets, 3);
        asset.dataUrlAndroid = bytesToDataUrl(nine, 'image/png');
        asset.widthAndroid = master.width + 2;
        asset.heightAndroid = master.height + 2;
      }
    }
    if (sel3 && bubbleFill[slot]) {
      const selected = await decodePngRgba(sel3);
      if (selected) bubbleFill[slot].selected = rgbaPixelHex(selected, cap.x * 3, cap.y * 3) ?? undefined;
    }
    if (asset.dataUrl2x) {
      const x2 = await decodePngRgba(dataUrlToBytes(asset.dataUrl2x));
      if (x2) {
        const nine = wrapBubbleAsNinePatch(x2, cap, textInsets, 2);
        asset.dataUrlAndroidXhdpi = bytesToDataUrl(nine, 'image/png');
        asset.widthAndroidXhdpi = x2.width + 2;
        asset.heightAndroidXhdpi = x2.height + 2;
      }
    }
  }

  if (bubbleFill.sendBubble1?.normal) project.colors.sendBubbleBg = bubbleFill.sendBubble1.normal;
  if (bubbleFill.sendBubble1?.selected) project.colors.sendBubblePressedBg = bubbleFill.sendBubble1.selected;
  if (bubbleFill.receiveBubble1?.normal) project.colors.receiveBubbleBg = bubbleFill.receiveBubble1.normal;
  if (bubbleFill.receiveBubble1?.selected) project.colors.receiveBubblePressedBg = bubbleFill.receiveBubble1.selected;

  return project;
}

export function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
