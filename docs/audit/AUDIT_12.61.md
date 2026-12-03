# 12.61 약점 보강 검증 기록

대상: [CODEBASE_ASSESSMENT_12.60](CODEBASE_ASSESSMENT_12.60.md)의 약점 목록. CI 부재와 릴리스 공백은 12.60(PR #25)에서 이미 고쳤습니다.

## 1. 브라우저 간 리플레이 결정성 — 실제 위험, 고침

**검증.** ECMAScript는 `Math.sin/cos/tan/asin/acos/atan/atan2/exp/log/pow/hypot`의 정밀도를 "구현이 근사"하도록 둡니다. V8(크롬·엣지·노드)은 FreeBSD msun(fdlibm) 이식을 쓰고, SpiderMonkey·JavaScriptCore는 다른 구현을 쓸 수 있어 마지막 비트가 다를 수 있습니다. 시뮬레이션은 120Hz에서 이 값을 수천 번 누적하므로 1ulp 차이가 체크섬 불일치로 커질 수 있습니다. 실험: 네이티브 함수를 `×(1+2⁻⁵⁰)`로 흔들면 기존 방식 세션의 체크섬이 바뀌었습니다(=브라우저 차이에 민감함을 재현).

**수정.**
- `src/engine/math/portable.ts`: fdlibm/FreeBSD 알고리즘을 바이트 순서를 명시한 DataView로 이식. sin·cos·tan·asin·acos·atan·atan2·exp·log·hypot은 V8과 비트 단위로 같고, pow는 V8과 최대 1ulp 차이라 이식 모드 전용으로만 씁니다.
- `src/engine/math/deterministic.ts`: 시뮬레이션 호출 동안 전역 `Math` 함수를 이식판으로 바꾸고(three.js 내부 계산 포함), 깊이 카운터로 재진입을 허용하며 예외가 나도 원래 함수를 복원합니다. 시뮬레이션 코드의 `**`는 `square`/`simPow`로 바꾸고 AST 검사 테스트로 금지합니다.
- 리플레이 헤더 `mathVersion: 'portable-1'`. 헤더가 없는 예전 리플레이는 네이티브로 검증하고, 실패하면서 현재 엔진이 V8과 다르면 크롬 기준(이식판 + 네이티브 pow)으로 한 번 더 검증합니다.

**증명(테스트 `portable-math-1261`).**
- 무작위 입력·경계값·임계값에서 V8과 비트 동일(삼각함수는 |x| < 823,550 범위, 시뮬레이션 값은 이보다 훨씬 작음), 스펙 특수값, 고정 골든 16진수 값.
- 섭동 독립성: 네이티브 함수를 흔들어도 이식 모드 세션(range·duel·complex 총격전·ascent)의 체크섬이 그대로이고, 네이티브 모드는 바뀜.
- 이식 모드로 녹화한 리플레이는 섭동 환경에서도 검증 통과. 예전 네이티브 리플레이는 섭동 환경에서 `chromiumMath`로 재현.
- 성능: 틱당 네이티브·이식 모두 약 0.04–0.09ms.
- **실제 엔진 차이 확인**: 같은 duel 시나리오를 네이티브 수학으로 돌리면 로컬 Node 22와 CI Node 24(다른 V8 버전)의 체크섬이 달랐습니다(`4d416a61…` vs `c701cc3d…`). 이식 수학으로는 두 환경 모두 `4d416a61…`로 같아, 골든 테스트를 이식 모드로 고정했습니다. 같은 크롬 계열끼리도 버전에 따라 네이티브 결과가 달라질 수 있다는 뜻이며, 이식 수학이 이를 없앱니다.

## 2. 거대 함수 — 고침(핵심 3개), 나머지는 기록

- `Simulation.step` → `stepRoundGate / stepAim / stepMovement / settlePendingBrakeShot / stepTargets / stepCombat / stepWeapons`. 플레이어 사망 시 틱을 즉시 끝내던 조기 반환은 `stepCombat`의 반환값으로 보존.
- `validateReplay` → `validateHeader / validateCommands / validateCheckpoints / validateOutcome`(명령 틱 합계 검사 추가).
- `analyzeAim` → 단계별 클로저 4개.
- **동작 동일성 증명**: 분리 전 production 코드와 14개 상황(사망 2개 포함)에서 최종 체크섬이 같음을 확인하고 `golden-refactor-1261`에 고정.
- 남은 큰 함수: `botMovementStyles.step`(복잡도 120), `tacticalArchitecture`(108, 렌더), `sanitizeSettings`(86), `fireShot`(82), `Movement.step`(71). 판정·이동에 직결되어 골든 고정 범위를 넓힌 뒤 나누는 것이 안전하므로 다음 단계로 둡니다.

## 3. 긴 줄 — 고침(자동·무손실), 증가 차단

- 한 줄에 붙은 문장·클래스 멤버 중 200자를 넘는 줄만 줄바꿈(TypeScript 파서 기반, 주석 사이는 건드리지 않음).
- 증명: 정리만 한 153개 파일은 production과 **문법 트리(노드 종류 + 토큰 텍스트) 완전 동일**. 의도적으로 고친 15개 파일은 토큰열 동일 검사 + 전체 테스트.
- 200자 넘는 줄 2,651 → 2,037. `golden-refactor-1261`의 래칫이 파일별 기준(`src/tests/fixtures/long-lines-baseline.json`)보다 늘거나 새 파일에 생기면 실패합니다. 외부 포매터는 의존성을 늘리지 않으려고 도입하지 않았습니다.

## 4. 계층 위반 — 고침

`GAME_VERSION`이 `aim/types`에 있어 `engine/replay`가 조준 분석 모듈에 의존했습니다. `src/config/version.ts`로 옮기고 `aim/types`는 재수출만 합니다.

## 5. 틱 따라잡기(spiral of death) — 실제 위험 아님, 변경 없음

고정 120Hz 루프가 밀린 틱을 따라잡을 때 한 틱 비용이 프레임 예산을 넘으면 악순환이 생깁니다. 측정한 틱 비용은 약 0.1ms로 8.33ms 예산의 약 1/80이며, `FixedClock`이 이미 프레임당 최대 120틱만 처리하고 나머지는 다음 프레임으로 넘기므로(`deferredTicks`) 수정하지 않았습니다. 최악의 경우(탭 복귀 등)에도 한 프레임 비용은 약 12ms로 묶입니다.

## 검증 명령
`tsc -b`, `pnpm test`(182 파일 / 1,798 테스트), `build:cloudflare`, `validate-release`, worker·pixel-streaming 노드 테스트, 응답 워커 빌드·검증.
