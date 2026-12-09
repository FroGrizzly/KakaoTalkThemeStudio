# KakaoTalk Theme Studio — Product Specification

> Compiled by `design-workbench` on 2026-12-09T11:28:21.320639Z.

## 30-Second Value Proposition
아이폰 Safari에서 30초 안에 테마를 고르고, 실시간 미리보기를 확인한 뒤 공유 시트로 바로 카카오톡에 적용하는 정적 웹 스튜디오

## Target Audience & Platforms
- **Audience**: 아이폰·안드로이드 카카오톡 테마 제작자 및 팬 테마 사용자
- **Platforms**: web
- **Slug**: `kakaotalk-theme-studio`

## Everyday Feel References
- 애플 기본 앱(사진·설정)의 한 손 하단 탭바와 깔끔한 인셋 그룹 카드
- 갤러리 카드에서 대화방·잠금화면 미리보기 썸네일이 아이폰 폭에서도 바로 보이는 구성
- 미리보기를 최우선으로 띄우고 상단 세그먼트로 [미리보기 · 편집 · 검증]을 전환하는 스튜디오

## Non-Negotiable Product Constraints
- iOS Safari 입력칸 자동 확대 금지 (모든 input·select 16px 이상)
- 모든 주요 버튼·탭 최소 44×44pt 터치 타깃 확보
- viewport-fit=cover + 100dvh + env(safe-area-inset-top/bottom) 완전 대응
- 상단 헤더 1줄 컴팩트화 + 하단 고정 탭바(갤러리 / 스튜디오 / 검증기)
- 갤러리 카드에서 아이폰 폭(375–430px)에서도 대화방·잠금화면 썸네일 상시 표시
- iOS 공유 시트(navigator.share)로 .ktheme 바로 카카오톡 전송 지원 (미지원 시 다운로드 폴백)
- 긴 패키지 ID(com.kakao.talk.theme.rescenemaypersonal) 및 버전 문자열 깨짐 금지

## Real Domain Copy & Stress Cases
- **Primary Action**: 카톡으로 바로 공유 (.ktheme)
- **Secondary Action**: 스튜디오에서 미리보기
- **Navigation**: 갤러리 · 스튜디오 · 파일 검증기
- **Long String Stress Test**: `com.kakao.talk.theme.rescenemay · RESCENE May · Portica Cream (v1.1.1) · rescene-may.ktheme · 5.53 MB`
- **Empty State**: 검색 조건에 맞는 테마가 없습니다 — 필터를 초기화하거나 GitHub 저장소 주소(owner/repo)를 입력해 바로 열어 보세요.
- **Error State**: 원격 테마를 불러오지 못했어요 — GitHub 저장소가 공개 상태인지, 또는 네트워크 연결 상태를 확인한 뒤 다시 시도해 주세요.
