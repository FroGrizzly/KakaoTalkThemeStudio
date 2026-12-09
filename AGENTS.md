# Project Agent Rules (`KakaoTalkThemeStudio`)

## 1. Absolute Rule — NO Image Generation (`이미지 생성 금지`)
- Agents **MUST NOT** generate, synthesize, or AI-edit any images or photographs (including `image-generator`, `generate_image`, Gemini image editing, diffusion models, or any AI inpainting/retouching).
- Theme photos **MUST** be genuine original photographs (either public-licensed CC BY / Public Domain originals or owner-provided real photos/captures).
- Allowed processing is strictly deterministic non-generative engineering only: cropping, face-landmark centering, resizing (`@2x`/`@3x`, `xhdpi`/`xxhdpi`), readability gradient scrims, and geometric UI elements (bubbles, hairline bars, flat icons/badges).
- If a requested real photo cannot be fetched directly (for example, YouTube anti-bot gate or login wall), stop and ask the owner to supply the real capture/file rather than generating an image.

## 2. Public vs Private Theme Policy
- **Default Target (`기본 공개 원칙`)**: Unless the owner explicitly requests a private/personal theme, all theme edits and releases **MUST** target the **PUBLIC** theme repositories (`KakaoTalkTheme-RESCENE-*`) and be reflected in the public `frogrizzly.github.io` Gallery.
- Public theme repositories MUST include full `CREDITS.md` attribution for every included image.
- Private/personal theme repositories (`private: true` or `theme-manifest.json` `visibility: "private"` / `hidden: true`) **MUST** remain excluded from `public/gallery-index.json` and the public Gallery UI.

## 3. Mandatory Validation Zero-Warning Gate (`테마 검증 결과 필수 대응`)
- Every theme release **MUST** pass ALL three checks with **`errors: 0` AND `warnings: 0`** before pushing:
  1. `validateArchiveBytes` on iOS `.ktheme`
  2. `validateArchiveBytes` on Android Gradle project
  3. `validateThemeProject` on the Studio project restored via `importKthemeFromBytes`
- Never ignore or ship a theme with a contrast, bubble-separation, cap-inset, or asset warning. Fix the underlying palette/asset and re-verify.
