---
name: kakaotalk-theme-studio-design
description: Apply the locked KakaoTalk Theme Studio (애플 유틸리티) design environment tokens, anti-slop guardrails, and platform contracts when building or modifying UI and 3D scenes in this repository.
---

# KakaoTalk Theme Studio Design Environment Skill

Use this project-specific design environment for every UI or 3D change in **KakaoTalk Theme Studio**.

## Locked Identity
- **Direction**: 애플 유틸리티 (`apple-utility-sheet`)
- **Metaphor**: iPhone 기본 사진·설정 앱과 네이티브 공유 시트
- **Key Accent**: `#1C1C1E` (Light) / `#FEE500` (Dark)
- **Source of Truth**: `.design-env/tokens.json` + `DESIGN.md`

## Platform Consumption Rules
- **Web**: Import `.design-env/generated/web/tokens.css` (and `tailwind-theme.css` when using Tailwind v4). Never hardcode hex values or `transition: all`.

## Explicitly Rejected Patterns
- Do NOT introduce `iOS Safari 입력 자동 확대 (<16px input/select)`.
- Do NOT introduce `44pt 미만 작은 터치 타깃`.
- Do NOT introduce `아이폰 폭에서 여러 줄로 불어나는 다중 행 헤더`.
- Do NOT introduce `갤러리 카드에서 대화방·잠금화면 미리보기 썸네일 숨김 (hidden sm:flex)`.
- Do NOT introduce `모바일 스튜디오에서 미리보기가 폼 아래로 묻히는 수직 스택`.
- Do NOT introduce `파일 앱 경유 강제 (iOS navigator.share 공유 시트 미연동)`.

## Mandatory Verification Before Finishing UI/3D Changes
1. Run `design-workbench sync-check --project .` to verify `DESIGN.md` matches `.design-env/tokens.json`.
2. Run `design-workbench lint --project .` and resolve all hard-blocking errors.
3. If a legitimate exception is required, record `{ "ruleId", "path", "reason" }` in `.design-env/allowlist.json` and prune unused entries.
