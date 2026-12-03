# 12.62 전체 코드 점검 4차 기록

1~3차 점검이 코드 읽기와 단위 테스트 중심이었기 때문에, 4차는 **배포물 그대로를 실제 브라우저에서 실행**하는 검사를 더했습니다. 대상은 `wrangler dev`로 띄운 `build:cloudflare` 결과물(실제 Worker 헤더·CSP 포함)이고, 브라우저는 헤드리스 Google Chrome(SwiftShader WebGL)입니다.

## 1. 실행 검사

| 검사 | 방법 | 결과 |
|---|---|---|
| 세션 반복·메모리 | 8개 모드를 열고 → 포인터 잠금 → 이동·점프·사격 → 저장 없이 나가기, 3회 반복. 매 회 GC 후 JS 힙 측정 | 14.6 → 15.5 → 15.5MB, 증가 없음. 페이지 오류 0, WebGL 컨텍스트 경고 없음 |
| 링크 크롤 | 빌드된 모든 HTML에서 시작해 내부 링크 81개 페이지 방문 | 깨진 링크 없음. 구글 확인 파일에서 `/favicon.ico` 404 발견 → 수정 |
| 콘솔 | 모든 실행 중 콘솔 오류·경고 수집 | 모든 페이지에서 `Permissions-Policy: Unrecognized feature 'bluetooth'` → 수정 |
| 접근성 | axe-core 4로 30개 페이지 + 메뉴·설정·일시정지·게임 중·결과 화면 | 수정 전: 레이블 불일치(심각) 4종, 제목 순서 2곳. 수정 후 0건 |
| 휴대폰 레이아웃 | 390×844에서 가로 넘침 검사 | 맵 페이지 결투 봇 스타일 선택 상자가 12px 넘침 → 수정 |
| 리플레이 | 세션 녹화 → 결과 → 리플레이 열기 → 무결성 검사, 이후 `Math` 함수를 1+2⁻⁵⁰로 흔들고 재검사 | 둘 다 통과(12.61 이식 수학이 브라우저에서도 동작) |
| GPU 읽기 | 콘솔의 `GPU stall due to ReadPixels` 원인 추적 | 맵 로드 때 한 번 하는 반사 캡처 밝기 측정(`UnrealLook.meanLuminance`). 매 프레임이 아니라 문제 아님 |

## 2. 수정
- `worker/headers.js`, `public/_headers`: Permissions-Policy에서 `bluetooth=()` 제거. 크롬이 모르는 기능이라 매 페이지 콘솔 오류였고, 막는 효과도 없었습니다.
- `worker/cloudflare.js`: `/favicon.ico` → `/favicon.svg` 301 (+ 테스트 2개).
- `src/ui/precisionUtility.css`: 선택 상자 `max-width:100%`.
- `src/app/App.tsx`, `public/review/index.html`, `src/ui/SessionHighlights.tsx`: 접근 가능한 이름이 보이는 글자를 포함하도록(WCAG 2.5.3, 음성 조작 사용자가 보이는 글자로 누를 수 있음).
- `src/ui/Results.tsx`: h1과 분석 카드(h3) 사이에 화면 낭독기용 h2 ‘상세 분석’. `src/ui/NativeClientPanel.tsx`: 언리얼 페이지에서는 `aria-level=2`(태그는 h3 유지 — 카드 스타일 규칙이 h3에 많이 걸려 있어 모양을 바꾸지 않기 위함).
- `scripts/package-unreal.mjs`: `python3` → `python` 순으로 찾고, 없으면 분명한 오류.

## 3. 고치지 않고 기록한 것
- **‘가장 빠른 머리 재획득’ 측정**: 표적이 방향을 바꾼 뒤 조준선에 머리가 들어오면 기록되므로, 마우스를 움직이지 않아도 표적이 스스로 지나가면 재획득으로 잡힙니다(실험에서 사격만 한 세션에 0.7초 재획득 표시). 이 값은 리플레이 체크섬에 포함되어 바꾸려면 시뮬레이션 규칙 버전을 올려야 하므로, 다음 규칙 개정 때 ‘방향 전환 후 조준 입력이 있었을 때만’으로 고치는 것을 제안합니다.
- **Cloudflare 자동 빌드 실패**: 12.45 이후 모든 커밋에서 실패합니다. 깨끗한 클론에서 같은 Node 24.22.1·pnpm 11.25(Cloudflare 빌드 이미지 기본값과 동일)로 `build:cloudflare`와 `wrangler deploy --dry-run`이 성공하므로 저장소 내용보다는 대시보드 빌드 설정(배포 명령·토큰·루트 경로) 쪽으로 보입니다. 빌드 로그 확인이 필요합니다.
