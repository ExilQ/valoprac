# 13.23 draft: heavier gunshots, and a lighter simulation

Release notes draft and measurements. The version is not bumped here: patch numbers must be contiguous
(`patch-notes.test.tsx`) and 13.21 and 13.22 belong to pull requests 94 and 97, which are not merged yet.
Once they are, copy "Changes" and "Details" to `docs/releases/v13.23.md` and the Korean text below to `patchNotesData.ts`.

Every gun now lands as one heavy, full shot, and matches with bots cost the processor about half as much.

## Changes

- All 20 guns have a new first-person shot: a heavier blow that drops in pitch, closes quickly, and lands the bolt as a second beat on guns whose action cycles.
- Every gun has its own low end, higher than before, where headsets can play it. Less harsh treble.
- Silenced guns stay soft, and enemy gunfire is unchanged, so it still tells you which gun is shooting and from where.
- The simulation runs up to twice as fast on maps with armed bots, which leaves more time for frames on slower computers.
- Movement, hit detection and recorded replays give exactly the same results as before.

## Details

- Sound (`synthesis.ts`, `SHOT_FEEL`): on 13.20, 120–400 Hz sat 3–8 dB under the mid band, the weight sat at 35–60 Hz on most guns, the pitch did not drop, and shots washed out over 90–500 ms.
  A first-person shot now has a centred low-mid burst and one tone that falls to the gun's own `low` within some 20 ms, saturated together; the body and the top close after `hold`; the action closes 30–70 ms after the shot.
  Tones, burst and bolt are synthesized from the gun's own recipe; no recordings.
- What "springy" was taken to mean comes from written sound-design guides (a pitch drop in the first 20–30 ms, tight layers, the action 30–80 ms after the blast), not from measuring another game. One hobby FFT of CS2 puts the AK-47 near 127 Hz,
  the AWP near 69 and the Desert Eagle near 48; it was used as a hint for rifles, snipers and the Sheriff, not as a target to match.
- Four-variant means, 13.20 to now. Time to fall 20 dB: Vandal 207 to 133 ms, Phantom 118 to 79, Sheriff 333 to 214, Operator 506 to 356, Odin 176 to 101. Pitch of the first 10 ms over 30–60 ms: 0.7–1.2 to 1.1–2.0.
- Through the game's compressor, limiter and reverb at the default volume, the average level of a string of shots moved by -2.6 dB (Bucky, whose tail is shorter) to +3.9 dB (Stinger); the peaks stay under -6 dBFS. Enemy shots are bit-identical.
- Checked by measurement, not by listening tests.
- Simulation: bots solved their arm reach with a 24-step search that measured sines and cosines at every step, and wrote every trial pose to the scene. The closed form now picks each step, only the final pose is written,
  and hit tests skip body parts the shot's line clearly misses.
- Mean tick cost, two interleaved runs against 13.20 in Node: complex 256–278 to 108–128 µs, bind 155–169 to 68–81, ascent 156–157 to 78–79, duel 65–72 to 44–47. The open range and the tactical course changed by less than the runs vary.
- State hashes over 2,400 ticks (positions, every bot joint matrix, hits, tracking) match 13.20 on seven setups. No new simulation rules; recorded replays keep their version.
- Movement check: 1.04 million random ticks on 31 maps and 324,000 bot ticks on 18 maps found no wall penetration, speed-cap breach or teleport, so the movement rules were left as they are.
- Tests: `gunshot-feel-1323`, `sim-cost-1323`.

## Korean patch entry

- 제목: 묵직하고 쫀득한 총소리, 가벼워진 시뮬레이션
- 설명: 모든 총이 한 덩어리로 묵직하게 울리고, 봇이 있는 경기의 연산 비용이 절반 수준으로 줄었습니다.
- 총 20종의 1인칭 총소리를 새로 만들었습니다. 묵직하게 때리면서 음정이 툭 떨어지고, 질질 끌지 않고 닫히며, 자동으로 노리쇠가 움직이는 총은 '착' 하는 두 번째 박자가 붙습니다.
- 총마다 저음의 위치가 다르고, 전보다 높여 헤드셋에서도 묵직함이 잘 들립니다. 귀를 찌르는 고음은 줄었습니다.
- 소음기 총은 부드러움을 유지합니다. 적 총소리는 그대로라서 어떤 총을 어디서 쏘는지 전처럼 구분할 수 있습니다.
- 무장한 봇이 있는 맵에서 시뮬레이션이 최대 2배 빨라져, 느린 컴퓨터에서 화면을 그릴 시간이 늘었습니다.
- 이동, 명중 판정, 저장된 리플레이의 결과는 전과 완전히 같습니다.
