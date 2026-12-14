# VALOPRAC 12.50 — Unreal Engine for the High and Ultra tiers

Status: **designed and implemented in source; not compiled with UnrealBuildTool, not run on hardware.**
No client download is offered until the verification gates at the end pass.

## 1. Question

High and Ultra users have gaming PCs. Can Unreal Engine 5 give them better
lighting, shadows and materials than the Three.js renderer, without hurting the
thing an aim trainer exists for: input-to-photon latency and consistent frame
pacing?

## 2. Options reviewed

| Option | How it works | Latency | Cost | Verdict |
|---|---|---|---|---|
| UE5 web export | Compile UE to WebGL/WebGPU | — | — | **Not available.** UE 4.24 moved HTML5 out of the engine to an unsupported community plugin; UE5 has no supported browser target. |
| Pixel Streaming (existing `/unreal.html` path) | UE runs on a cloud GPU, video streamed over WebRTC | Encode + network + decode: typically 100–150 ms added versus local play | One cloud GPU per concurrent player | **Experimental only.** Unacceptable for flick and tracking training; paid GPUs need separate approval. Kept off. |
| **Native Windows client** | UE5 game runs on the user's own GPU; browser hands over data | Same as any local game | Free to run; UE royalty only above US$1M lifetime revenue | **Chosen** for High and Ultra. |

The browser stays the default and the source of truth. The native client is an
optional upgrade for people whose hardware can use it.

## 3. Architecture

```
Browser (source of truth)                 Native client (UE 5.7, Win64)
──────────────────────────                ─────────────────────────────
src/engine/tactical/levels.ts  ──export──▶ Content/Data/maps.json   ─▶ ARangeGeometry::BuildMap
src/config/weapons.ts          ──export──▶ Content/Data/*.json      ─▶ AValopracPawn weapons
Settings + selected weapon     ──download▶ valoprac-profile.json    ─▶ ValopracNative::LoadProfile
                                                                       ├─ ApplyQuality (High/Ultra)
                                                                       └─ Pawn: sensitivity, FOV, spawn
```

- `scripts/export-unreal-maps.mjs` loads the real TypeScript modules through
  Vite SSR and writes all 27 maps (768 obstacle boxes) — the same boxes used for
  browser collision and line of sight.
- The web UI's **훈련 프로필 내보내기** button (High/Ultra graphics settings and the
  rendering page) downloads `valoprac-profile.json`.
- The client reads `-profile=<path>`, or `Saved/valoprac-profile.json`.
  `-map=` and `-quality=` override single fields.
- The browser has no floor obstacle (ground is implicit at y = 0); the loader adds
  the same 15 cm slab the browser renderer draws over each map's `bounds`.
- With no profile (for example a Pixel Streaming worker) the client keeps its
  12.0.49 behaviour and builds the legacy range.

### Profile contract (schema 1)

```json
{"schema":1,"map":"long","weapon":"rifleA","quality":"ultra",
 "sensitivity":0.35,"adsSensitivity":1,"fieldOfView":103,"frameRateLimit":0,
 "source":{"app":"valoprac-web","version":"12.50"}}
```

Weapons the native port does not implement yet fall back to `rifleA`.

### Coordinate conversion

| | Browser | Unreal |
|---|---|---|
| Units | metres | centimetres |
| Forward | −Z | +X |
| Right | +X | +Y |
| Up | +Y | +Z |

`UE = (−z·100, x·100, y·100)`. Browser yaw 0 looks down −Z and positive yaw
turns toward −X (`forward = (−sin yaw, 0, −cos yaw)`), which is Unreal −Y, so
`UE yaw = −degrees(browser yaw)`. Both are asserted in
`src/tests/unreal-native-1250.test.ts`.

## 4. Rendering tiers

| Setting | High | Ultra |
|---|---|---|
| Scalability (`sg.*`) | 3 (Epic) | 4 (Cinematic) |
| Anti-aliasing | TSR | TSR |
| Global illumination | None (baked sky/ambient) | Lumen |
| Reflections | Screen space | Lumen |
| Shadows | Shadow maps | Virtual shadow maps |
| Motion blur / depth of field | Off | Off |
| Frame cap | `t.MaxFPS` from the profile (0 = uncapped) | same |

Motion blur and depth of field stay off on every tier: both smear targets,
which works against aim training. Lumen and virtual shadow maps are Ultra-only
because they cost several milliseconds per frame even on current GPUs; High is
aimed at holding high refresh rates on a mid-range gaming card (to be measured in phase 4).

## 5. Phases and gates

| Phase | Work | Gate |
|---|---|---|
| 1 Data parity (**done in 12.50**) | Map export, profile handoff, loader, quality tiers | `unreal-native-1250` test: obstacle counts, spawns, axis conversion |
| 2 Movement and collision parity | Native pawn must collide with map boxes and match browser speed, acceleration and jump curves | Replay the same input log in both; position error < 1 cm at 120 Hz over 60 s |
| 3 First build | `scripts/build-unreal-windows.ps1` or the manual `unreal-native` workflow on a self-hosted `[self-hosted, windows, unreal]` runner | UBT compile and cook succeed; client launches each map from a profile |
| 4 Hardware verification | Measure on real High/Ultra machines | Click-to-photon latency no worse than the browser on the same PC; 1% low fps ≥ monitor refresh on High |
| 5 Distribution | Signed installer, download link enabled in the web panel | Code-signing certificate, SmartScreen reputation, licence notices |

Until phase 4 passes the web panel shows **빌드 준비 중** and offers only the
profile export.

## 6. Licensing and distribution

- Unreal Engine EULA: free until a product earns US$1M lifetime gross, then 5%
  royalty on revenue above that. A free aim trainer owes nothing.
- The client must ship Epic's required notices; `THIRD_PARTY_NOTICES.md` needs an
  Unreal entry before distribution.
- Unsigned Windows executables trigger SmartScreen warnings. Buy an OV/EV
  code-signing certificate before publishing a download.
- VALORANT is a Riot Games trademark; the native client uses the same original
  geometry and names as the browser build and no Riot assets.

## 7. Known gaps

- Not compiled. `ValopracNative.cpp` has only been reviewed, not built.
- Native movement does not yet collide with exported obstacles (phase 2).
- Weapons other than rifleA, rifleB and sheriff fall back to rifleA.
- Per-surface materials (`surface` field) are exported but the client uses one
  colour-keyed material per obstacle colour.

## Desktop build (December 2026)

The project now has two targets. `VALOPRAC` is the installable desktop client:
no Pixel Streaming plugin, an in-game pause menu (Esc) for map, primary weapon,
sensitivity, FOV and graphics tier, knife on slot 3 with the browser's slash/stab
rules, and the high-detail skinned `SK_FieldAgent` character (300k triangles,
exported from the browser model by `scripts/export-unreal-character.mjs`).
`VALOPRACStreaming` keeps the Pixel Streaming 2 bridge for the experimental
`/unreal.html` path. Build steps for the installer are in
[WINDOWS_INSTALLER.md](WINDOWS_INSTALLER.md). None of this has been compiled with
a real engine yet; phases 2 to 5 above still apply.

