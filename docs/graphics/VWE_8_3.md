# VWE 8.3: light and shade

Before: walls turned away from the sun were nearly as bright as sunlit ones
(Ascent High: shaded wall 107, sunlit wall 159 of 255), and every shaded wall had
the same value whichever way it faced. The hemisphere sky light only knows up and
down, so on vertical faces it adds the same amount everywhere, and it was strong
next to the sun (sky 1.04 against sun 3.3).

Pictures: `img/vwe8.3.jpg` (Ascent High, Haven High, Split Medium, Ascent Low;
left before, right after).

After:

- Sun against sky (`config/unrealLook.ts`, `LIGHT_BALANCE`): above Minimum the
  sun is 1.2x, the sky light (hemisphere and reflection capture) 0.7x and the
  cool fill 1.2x. Low, which has no reflection capture, keeps 0.82x sky. The
  presets with a capture raise exposure from 0.85 to 0.885 so their mean
  brightness stays about where it was (-7% to +1% over the 4 maps). Set in
  `RangeRenderer.applySettings` before the capture and the sky-light bake read
  the lights.
- Sky side (`SkyOcclusion.ts`, `SKY_SIDE`): a clear sky is brighter on the sun's
  side, so sky light on a static vertical face is scaled by
  1 + 0.3 x (horizontal normal . horizontal sun direction), per vertex.
  Shaded walls now differ by which way they face. Floors are unchanged.
- Result, Ascent: shaded wall 107 -> 74 (High), 77 -> 49 (Low); sunlit wall and
  sunlit floor unchanged within 2%.
- Minimum is pixel-identical on Ascent, Bind, Haven and Split (its scales are 1
  and it has no sky-light patch).
- Cost on Low (SwiftShader, 960x540, 5-7 runs): Ascent -4% and +8% in two
  rounds, Haven -1.5%, Split +1.7%: within this box's noise. The change is the
  same lights and one more per-vertex value and multiply.

Not checked on real GPUs.

Tests: `vwe-light-shade.test.ts`, `graphics-unreal-look-1251.test.ts`.
