# Minimum graphics preset — 12.45 (merged into the main line as 12.48)

Report: on an office PC at **Low**, characters and the map showed afterimages,
graphics broke up, and the frame rate stayed low. Request: a performance-only
tier that may simplify everything.

## What Low still drew

Low already disabled shadows, MSAA and post-processing, but every surface was
still a physically based `MeshStandardMaterial`: base, roughness and normal maps,
a specular lobe per light, plus the weapon's environment reflection, floor
contact discs under every target, distant architectural detail and the
multi-draw `BatchedMesh` character path.

The afterimages and break-up could not be reproduced here (no office GPU in this
environment). The usual causes on such machines are a frame rate far below the
display's refresh rate — each frame stays on screen for several refreshes and
LCD response turns motion into trails — and driver issues on old integrated GPUs
with newer WebGL paths such as multi-draw. Minimum addresses both: it removes
most per-pixel work and avoids the multi-draw path.

## Minimum

| | Low | Minimum |
|---|---|---|
| Render scale | 80 % | 67 % |
| Surfaces | PBR + 32 px maps | Lambert, flat colour, no maps |
| Environment reflection | weapon only | none |
| Shadows / MSAA / bloom / AO | off | off (not offered) |
| Floor contact discs and rings | on | off |
| Distant detail props | off | off |
| Characters | multi-draw batches when supported | instanced meshes (next session) |
| Enemy rim highlight | on | on (kept for readability) |
| Impact decals | 12 | 12 |

Software rendering (hardware acceleration off) now selects Minimum
automatically when automatic graphics is on; the benchmark measures Minimum
first and recommends it when even Low misses the display's frame budget.

Lambert stand-ins are created once per source material and restored exactly
when leaving Minimum; colour, emissive and opacity are copied every frame so hit
flashes and accents still show.

## Measurements

`dev/engine-audit.html`, Chrome + SwiftShader, 1366×768, 40 frames. Software
rendering: use the ratio only.

| Map | Low FPS | Minimum FPS | Low p99 | Minimum p99 |
|---|---|---|---|---|
| range | 29.3 | 46.1 | 51.1 ms | 35.4 ms |
| ascent | 34.1 | 60.8 | 40.4 ms | 32.3 ms |
| complex | 27.1 | 56.0 | 49.8 ms | 35.2 ms |

## Not verified

Real office integrated GPUs, and whether the afterimages had another cause (for
example a monitor overdrive setting). If they remain at Minimum, the in-game
frame display and the benchmark result are the next things to check.

## 독립 검증 (12.48 통합 전)

production에 먼저 병합된 커밋(`7ee8072`)을 따로 검증했습니다.

| 항목 | 결과 |
|---|---|
| `pnpm build` (테스트 1674개, 응답 워커 9.73MB / 10MiB) | 통과 |
| 맵 20개 × 최저·낮음: WebGL 오류, 준비 단계의 시뮬레이션 변경, 해제 후 누수 | 0 / 0 / 0 |
| 플레이 중 셰이더 컴파일 | 0 (셰이더 프로그램 36 → 30, 그리기 호출 최대 42 → 40) |
| 같은 해상도 FPS (SwiftShader, 1366×768, 렌더 배율 100% 고정) | 사격장 27–30 → 39–44, 어센트형 35–36 → 43–47, 복합 25–26 → 38 |
| 실행 중 낮음↔최저 전환 | PBR 재질 217개가 Lambert로 바뀌었다가, 원래 재질로 정확히 복원(재질 슬롯 428/428 일치). 해제 후 지오메트리·텍스처 0. 전환할 때 셰이더 6개가 한 번 컴파일됨 |
| 적 윤곽 강조(빨강) | 최저에서도 유지됨 |
| 리플레이 | 최저에서 녹화한 리플레이 검증 통과. 낮음과 같은 사격·명중 결과 |
| 설정 화면 (1366·390px) | 최저 선택·저장(렌더 배율 67%), 설명 표시, 가로 넘침 0, 콘솔 오류 0 |

통합하면서 고친 점:
- 품질 버튼 5개가 4+1로 줄바꿈되던 것을 한 줄 5칸으로 바꿨습니다.
- 12.45 지형 접촉 수정(`contact-v13`)과 낮음 품질 금속 바닥 반사를 최저 품질과 함께 적용했습니다. 최저에서는 금속 바닥에 환경 반사를 주지 않습니다(Lambert라 반사 없음).

남은 점(P2):
- 최저에서는 바닥 타일 이음매가 사라져 바닥이 단색입니다. 이동 속도 감각에 도움이 되는 시각 단서라, 필요하면 단색 위에 격자선만 남기는 방법이 있습니다.
- 사용하지 않는 32px 표면 텍스처(17개)가 여전히 생성됩니다. 메모리 영향은 작습니다.

