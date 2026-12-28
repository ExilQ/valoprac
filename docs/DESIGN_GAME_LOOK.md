# Game look

Scope: the menu pages, the start and pause card, the results page and the in-game readouts. Rules of play,
routes, stored data and the list of trainings are unchanged.

| Before | After |
| --- | --- |
| Maps were shown only as small outlines | 34 pictures from the game's own renderer: behind the selected training, on every map card, on the start card |
| "Start training" was below the first screen at 1440x900 | It is on the first screen, under the picture |
| Korean text used the computer's own font, so headings had no real weight | Pretendard and, for the large numbers in play, Barlow Condensed, served from this site |
| Records, results and settings text touched the edge of its panel | One card: 1 px border, 12 px radius, 20 to 24 px padding |
| The results page opened with sharing | Numbers first, then the coach, then sharing (an accepted challenge stays on top) |
| Control hints in play were light letters on white keys in the light theme | Outlined keys in both themes |
| Hard frames and cut corners around the in-game readouts | Quieter panels (84% opaque) and larger time, ammo and health numbers |

## Rules to keep

- `src/ui/gameLook.css` is the last sheet of the main bundle. Lazy pages load theirs later, so rules here
  need `:root[data-theme]` to win.
- Text on a picture uses `--hero-ink` and `--hero-muted` on the dark scrim, in both themes.
- After a change to how a map looks run `node scripts/render-map-pictures.mjs [map,...]`. A new map needs a
  picture (tested); choose its camera in that script.
- The hearing room has no picture: its layout is part of the answer.
- `src/ui/fonts/fonts.css` is loaded after the page. The files are in `public/fonts` and cached for a year:
  give a changed font a new file or folder name.
- The lite copy (`docs/lite/README.md`) leaves out the pictures and the fonts: it has a 15 MB budget.

## Reflection capture

The tactical lab drew black on High and Ultra: its capture point lay exactly in the centre planes of the map, and
the pre-filtered capture held 23,766 NaN values. `arenaCapturePosition` stands 9 to 13 cm beside it; the count is 0.
Seen on a software renderer; whether a given graphics card showed it was not checked.

## Where the pictures are served

`/map-pictures/` is served by Cloudflare only, like `/models/`. The ChatGPT Sites copy packs every file into one
script with a 10 MiB compressed limit, so it leaves the pictures out and shows a plain field instead.
