# 13.23 draft: gunshots that hit, and a lighter simulation

Release notes draft and measurements. The version is not bumped here: patch numbers must be contiguous
(`patch-notes.test.tsx`) and 13.21 and 13.22 belong to pull requests 94 and 97, which are not merged yet.
Once they are, copy "Changes" and "Details" to `docs/releases/v13.23.md` and the Korean text below to `patchNotesData.ts`.

Every gun now strikes at the moment you fire, and matches with bots cost the processor about half as much.

## Changes

- All 20 guns hit harder: the loudest point of a shot now comes within 5 ms of the trigger instead of up to 38 ms, with a short low knock behind it.
- Heavy guns keep their weight, silenced guns stay soft, and enemy gunfire is unchanged, so it still tells you which gun is shooting and from where.
- The simulation runs up to twice as fast on maps with armed bots, which leaves more time for frames on slower computers.
- Movement, hit detection and recorded replays give exactly the same results as before.

## Details

- Sound (`synthesis.ts`, `impactOf`): measured on 13.20, the loudest sample came 3–38 ms in, the first 5 ms were quieter than the next 15 for most guns, and 120–400 Hz sat 3–8 dB under the mid band.
  A first-person shot now has a blast front over the saturated layers, a falling knock at 470–230 Hz and a body that settles behind the front. All of it is synthesized; no recordings.
- Through the game's own compressor, limiter and room reverb at the default volume, the first 6 ms gained up to 2.3 dB and the front-to-body contrast 1.6–2.6 dB on the eight guns measured, with peaks under -1.9 dBFS at full volume.
  The body of the heaviest guns is 1.5–2.1 dB quieter. Checked by measurement, not by listening tests.
- Simulation: bots solved their arm reach with a 24-step search that measured sines and cosines at every step, and wrote every trial pose to the scene. The closed form now picks each step, only the final pose is written,
  and hit tests skip body parts the shot's line clearly misses.
- Mean tick cost, two interleaved runs against 13.20 in Node: complex 256–278 to 108–128 µs, bind 155–169 to 68–81, ascent 156–157 to 78–79, duel 65–72 to 44–47. The open range and the tactical course changed by less than the runs vary.
- State hashes over 2,400 ticks (positions, every bot joint matrix, hits, tracking) match 13.20 on seven setups. No new simulation rules; recorded replays keep their version.
- Movement check: 1.04 million random ticks on 31 maps and 324,000 bot ticks on 18 maps found no wall penetration, speed-cap breach or teleport, so the movement rules were left as they are.
- Tests: `audio-impact-1323`, `sim-cost-1323`.

## Korean patch entry

- 제목: 타격감 있는 총소리, 가벼워진 시뮬레이션
- 설명: 모든 총이 쏘는 순간 바로 때리는 소리를 내고, 봇이 있는 경기의 연산 비용이 절반 수준으로 줄었습니다.
- 총 20종의 소리가 더 강하게 때립니다. 소리가 가장 큰 순간이 최대 38ms 뒤에서 발사 후 5ms 안으로 당겨졌고, 바로 뒤에 짧고 낮은 충격음이 붙습니다.
- 무거운 총은 묵직함을, 소음기 총은 부드러움을 유지합니다. 적 총소리는 그대로라서 어떤 총을 어디서 쏘는지 전처럼 구분할 수 있습니다.
- 무장한 봇이 있는 맵에서 시뮬레이션이 최대 2배 빨라져, 느린 컴퓨터에서 화면을 그릴 시간이 늘었습니다.
- 이동, 명중 판정, 저장된 리플레이의 결과는 전과 완전히 같습니다.
