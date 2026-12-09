# KakaoTalk Theme Studio — Design Environment

## Chosen Direction: 애플 유틸리티 (`apple-utility-sheet`)
- **Tagline**: iOS 사진·설정 앱 감각의 한 손 하단 탭바와 1줄 헤더, 원탭 공유 시트
- **Reference Metaphor**: iPhone 기본 사진·설정 앱과 네이티브 공유 시트
- **Rationale**: 390px 아이폰 화면에서 1줄 컴팩트 헤더와 하단 고정 탭바로 엄지 도달성을 확보하고, 갤러리 카드에서 대화방·잠금화면 미리보기와 원탭 카톡 공유까지 30초 안에 끝낼 수 있습니다.

## Plain-Language Dial Summary
- **Density**: 50/100
- **Warmth**: 34/100
- **Border Clarity**: 56/100
- **Roundness**: 58/100
- **Motion**: 46/100

## Owner Co-Design Notes
후보 A(애플 유틸리티) 선택 — 1줄 컴팩트 헤더 + 하단 고정 탭바 + 갤러리 2분할 썸네일 상시 표시 + 스튜디오 [미리보기·편집·검증] 세그먼트(미리보기 우선) + iOS 원탭 .ktheme 공유 시트

## Explicitly Rejected Patterns
- `iOS Safari 입력 자동 확대 (<16px input/select)`
- `44pt 미만 작은 터치 타깃`
- `아이폰 폭에서 여러 줄로 불어나는 다중 행 헤더`
- `갤러리 카드에서 대화방·잠금화면 미리보기 썸네일 숨김 (hidden sm:flex)`
- `모바일 스튜디오에서 미리보기가 폼 아래로 묻히는 수직 스택`
- `파일 앱 경유 강제 (iOS navigator.share 공유 시트 미연동)`

## Generated Platform Artifacts
- Web CSS: `.design-env/generated/web/tokens.css`
- Tailwind v4 `@theme`: `.design-env/generated/web/tailwind-theme.css`

## Locked Design Tokens

<!-- design-workbench:tokens:start -->
> Single Source of Truth synced from `.design-env/tokens.json`.

### Semantic Color Tokens

| Token | Light | Dark | High-Contrast Light | High-Contrast Dark |
| --- | --- | --- | --- | --- |
| `color.canvas` | `#F2F2F7` | `#0B0C10` | `#FFFFFF` | `#050608` |
| `color.surface` | `#FFFFFF` | `#16181F` | `#F5F6F8` | `#0E1014` |
| `color.surfaceElevated` | `#FFFFFF` | `#1F222C` | `#FFFFFF` | `#181C22` |
| `color.textPrimary` | `#1C1C1E` | `#F5F5F7` | `#0A0A0B` | `#FFFFFF` |
| `color.textSecondary` | `#636366` | `#A1A1AA` | `#272A30` | `#E2E6EC` |
| `color.border` | `#D4D4D6` | `#30333E` | `#4A4F59` | `#8E96A4` |
| `color.borderStrong` | `#9A9A9D` | `#5F6370` | `#0A0A0B` | `#FFFFFF` |
| `color.accent` | `#1C1C1E` | `#FEE500` | `#151517` | `#FEEB3D` |
| `color.accentForeground` | `#FEE500` | `#111216` | `#FFFFFF` | `#050608` |
| `color.danger` | `#C81E1E` | `#F87171` | `#991B1B` | `#FF6B6B` |
| `color.success` | `#16794B` | `#4ADE80` | `#14532D` | `#4ADE80` |
| `color.warning` | `#A16207` | `#FBBF24` | `#854D0E` | `#FACC15` |

### Typography, Spacing, Radius & Motion

| Category | Token | Value |
| --- | --- | --- |
| Typography | `displayFont` | `-apple-system, BlinkMacSystemFont, 'Apple SD Gothic Neo', 'Pretendard Variable', sans-serif` |
| Typography | `bodyFont` | `-apple-system, BlinkMacSystemFont, 'Apple SD Gothic Neo', 'Pretendard Variable', sans-serif` |
| Typography | `monoFont` | `'SF Mono', ui-monospace, Menlo, monospace` |
| Typography | `appleDesign` | `default` |
| Typography | `size.body / title / display` | `16px / 23px / 28px` |
| Spacing | `xs / sm / md / lg / xl / panelPadding` | `4px / 8px / 14px / 21px / 29px / 18px` |
| Radius | `sm / md / lg / pill` | `5px / 8px / 13px / 999px` |
| Border | `width / strongWidth / focusRingWidth` | `1px / 2px / 2px` |
| Motion | `durationFast / Base / Slow` | `111ms / 194ms / 310ms` |
| Motion | `easing / spring` | `cubic-bezier(0.22, 1, 0.36, 1)` (response `0.31`, damping `0.84`) |
| Motion | `reducedMotionPolicy` | `respect-system-instant-fade` |
<!-- design-workbench:tokens:end -->

## Verification Commands
- Drift check: `design-workbench sync-check --project .`
- Deterministic lint: `design-workbench lint --project .`
