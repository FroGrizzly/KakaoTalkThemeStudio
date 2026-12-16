import {
  Check,
  Code2,
  Copy,
  Crop,
  Image as ImageIcon,
  Palette,
  RotateCcw,
  Sliders,
  Upload,
} from 'lucide-react';
import { useState } from 'react';
import {
  generateAndroidColorsXml,
  generateAndroidManifestXml,
  generateAndroidStringsXml,
  generateAppBuildGradle,
} from '../core/androidParsers';
import { loadOriginalSourceFromIdb } from '../core/assetStorage';
import { getContrastRatio } from '../core/colorUtils';
import { lowestInputContrast, resolveInputSurfaces } from '../core/inputContrast';
import { glassSamples } from '../core/glassBackdrop';
import { generateIosCss } from '../core/iosCssParser';
import { THEME_PRESETS } from '../core/presets';
import {
  ASSET_GROUP_LABELS,
  getSpecsByGroup,
  ORDERED_ASSET_GROUPS,
  THEME_IMAGE_SPECS,
} from '../core/themeImageSpecs';
import type { AssetSlotId, BubbleTailStyle, CropMetadata, ThemeColors } from '../core/types';
import { type InspectorTab, useStudioStore } from '../store/useStudioStore';
import { ImageCropModal } from './ImageCropModal';

const INSPECTOR_TABS: Array<{ id: InspectorTab; label: string; icon: typeof Palette }> = [
  { id: 'meta', label: '기본 정보', icon: Sliders },
  { id: 'colors', label: '색상', icon: Palette },
  { id: 'assets', label: '말풍선·에셋', icon: ImageIcon },
  { id: 'code', label: '코드', icon: Code2 },
];

interface ColorFieldDef {
  key: keyof ThemeColors;
  label: string;
  contrastAgainst?: keyof ThemeColors;
  minRatio?: number;
}

export const COLOR_GROUPS: Array<{ title: string; fields: ColorFieldDef[] }> = [
  {
    title: '상단 헤더 · 칩 · 앱내 푸시',
    fields: [
      { key: 'headerBg', label: '헤더·앱내 푸시 배경' },
      { key: 'headerText', label: '헤더·칩·푸시 글자', contrastAgainst: 'mainBg', minRatio: 4.5 },
      { key: 'headerIcon', label: '헤더 아이콘', contrastAgainst: 'mainBg', minRatio: 3.0 },
    ],
  },
  {
    title: '메인 · 친구/채팅 목록',
    fields: [
      { key: 'mainBg', label: '메인 배경' },
      { key: 'primaryText', label: '이름·제목 글자', contrastAgainst: 'mainBg', minRatio: 4.5 },
      { key: 'secondaryText', label: '상태·미리보기 글자', contrastAgainst: 'mainBg', minRatio: 4.5 },
      { key: 'sectionTitle', label: '섹션 소제목' },
      { key: 'divider', label: '구분선' },
      { key: 'pressedCellBg', label: '목록 선택 배경' },
    ],
  },
  {
    title: '하단 탭바',
    fields: [
      { key: 'tabBarBg', label: '탭바 배경' },
      { key: 'tabIconNormal', label: '비활성 아이콘' },
      {
        key: 'tabIconSelected',
        label: '선택 아이콘',
        contrastAgainst: 'tabBarBg',
        minRatio: 3.0,
      },
      { key: 'tabBadgeBg', label: '알림 배지 배경' },
      { key: 'tabBadgeText', label: '알림 배지 글자', contrastAgainst: 'tabBadgeBg', minRatio: 4.5 },
    ],
  },
  {
    title: '대화방 · 말풍선',
    fields: [
      { key: 'chatBg', label: '대화방 배경' },
      { key: 'dateText', label: '날짜·시간 글자', contrastAgainst: 'chatBg', minRatio: 3.0 },
      { key: 'unreadCountText', label: '안읽음 숫자', contrastAgainst: 'chatBg', minRatio: 3.0 },
      { key: 'sendBubbleBg', label: '내 말풍선 배경' },
      { key: 'sendBubblePressedBg', label: '내 말풍선 선택 배경' },
      {
        key: 'sendBubbleText',
        label: '내 말풍선 글자',
        contrastAgainst: 'sendBubbleBg',
        minRatio: 4.5,
      },
      { key: 'receiveBubbleBg', label: '상대 말풍선 배경' },
      { key: 'receiveBubblePressedBg', label: '상대 말풍선 선택 배경' },
      {
        key: 'receiveBubbleText',
        label: '상대 말풍선 글자',
        contrastAgainst: 'receiveBubbleBg',
        minRatio: 4.5,
      },
      { key: 'inputBarBg', label: '입력바 배경' },
      { key: 'inputFieldBg', label: '입력창 배경' },
      { key: 'inputText', label: 'Android 입력창 글자', contrastAgainst: 'inputBarBg', minRatio: 4.5 },
      {
        key: 'inputAccent',
        label: 'iOS 입력 글자·안내 문구·아이콘',
        minRatio: 4.5,
      },
    ],
  },
  {
    title: '암호 잠금화면',
    fields: [
      { key: 'passcodeBg', label: '잠금화면 배경' },
      {
        key: 'passcodeTitleText',
        label: '안내 문구',
        contrastAgainst: 'passcodeBg',
        minRatio: 4.5,
      },
      { key: 'passcodeBulletEmpty', label: '빈 암호 점' },
      { key: 'passcodeBulletFilled', label: '입력된 암호 점' },
      { key: 'passcodeKeypadBg', label: '키패드 배경' },
      {
        key: 'passcodeKeypadText',
        label: '키패드 숫자',
        contrastAgainst: 'passcodeKeypadBg',
        minRatio: 4.5,
      },
    ],
  },
];

type CodePreviewFile = 'ios-css' | 'android-colors' | 'android-strings' | 'android-manifest' | 'android-gradle';

interface ActiveCropSession {
  slot: AssetSlotId;
  sourceDataUrl: string;
  fileName: string;
  initialCropMeta?: CropMetadata;
  isNewUpload: boolean;
}

export function InspectorPanel() {
  const {
    project,
    inspectorTab,
    highlightedColorKey,
    highlightedMetaField,
    setInspectorTab,
    setPreviewScreen,
    updateMeta,
    updateColor,
    updateBubbles,
    updateBubbleInset,
    setAsset,
    applyPreset,
    setStatusMessage,
  } = useStudioStore();

  const [codeFile, setCodeFile] = useState<CodePreviewFile>('ios-css');
  const [copied, setCopied] = useState(false);
  const [cropSession, setCropSession] = useState<ActiveCropSession | null>(null);
  const iosInput = lowestInputContrast(
    project.colors.inputAccent,
    resolveInputSurfaces(project.colors, project.meta.styleMode, glassSamples(project.assets.chatBgImage)).ios,
  );

  const getCodeContent = (): string => {
    switch (codeFile) {
      case 'ios-css':
        return generateIosCss(project);
      case 'android-colors':
        return generateAndroidColorsXml(project);
      case 'android-strings':
        return generateAndroidStringsXml(project);
      case 'android-manifest':
        return generateAndroidManifestXml(project);
      case 'android-gradle':
        return generateAppBuildGradle(project);
    }
  };

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(getCodeContent());
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setStatusMessage({ kind: 'error', text: '클립보드 복사에 실패했어요.' });
    }
  };

  const handleAssetUpload = async (slot: AssetSlotId, file: File | undefined) => {
    if (!file) return;
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('이미지 파일을 읽지 못했어요.'));
        reader.readAsDataURL(file);
      });
      setCropSession({
        slot,
        sourceDataUrl: dataUrl,
        fileName: file.name,
        isNewUpload: true,
      });
    } catch {
      setStatusMessage({ kind: 'error', text: '이미지 파일을 읽지 못했어요.' });
    }
  };

  const handleOpenRecrop = async (slot: AssetSlotId) => {
    const existing = project.assets[slot];
    if (!existing) return;
    const original = await loadOriginalSourceFromIdb(slot);
    setCropSession({
      slot,
      sourceDataUrl: original?.dataUrl ?? existing.dataUrl,
      fileName: original?.fileName ?? existing.fileName,
      initialCropMeta: existing.cropMeta,
      isNewUpload: false,
    });
  };

  return (
    <aside
      aria-label="테마 속성 편집기"
      className="flex min-h-0 w-full flex-1 flex-col bg-white xl:w-[360px] xl:border-r xl:border-border"
    >
      {/* Tab navigation */}
      <div
        role="group"
        aria-label="편집기 탭"
        className="grid grid-cols-4 border-b border-border bg-canvas p-1"
      >
        {INSPECTOR_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = inspectorTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              aria-pressed={active}
              onClick={() => setInspectorTab(tab.id)}
              className={`flex min-h-11 flex-col items-center justify-center gap-1 rounded-lg py-1.5 text-[11px] font-semibold transition-colors lg:rounded-md ${
                active
                  ? 'bg-white text-text-primary shadow-xs ring-1 ring-border'
                  : 'text-text-secondary hover:text-text-primary'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab Body */}
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        {inspectorTab === 'meta' && (
          <div className="space-y-4">
            {/* Mobile-only preset selector (keeps top header compact on iPhone) */}
            <div className="xl:hidden">
              <label
                htmlFor="mobile-preset-select"
                className="mb-1 block text-xs font-semibold text-text-secondary"
              >
                빠른 프리셋 적용
              </label>
              <select
                id="mobile-preset-select"
                defaultValue=""
                onChange={(e) => {
                  if (e.target.value) {
                    applyPreset(e.target.value);
                    e.target.value = '';
                  }
                }}
                className="min-h-[44px] w-full rounded-xl border border-border bg-white px-3 py-2 text-base font-semibold text-text-primary outline-none focus:border-accent"
              >
                <option value="" disabled>
                  프리셋 선택…
                </option>
                {THEME_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label} — {p.tagline}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="meta-name"
                className="mb-1 block text-xs font-semibold text-slate-700"
              >
                테마 이름
              </label>
              <input
                id="meta-name"
                type="text"
                value={project.meta.name}
                onChange={(e) => updateMeta('name', e.target.value)}
                placeholder="예: 클래식 앰버"
                className={`w-full rounded-lg border px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10 ${
                  highlightedMetaField === 'name'
                    ? 'border-amber-500 ring-2 ring-amber-200'
                    : 'border-slate-300'
                }`}
              />
            </div>

            <div>
              <label
                htmlFor="meta-id"
                className="mb-1 block text-xs font-semibold text-slate-700"
              >
                고유 테마 ID (iOS · Android 공통)
              </label>
              <input
                id="meta-id"
                type="text"
                value={project.meta.themeId}
                onChange={(e) => updateMeta('themeId', e.target.value)}
                placeholder="com.kakao.talk.theme.mytheme"
                className={`w-full rounded-lg border px-3 py-2 font-mono text-xs text-slate-900 outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10 ${
                  highlightedMetaField === 'themeId'
                    ? 'border-amber-500 ring-2 ring-amber-200'
                    : 'border-slate-300'
                }`}
              />
              <p className="mt-1 text-[11px] text-slate-500">
                권장 형식: <code className="font-mono">com.kakao.talk.theme.영문소문자</code>
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="meta-version"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  버전 (versionName)
                </label>
                <input
                  id="meta-version"
                  type="text"
                  value={project.meta.version}
                  onChange={(e) => updateMeta('version', e.target.value)}
                  className={`w-full rounded-lg border px-3 py-2 font-mono text-xs text-slate-900 outline-none focus:border-slate-900 ${
                    highlightedMetaField === 'version'
                      ? 'border-amber-500 ring-2 ring-amber-200'
                      : 'border-slate-300'
                  }`}
                />
              </div>
              <div>
                <label
                  htmlFor="meta-version-code"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Android versionCode
                </label>
                <input
                  id="meta-version-code"
                  type="number"
                  min={1}
                  value={project.meta.versionCode}
                  onChange={(e) => updateMeta('versionCode', Number(e.target.value) || 1)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900 outline-none focus:border-slate-900"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="meta-author"
                className="mb-1 block text-xs font-semibold text-slate-700"
              >
                제작자 이름
              </label>
              <input
                id="meta-author"
                type="text"
                value={project.meta.author}
                onChange={(e) => updateMeta('author', e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-900"
              />
            </div>

            <div>
              <label
                htmlFor="meta-url"
                className="mb-1 block text-xs font-semibold text-slate-700"
              >
                테마 URL (선택)
              </label>
              <input
                id="meta-url"
                type="url"
                value={project.meta.url}
                onChange={(e) => updateMeta('url', e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900 outline-none focus:border-slate-900"
              />
            </div>

            <div>
              <span className="mb-1.5 block text-xs font-semibold text-slate-700">
                테마 스타일 모드
              </span>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { id: 'light', label: '라이트 모드' },
                    { id: 'dark', label: '다크 모드' },
                  ] as const
                ).map((m) => {
                  const selected = project.meta.styleMode === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => updateMeta('styleMode', m.id)}
                      className={`flex items-center justify-center gap-1.5 rounded-lg border py-2 text-xs font-semibold transition-colors ${
                        selected
                          ? 'border-slate-900 bg-slate-900 text-white'
                          : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {selected && <Check className="h-3.5 w-3.5" />}
                      <span>{m.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {inspectorTab === 'colors' && (
          <div className="space-y-5">
            {COLOR_GROUPS.map((group) => (
              <div key={group.title}>
                <h3 className="mb-2 text-[11px] font-bold tracking-wide text-slate-500 uppercase">
                  {group.title}
                </h3>
                <div className="space-y-2">
                  {group.fields.map((field) => {
                    const value = project.colors[field.key];
                    const highlighted = highlightedColorKey === field.key;
                    const ratio = field.contrastAgainst
                      ? getContrastRatio(value, project.colors[field.contrastAgainst])
                      : field.key === 'inputAccent' ? iosInput?.ratio ?? null : null;
                    const minRatio = field.minRatio ?? 4.5;
                    const lowContrast = ratio !== null && ratio < minRatio;

                    return (
                      <div
                        key={field.key}
                        className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 transition-colors ${
                          highlighted
                            ? 'border-amber-500 bg-amber-50/70 ring-2 ring-amber-200'
                            : lowContrast
                              ? 'border-rose-200 bg-rose-50/40'
                              : 'border-slate-200 bg-white'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-xs font-medium text-slate-800">
                            {field.label}
                          </div>
                          {ratio !== null && (
                            <div
                              className={`text-[10px] font-semibold ${
                                lowContrast ? 'text-rose-700' : 'text-emerald-700'
                              }`}
                            >
                              {lowContrast ? '⚠ 대비 부족' : '✓ 통과'} {ratio.toFixed(1)}:1
                              {field.key === 'inputAccent' && iosInput?.label && ` · ${iosInput.label}`}
                            </div>
                          )}
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5">
                          <input
                            type="color"
                            aria-label={`${field.label} 색상 선택`}
                            value={/^#[0-9a-fA-F]{6}$/.test(value) ? value : '#000000'}
                            onChange={(e) => updateColor(field.key, e.target.value.toUpperCase())}
                            className="h-7 w-7 cursor-pointer rounded border border-slate-300 bg-transparent p-0.5"
                          />
                          <input
                            type="text"
                            aria-label={`${field.label} HEX 코드`}
                            value={value}
                            onChange={(e) => updateColor(field.key, e.target.value)}
                            className="w-[96px] sm:w-[78px] rounded border border-slate-200 bg-slate-50 px-1.5 py-1 font-mono text-[11px] text-slate-800 uppercase outline-none focus:border-slate-900 focus:bg-white"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}

        {inspectorTab === 'assets' && (
          <div className="space-y-5">
            {/* Bubble geometry & 9-patch */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
              <h3 className="mb-3 text-xs font-bold text-slate-800">
                말풍선 모양 · 여백 (iOS 1x Inset / Android 9-Patch)
              </h3>

              <div className="space-y-3">
                <div>
                  <div className="mb-1 flex justify-between text-xs text-slate-700">
                    <span>모서리 반경</span>
                    <span className="font-mono font-semibold">{project.bubbles.cornerRadius}px</span>
                  </div>
                  <input
                    type="range"
                    min={4}
                    max={20}
                    value={project.bubbles.cornerRadius}
                    onChange={(e) => updateBubbles({ cornerRadius: Number(e.target.value) })}
                    className="w-full accent-slate-900"
                  />
                </div>

                <div>
                  <span className="mb-1.5 block text-xs text-slate-700">말풍선 꼬리 모양</span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'rounded', label: '둥근 꼬리' },
                        { id: 'sharp', label: '각진 꼬리' },
                        { id: 'none', label: '꼬리 없음' },
                      ] as Array<{ id: BubbleTailStyle; label: string }>
                    ).map((opt) => {
                      const active = project.bubbles.tailStyle === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => updateBubbles({ tailStyle: opt.id })}
                          className={`rounded-md border py-1.5 text-[11px] font-semibold ${
                            active
                              ? 'border-slate-900 bg-slate-900 text-white'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5 pt-1">
                  {(
                    [
                      { key: 'top', label: '상단 여백' },
                      { key: 'bottom', label: '하단 여백' },
                      { key: 'left', label: '좌측 여백' },
                      { key: 'right', label: '우측 여백' },
                    ] as const
                  ).map((edge) => (
                    <div key={edge.key}>
                      <div className="mb-0.5 flex justify-between text-[11px] text-slate-600">
                        <span>{edge.label}</span>
                        <span className="font-mono">{project.bubbles.insets[edge.key]}px</span>
                      </div>
                      <input
                        type="range"
                        min={2}
                        max={22}
                        value={project.bubbles.insets[edge.key]}
                        onChange={(e) => updateBubbleInset(edge.key, Number(e.target.value))}
                        className="w-full accent-slate-900"
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Grouped Official Spec Asset Slots */}
            <div className="space-y-4">
              {ORDERED_ASSET_GROUPS.map((groupId) => {
                const specs = getSpecsByGroup(groupId);
                return (
                  <div key={groupId} className="space-y-2">
                    <h3 className="text-[11px] font-bold tracking-wide text-slate-500">
                      {ASSET_GROUP_LABELS[groupId]}
                    </h3>
                    {specs.map((spec) => {
                      const current = project.assets[spec.slot];
                      const thumbShape =
                        spec.maskOverlay === 'squircle'
                          ? 'h-11 w-11 rounded-[12px]'
                          : spec.maskOverlay === 'strip'
                            ? 'h-7 w-16 rounded-md'
                            : spec.maskOverlay.startsWith('phone-')
                              ? 'h-12 w-7 rounded-md'
                              : 'h-10 w-10 rounded-lg';

                      return (
                        <div
                          key={spec.slot}
                          className="rounded-lg border border-slate-200 bg-white p-2.5"
                        >
                          <div className="flex items-start justify-between gap-2.5">
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-xs font-semibold text-slate-900">
                                  {spec.label}
                                </span>
                                {spec.platforms === 'android' && (
                                  <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-900">
                                    Android 전용
                                  </span>
                                )}
                              </div>
                              <div className="mt-0.5 font-mono text-[10px] text-slate-500">
                                {spec.shortSpec}
                              </div>
                            </div>
                            {current && (
                              <img
                                src={current.dataUrl}
                                alt={spec.label}
                                className={`${thumbShape} shrink-0 border border-slate-200 bg-slate-100 object-cover`}
                              />
                            )}
                          </div>

                          <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5">
                            <div className="flex items-center gap-1.5">
                              <label className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-300 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100">
                                <Upload className="h-3 w-3" />
                                <span>{current ? '새 사진' : '사진 업로드'}</span>
                                <input
                                  type="file"
                                  accept="image/png,image/jpeg,image/webp"
                                  className="sr-only"
                                  onChange={(e) => {
                                    void handleAssetUpload(spec.slot, e.target.files?.[0]);
                                    e.target.value = '';
                                  }}
                                />
                              </label>

                              {current && (
                                <button
                                  type="button"
                                  onClick={() => void handleOpenRecrop(spec.slot)}
                                  className="inline-flex items-center gap-1 rounded-md border border-slate-900 bg-slate-900 px-2 py-1 text-[11px] font-semibold text-white hover:bg-slate-800"
                                >
                                  <Crop className="h-3 w-3 text-amber-300" />
                                  <span>크롭 · 얼굴정렬</span>
                                </button>
                              )}
                            </div>

                            {current ? (
                              <div className="flex items-center gap-1.5">
                                <span className="font-mono text-[10px] text-slate-500">
                                  {current.width}×{current.height}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setAsset(spec.slot, undefined)}
                                  className="inline-flex items-center gap-0.5 rounded px-1.5 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-50"
                                >
                                  <RotateCcw className="h-3 w-3" />
                                  <span>기본값</span>
                                </button>
                              </div>
                            ) : (
                              <span className="text-[10px] text-slate-400">자동 생성</span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {inspectorTab === 'code' && (
          <div className="flex h-full flex-col gap-2.5">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <select
                aria-label="생성 코드 파일 선택"
                value={codeFile}
                onChange={(e) => setCodeFile(e.target.value as CodePreviewFile)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-800 outline-none focus:border-slate-900"
              >
                <option value="ios-css">iOS: KakaoTalkTheme.css</option>
                <option value="android-colors">Android: values/colors.xml</option>
                <option value="android-strings">Android: values/strings.xml</option>
                <option value="android-manifest">Android: AndroidManifest.xml</option>
                <option value="android-gradle">Android: app/build.gradle</option>
              </select>

              <button
                type="button"
                onClick={handleCopyCode}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copied ? '복사됨' : '복사'}</span>
              </button>
            </div>

            <pre className="min-h-0 flex-1 overflow-auto rounded-lg border border-slate-200 bg-slate-950 p-3 font-mono text-[11px] leading-relaxed text-slate-100">
              <code>{getCodeContent()}</code>
            </pre>
          </div>
        )}
      </div>

      {cropSession && (
        <ImageCropModal
          slot={cropSession.slot}
          sourceDataUrl={cropSession.sourceDataUrl}
          fileName={cropSession.fileName}
          initialCropMeta={cropSession.initialCropMeta}
          bubbles={project.bubbles}
          isNewUpload={cropSession.isNewUpload}
          onApply={(asset) => {
            const spec = THEME_IMAGE_SPECS[asset.slot];
            setAsset(asset.slot, asset);
            setPreviewScreen(spec.previewScreen);
            setCropSession(null);
            setStatusMessage({
              kind: 'success',
              text: `${spec.label} (${asset.width}×${asset.height}px${
                asset.width2x ? `, @2x ${asset.width2x}×${asset.height2x}` : ''
              })을 적용했어요.`,
            });
          }}
          onClose={() => setCropSession(null)}
        />
      )}
    </aside>
  );
}
