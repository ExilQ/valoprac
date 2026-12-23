# 13.23 draft: heavier gunshots, and a lighter simulation

Release notes draft and measurements. The version is not bumped here: patch numbers must be contiguous
(`patch-notes.test.tsx`) and 13.21 and 13.22 belong to pull requests 94 and 97, which are not merged yet.
Once they are, copy "Changes" and "Details" to `docs/releases/v13.23.md` and the Korean text below to `patchNotesData.ts`.

Every gun now lands as one heavy, full shot, and matches with bots cost the processor about half as much.

## Changes

- All 20 guns sound heavier and fuller: more low-mid weight behind every shot, a tighter blast and less harsh treble.
- The Vandal and the Operator carry their weight higher in the low end, where headsets can play it.
- Silenced guns stay soft, and enemy gunfire is unchanged, so it still tells you which gun is shooting and from where.
- The simulation runs up to twice as fast on maps with armed bots, which leaves more time for frames on slower computers.
- Movement, hit detection and recorded replays give exactly the same results as before.

## Details

- Sound (`synthesis.ts`, `weightOf`): on 13.20, 120–400 Hz, the band that reads as mass, sat 3–8 dB under the mid band, so shots were loud but thin.
  A first-person shot now adds a centred low-mid pressure burst and a falling knock under the recipe's own layers, saturates the sum so it is dense rather than spiky, and cuts round 2.7 kHz. All of it is synthesized; no recordings.
- Against 13.20 at equal peak, averaged over the variants: 120–400 Hz is up 2–10 dB, 2–5 kHz down 3–6 dB. Through the game's own compressor, limiter and reverb at the default volume, the body (20–60 ms) of the eight guns
  measured moved by -1.0 to +3.2 dB and their overall level by -0.5 to +2.6 dB; the light guns gained the most.
- The Vandal's low end is centred at 110 Hz (was 60) and the Operator's at 65 Hz (was 40), for the player's own shots only: that is where headsets and small speakers still carry weight.
  The punch and the knock share one pitch there, because two tones a few hertz apart cancelled each other.
- An earlier version on this branch put a sharp front on the shot. It hit early but stuck out over its own body, and was replaced. Checked by measurement, not by listening tests.
- Simulation: bots solved their arm reach with a 24-step search that measured sines and cosines at every step, and wrote every trial pose to the scene. The closed form now picks each step, only the final pose is written,
  and hit tests skip body parts the shot's line clearly misses.
- Mean tick cost, two interleaved runs against 13.20 in Node: complex 256–278 to 108–128 µs, bind 155–169 to 68–81, ascent 156–157 to 78–79, duel 65–72 to 44–47. The open range and the tactical course changed by less than the runs vary.
- State hashes over 2,400 ticks (positions, every bot joint matrix, hits, tracking) match 13.20 on seven setups. No new simulation rules; recorded replays keep their version.
- Movement check: 1.04 million random ticks on 31 maps and 324,000 bot ticks on 18 maps found no wall penetration, speed-cap breach or teleport, so the movement rules were left as they are.
- Tests: `gunshot-weight-1323`, `sim-cost-1323`.

## Korean patch entry

- 제목: 묵직하고 꽉 찬 총소리, 가벼워진 시뮬레이션
- 설명: 모든 총이 한 덩어리로 묵직하게 울리고, 봇이 있는 경기의 연산 비용이 절반 수준으로 줄었습니다.
- 총 20종의 소리가 더 묵직하고 꽉 찹니다. 중저음이 두꺼워지고 폭발음이 단단해졌으며, 귀를 찌르는 고음은 줄었습니다.
- 밴달과 오퍼레이터는 저음의 중심을 올려 헤드셋에서도 묵직함이 잘 들립니다.
- 소음기 총은 부드러움을 유지합니다. 적 총소리는 그대로라서 어떤 총을 어디서 쏘는지 전처럼 구분할 수 있습니다.
- 무장한 봇이 있는 맵에서 시뮬레이션이 최대 2배 빨라져, 느린 컴퓨터에서 화면을 그릴 시간이 늘었습니다.
- 이동, 명중 판정, 저장된 리플레이의 결과는 전과 완전히 같습니다.
