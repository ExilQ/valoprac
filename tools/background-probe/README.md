# Background probe

Software renderer used for the 13.11 background comfort pass
(`docs/BACKGROUND_COMFORT_13.11.md`). Nothing here ships: `tools/` is outside
`src`, so the build, tsc and vitest ignore it.

`scene.test.ts` draws one view per map on the CPU (no WebGL or browser needed):
the map's walls, cover and floor with the arena palette, the painted sky, the
sun with hard shadows, hemisphere fill, linear fog, Khronos neutral tone mapping
and a standing training bot. It writes `{map}.rgb`, `{map}.role` (which
pixel is sky, wall, floor, cover, ring around the bot or bot) and `{map}.json`.
It approximates the game's look; it is not a screenshot of the WebGL renderer.

```
mkdir -p src/tests/_probe && cp tools/background-probe/scene.test.ts src/tests/_probe/
MAPS=garage,site,long,ascent,breeze,icebox,sunset,lotus,duel OUT=/tmp/bg W=640 \
  pnpm exec vitest run src/tests/_probe/scene.test.ts
rm -rf src/tests/_probe
```

Add `TONE=vivid` to render the earlier look instead of the default `comfort`. Metrics in the doc are relative
luminance and WCAG contrast measured on those images: bot pixels against the
ring of background pixels around the bot, the default crosshair against the
same ring, chroma of wall and sky pixels in OKLab, and the share of background
pixels brighter than luminance 0.6.
