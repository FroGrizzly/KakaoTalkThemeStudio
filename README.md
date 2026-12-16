# KakaoTalk Theme Studio

GitHub Pages 정적 웹 환경만으로 동작하는 카카오톡(iOS `.ktheme` / Android) 테마 제너레이터·미리보기·검증기입니다.  
모든 생성·크롭·얼굴 인식·검증 로직은 브라우저 내부에서만 실행되며 파일은 외부 서버로 전송되지 않습니다.

- 배포 URL (GitHub Pages): `https://frogrizzly.github.io/KakaoTalkThemeStudio/`

## 주요 기능

### 1. 통합 테마 스튜디오
- 실시간 6화면 프리뷰: 친구 목록, 채팅 목록, 대화방, 암호 잠금화면, 테마 목록, Android 스플래시를 `iOS` / `Android` / `비교` 뷰로 확인합니다.
- 시각 검증 오버레이: 선택(Pressed) 상태, iOS 1x Edge-Inset / Android 9-Patch 가이드라인, WCAG 2.1 명암비 수치를 화면 위에 표시합니다.
- 색상·메타·말풍선 편집: 4종 내장 프리셋(WCAG 통과), 실행 취소/다시 실행, `localStorage` + `IndexedDB` 자동 저장을 지원합니다.
- 실시간 코드 미리보기: `KakaoTalkTheme.css`, `colors.xml`, `strings.xml`, `AndroidManifest.xml`, `app/build.gradle`을 즉시 확인하고 복사합니다.

### 2. 공식 스펙 기반 이미지 크롭 및 얼굴 찾기 중앙 정렬
- 공식 이미지 슬롯 규격 대응: 테마 대표 아이콘(`162×162` / `192×192`), 기본 프로필(`360×360` / `240×240`), 대화방·메인·암호 잠금화면 배경(`1125×2436` iOS / `1080×1920` Android), Android 전용 스플래시, 하단 탭바 배경·5종 아이콘, 말풍선(Android `.9.png` 1px 테두리 자동 래핑).
- 안전 영역·마스크 가이드: 대표 아이콘/프로필 스쿼클 마스킹, 암호 잠금화면 하단 44% 키패드 가림 영역, iOS/Android 9:16 이중 영역 표시.
- 클라이언트 얼굴 찾기 중앙 정렬: 자체 호스팅 MediaPipe BlazeFace(CPU/WASM)로 눈 위치와 머리 여백을 반영해 중앙 또는 안전 영역 중앙에 자동 정렬합니다. 다중 인물 선택(`얼굴 1`, `얼굴 2`, `전체 포함`), 캐릭터·반려동물용 피사체 중심 추정, 직접 중심 찍기를 지원합니다.
- `@3x`/`@2x` 및 `xxhdpi`/`xhdpi` 자동 다운스케일과 `IndexedDB` 원본 캐시 기반 무손실 재크롭을 지원합니다.

### 3. 테마 갤러리 및 리포 등록 (Swift Package Index 방식 · GitHub Pages + CI)
- `registry/themes.json`에 공개 테마 리포 URL(`https://github.com/<owner>/<repo>.git`)을 알파벳 순으로 추가해 PR을 열면 `validate-registry.yml`이 JSON 정렬·중복 검사와 원격 `.ktheme` 검증(오류 0건)을 자동 실행합니다.
- `main` 머지 및 매일 정각 스케줄(`deploy-pages.yml`)로 CI가 `public/gallery-index.json`을 정적 빌드해 GitHub Pages에 배포하므로, 브라우저에서 GitHub API 호출 제한 없이 갤러리를 탐색하고 원클릭으로 스튜디오·검증기에서 열 수 있습니다.
- 딥링크 지원: `?repo=owner/repo`, `?theme=<slug>`, `?ktheme=<raw_url>`, `?mode=gallery|validator`.

### 4. 클라이언트 내보내기 및 파일 검증기
- iOS `.ktheme`: `KakaoTalkTheme.css` + `Images/` 루트 평탄화 구조로 패키징합니다.
- Android Gradle 프로젝트 ZIP: `AndroidManifest.xml`, `colors.xml`, `strings.xml`, `drawable-xhdpi`/`xxhdpi`, `.9.png` 말풍선과 선택형 `.github/workflows/build-apk.yml`을 포함합니다.
- 파일 검증기(`.ktheme` · Android ZIP · `.apk`): 구조, 패키지 ID, CSS/XML 문법, PNG 해상도·`@2x`/`@3x` 비율·9-Patch 테두리, 컴파일 APK의 바이너리 `AXML`·`npTc` 청크·서명 블록 정적 확인, WCAG 2.1 명암비 검사 및 Markdown/JSON 리포트 저장을 지원합니다.
- Studio는 말풍선·목록·하단 탭·암호 표시의 기본색과 상태색 차이가 ΔE 8 미만이면 경고합니다. ΔE 8은 Studio 자체 기준입니다. 모든 탭이나 암호 표시를 이미지로 지정한 경우 해당 색상 검사를 생략합니다.
- iOS 파일 검증기는 기본 이름 규칙을 따르는 첫 말풍선과 연속 말풍선의 일반·선택 이미지 중앙 색상을 배율별로 비교합니다. 선택한 말풍선의 글자 대비가 4.5:1 미만이면 경고합니다. 사진이나 패턴이 있는 말풍선은 실제 기기에서도 확인하세요.
- 갤러리 CI는 iOS 파일과 복원한 Studio 프로젝트에 오류나 경고가 있으면 배포를 중단합니다.

#### iOS 대화방 리퀴드 글래스

스튜디오의 대화방에서 iOS 또는 비교를 선택하고 **리퀴드 글래스** 스위치로 상단과 입력창을 비교하세요. 전체보기에서도 같은 스위치를 쓸 수 있습니다. 선택은 이 브라우저에만 저장되며 테마 파일에는 포함되지 않습니다.

- `pnpm lint:glass`는 갤러리 인덱스의 등록 테마와 내장 프리셋을 검사합니다. `pnpm lint:glass path/to/theme.ktheme`은 지정한 로컬 파일만 검사합니다.
- 검사는 스위치 위치와 관계없이 일반 입력창, 50% 반투명 입력창, 대화방 색에 밝거나 어두운 틴트를 45% 적용한 배경을 비교합니다. 입력 글자색은 `-ios-button-text-color`를 사용합니다.
- 배경 이미지가 있으면 키보드가 열린 위치와 닫힌 위치에서 가로 6개 구역의 평균색도 검사합니다. 화면 높이의 55.5%, 88%, 93% 지점을 사용합니다. 실제 효과는 기기와 화면 비율에 따라 달라집니다.
- 예상 대비가 한 곳이라도 4.5:1 미만이면 경고합니다. 등록 테마의 필수 표본을 읽지 못해도 갤러리 검사를 통과할 수 없습니다.

## 로컬 개발 및 테스트

```bash
pnpm install
pnpm dev      # 로컬 개발 서버
pnpm test     # Vitest 단위 테스트
pnpm build    # 프로덕션 정적 빌드 (dist/)
```

## GitHub Pages 배포 설정

저장소 **Settings → Pages → Build and deployment → Source**를 **GitHub Actions**로 설정하면 `main` 브랜치 푸시 시 `.github/workflows/deploy-pages.yml`이 테스트·빌드·배포를 자동 수행합니다.
