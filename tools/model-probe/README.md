# Model probe tools

Tools used for the 13.06 viewmodel audit (`docs/model-audit/MODEL_AUDIT_13.06.md`).
None of this ships: `tools/` is outside `src`, so the build, tsc and vitest ignore it.

## Probe page
Start the dev server, then open `http://localhost:4199/tools/model-probe/model.html?...`.
The page sets `document.title='ready'` after the first frame.

```
pnpm exec vite --port 4199 --strictPort
```

Main query parameters:
- `id` weapon id: rifleA, rifleB, operator, sheriff, knife, or an arsenal id
  (classic, shorty, frenzy, ghost, bandit, stinger, spectre, bucky, judge, bulldog,
  guardian, warden, marshal, outlaw, ares, odin). `skin` for knives.
- `view=o` orbit view; `orbit=az,el,dist` (degrees, metres); `at=x,y,z` look-at point.
  Without `view=o` the first-person camera is used (`fov`).
- Pose: `equip` (0 = rest, 1 = start of the draw), `reload` (0..1), `ads`, `kick`, `trig` (trigger press 0..1),
  `phase` (pump/bolt action), `bolt` (operator bolt cycle, 0..1), knife `atk=slash|stab`, `ph`, `combo`, `draw`.
- `game=1` applies the renderer's magazine rule; `hands=1` hides the gun.
- `hide=a,b` hides gun meshes whose name starts with `a` (or whose parent group is `a`, e.g.
  `magazine`, `action`, `sights`, `batched`); `ds=1` draws the gloves double-sided (a mesh that looks
  different with it has faces wound the wrong way).
- `hd=1` puts the high-detail file on the gun (`wait` ms for its textures, default 2500).
- `nohands=1` hides the arms, to look at the gun alone.
- Lighting: `tm` (Neutral tone mapping exposure), `env`/`envs`/`envi` (environment map),
  `min=1` with `lift` (Minimum preset Lambert swap), `hemi`/`ground`, `fill`/`fillc`, `bg`.

`bot.html` renders the third-person defender holding its weapon; `run=speed,phase` (m/s, radians) poses an
unarmed bot mid-stride instead (no weapon). `crouch=0..1` crouches the bot before it takes the hold.
`world.html` renders it under the game's world lights and surface materials: `preset=low|minimum|medium`,
`map` (arena light), `gun`, `pose`, `hide=body|gun`, `bg=16711935` (magenta, skipped by `luminance.py`), `lift`.

## Screenshots
```
xvfb-run -a -s "-screen 0 1920x1080x24" node tools/model-probe/mshot.cjs out.png "id=rifleA&view=o&orbit=90,10,.32&at=0,-.06,.05"
```
Without an X server set `HEADLESS=1`. `python3 tools/model-probe/mgrid.py grid.png a.png b.png c.png d.png`
tiles shots two per row. `luminance.py` / `luminance-error.py` compare renders (magenta is ignored).

Live play (Playwright, dev server on 4199): `gun-live.cjs lang tag gun...`,
`knife-live.cjs lang skin tag [button]`, `preset-live.cjs preset skin gun...`.

## Geometry probes
`probes/*.test.ts` import from `../../engine/...`, so copy them into `src/tests/_probe/`
to run, and delete that folder before `pnpm build` (it is not part of the suite):

```
mkdir -p src/tests/_probe && cp tools/model-probe/probes/*.ts src/tests/_probe/
IDS=rifleA,odin OUT=/tmp/fpen.txt pnpm exec vitest run src/tests/_probe/fpen.test.ts
rm -rf src/tests/_probe
```
- `fpen`: share and depth of each glove's vertices inside the gun, per bone, at rest.
- `recpen`: the same through the reload (`PH=.2,.5,1`).
- `gunin`: points on the gun's surface inside each glove (the reverse of fpen), by part and depth.
- `bothands`: the third-person defender's hands against the weapon it holds, over arm poses.
Console output is hidden in vitest, so results go to the file in `OUT`.

`long-lines.cjs` lists changed `src` files whose lines over 200 characters exceed the
baseline in `src/tests/fixtures/long-lines-baseline.json` (the golden-refactor-1261 test).

`knives.html` tiles the knife and sword designs, alone or held (`hands=1`); its parameters are listed at the top of the file.
