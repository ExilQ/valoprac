# Engine probes (VWE 1)

Measurements behind the engine design (Claude Doc "VALOPRAC 웹 엔진 설계 (VWE 1)").
They run in Node without a GPU, so they measure CPU work and scene contents,
not GPU time. GPU time comes from the in-game overlay: Settings → Advanced →
"엔진 단계별 시간 표시".

```
pnpm probe:engine                                   # both probes below
node tools/engine-probe/glb-stats.mjs public/models/**/*.glb   # triangles, vertex bytes, images per GLB
```

- `sim-tick.probe.ts`: cost of one 120 Hz simulation tick on five maps (median and worst after warm-up).
- `scene-stats.probe.ts`: builds the real RangeRenderer on a fake WebGL context for every preset
  and map, and counts in-view draws and triangles for the world, the shadow map and the viewmodel.
  GLB assets (characters, HD guns) do not load in Node, so their triangles are not in these counts;
  use `glb-stats.mjs` for them.

Baseline (production 13.0.9, 2026-12-15): tick 53–249 µs median (moving, strafing, firing); 1080p world 23–65 draws,
6.7k–65k triangles; HD guns 96k–358k triangles each with float32 vertex data.
