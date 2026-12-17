# VALOPRAC model & modelling-design audit log (weapons, knife, arms, hands, motion)

Method: the model probe page `tools/model-probe/model.html` (served by the Vite dev server)
renders any viewmodel with the game's viewmodel lights from any orbit; `mshot.cjs`
screenshots it in Xvfb headed Chromium (SwiftShader). Geometry probes run in vitest
(skinned vertices vs weapon triangles; see `tools/model-probe/probes`). Live checks use
`gun-live.cjs` (real play, buy menu, ko/en). See `tools/model-probe/README.md`.
Script names in the entries below are the originals (mshot, mgrid, fpgun → gun-live,
kniflive2 → knife-live, m12q → preset-live, m12lum/m12err → luminance/luminance-error).

## M1 — Grip contact: do fingers touch what they hold? (commit after 13.05)
- Measured all 20 guns (4 legacy + 16 arsenal), both hands, per finger: gap to the gun,
  share of finger vertices inside the gun, and depth.
- Found: finger rings sat on a circle of `radius` around the grip axis. Flat grips:
  dominant middle/ring/little fingers 15–23 mm inside the grip (fingertips cut by the slab,
  visible in close-ups); arsenal pistols' support hand 25–35 mm off anything. Fingers'
  length scaled with the part (fixed sweep angle), so on wide fore-ends (Odin, Bucky) the
  support fingers stretched long and thin and, once placed on the surface, crossed the top
  rail in the player's view. Thumb on Odin: a long thin rod with a twisted tip.
  The Operator's middle finger passed through the long trigger guard's bottom bar.
- Fixed: rings placed by raycasting toward the held axis (both faces, finger-width
  dilation with half-width steps for thin parts, no outward clamp), the firing hand's
  fingers modelled as spheres for the cupping hand, fixed curl length (fingers .11 m,
  thumb ≤ .072 m), Operator firing grip 6 mm lower. Build cost +20–30 ms per view
  (first equip), pistols initially 1 s → fixed with the sphere model and sample cache.
- Result: firing-hand finger depth 15–23 mm → ≤ ~6 mm (ring edges only); no finger centre
  inside any part; support fingers stay on the sides. Test viewmodel-grip-contact.test.ts
  (21 cases; all 21 fail on the old code).

## M2 — Fingertip and finger-joint shape
- Close-ups (Classic support, Vandal firing hand, Odin support from the right, Sheriff).
- Found: flat full-radius end caps on every finger (cut-tube look, white crescent from
  shared rim normals). Worse, on the Odin/wide fore-ends the support fingers showed
  star-shaped pinches at each joint, present before M1 too: ring frames were picked from
  world up per ring and flipped 90° where the finger ran vertical.
- Fixed: rounded fingertip pad (4 dome rings, last ring cos 1.45 = 12 % radius);
  `ringFrames` with parallel transport for round tubes (palms keep their flat axis).
- Result: pinches gone in renders; tests viewmodel-finger-shape.test.ts (frame rule
  fails on the old code: 34° jump; built Odin support ratio 4.84 → < 4).
- Remaining: small dark creases where a curl turns sharply at grip corners (inner side
  of the tube self-intersects); Sheriff support hand thumb/palm fold.

## M3 — Knife hand: grip contact, finger shape, wrist (commit 289b647)
- Checked: all six knife skins (field/aether/obsidian forward, tanto saber, karambit ring,
  kunai reverse): FP renders, orbit close-ups, live slot 3 in ko/en incl. a swing frame;
  every hand vertex measured against the knife meshes (parity inside test + nearest triangle).
- Found: box palm with hard corners + torus-ring fingers. Fingers sank 4–5 mm into every
  round handle, the palm capsule 6–9 mm, thumbs 2–4 mm; karambit ring finger 10 mm clear of
  everything. Reverse/ring grips: fist detached from the forearm. Sleeve wider at the wrist
  (.037) than the cuff, its end showing as a disc around the cuff (present before too).
- Fixed: per-skin hand built by raycasting each handle (5 z samples × 7 angle samples per
  finger point); lofted finger curls (knuckle lift, joint swellings, dome tip; shared
  ringFrames/FINGERTIP_DOME); palm = tapered elliptical slab knuckle row → wrist; palm and
  thumb moved out until no vertex is inside; sleeve tapers to .028 and starts 2 cm inside a
  flared cuff (.033 → .019).
- Result: 0 hand vertices inside any knife part on all skins (karambit liner corners needed
  the ±0.3 rad window); finger gaps ≤ 3.1 mm (resting on cord-ring crests).
  Test knife-hand-contact.test.ts (8 cases, all fail on old code); ring test in
  knife-handling-1233 updated to the lofted index finger's path through the ring.
- Remaining: knife hand has no skinning: during the karambit draw spin the ring passes
  close to the finger (≈0 mm clearance at worst, not measured per frame).

## M4 — 3rd-person defender weapon and hands (commit 46ee451)
- Checked: bot.html close renders (rifleA/rifleB/sheriff/operator, low ready → aim, pitch ±.3) plus live complex map.
- Found: legacy arm rotations left both hands floating off the gun (support hand far from the fore-end, firing hand off the grip); sheriff held one-handed with the free arm hanging.
- Fixed: weaponHold.ts — gun posed in upper-body space (low-ready angle, aim pitch/yaw, recoil), two-bone reach for both arms (firing hand on grip, support hand on fore-end, searched within reach), body version field-agent-6; goldens pinned to field-agent-5.
- Test: defender-hold-1306 (both hands within 2 cm over poses × pitch, gun forward within .06 rad, muzzle ahead).

## M5 — Two-handed pistol grip: support hand vs firing hand (commit 8ab6b2b)
- Checked: Sheriff close renders (right, left, below), baked-glove inside test (3-ray majority parity + depth) for all 20 guns; live Sheriff/Classic (en, ko).
- Found: on Sheriff and all arsenal sidearms (classic, shorty, frenzy, ghost, bandit) 30–45 % of the support glove's palm/finger vertices were inside the firing glove, up to 20 mm (shard-like see-through look). Cause: the ray-vs-firing-finger sphere test had its sign flipped (never hit); the support palm sat at a fixed distance; the firing palm and fingertip pads were no obstacle.
- Fixed (ViewmodelArms): sphere hit sign; fingertip-pad and firing-palm stop spheres; support palm lifted onto the firing fingertips and oriented with its knuckles, palm end raised 7 mm; cupping thumb base split with a middle ring. Rifles and SMGs unchanged (0 % before and after).
- Result: ≤ 4 % of vertices, ≤ 4.2 mm (contact level). Test viewmodel-two-hand-1306 (fails 30–45 % on the old code).
- Seen, not fixed: pistol hip view shows the hands only at the bottom edge (next candidate); dominant knuckle ridge shows dark shards against the grip side.

## M6 — Pistol hip framing (commit 72d4618)
- Checked: projected glove/gun extents for all 20 guns at 16:9, 4:3, 21:9 (viewmodel camera, rest pose); fp renders without HUD; live Sheriff (en) with HUD.
- Found: at 16:9 the sidearms (sheriff, classic, shorty, frenzy, ghost, bandit) showed 45–51 % of the firing glove and 34–40 % of the support glove, support top 8–9 % above the bottom edge — under the HUD band, so the two-handed hold was invisible in play. Rifles/SMGs fine (support glove 100 %, top ~40 %).
- Fixed: Sheriff hip (.1,-.088,-.5) → (.1,-.082,-.66); arsenal pistol hip → (.1,-.075,-.64). Gun reads ~25 % smaller; slide top 48–50 % (was 45–48 %).
- Result: both gloves 100 % on screen at 16:9 and 4:3, support top 21–22 %. Live: the hands show above the HUD bar. Test viewmodel-pistol-hip-1306 (6 cases; all fail on the old values).
- Note: probe page `equip=1` is the START of the draw (drawPose p = 1-equip); use equip=0 for the rest pose.

## M7 — Pump/bolt hand motion (commit d50020d)
- Checked: support hand on Bucky pump and firing hand on Marshal bolt through the cycle, with model renders over phases a=0..1, a glove-in-gun raycast share, and live fire in Xvfb (screenshots at 250 and 450 ms).
- Found: the Bucky support hand stayed put while the pump slid out from under it. The Marshal bolt moved by itself while the firing hand stayed on the grip.
- Fixed:
  - HandAction in createArms. Bucky: the wrist follows the pump travel.
  - Marshal: the hand opens, swings .08 out, closes on the knob (clear .02) and follows its travel.
- Test: viewmodel-hand-action-1306 (fails on old code 2/2, passes on new).
- Result: Bucky wrist error < 1e-4. Marshal glove-in-gun share is at or below rest +1 % in every phase, and the palm stays within 6 cm of the knob.
- Residual, not fixed: the Bucky dominant thumb sits 14 mm inside the stock at rest.

## M8 — Firing thumb vs stock (commit 22feff5)
- Checked: glove-in-gun share per bone, at rest, for all 16 arsenal guns and the 4 legacy guns. Also close-up renders from both sides, and live play with Bulldog, Odin and Ares.
- Found: the firing thumb (bones 11/12) sat inside solid stocks.
  - Bulldog, Warden, Ares, Odin: 10–12 % of glove vertices, 17.9 mm deep.
  - Outlaw: 17.4 mm. Bucky: 14.2 mm. Legacy rifleA: 24 mm.
  - Cause: behind the grip the surface lift pushes the thumb back and up past the stock's front face, and from there it goes straight into the stock's wrist.
  - Spectre and Guardian thumbs also touched receiver detail (≈6 mm).
- Fixed (ViewmodelArms):
  - thumbBlocked: 3-ray parity on the tube centre and ±radius offsets, every ring and mid-segment, tip included.
  - When blocked, the thumb's height steps down (THUMB_LOWER_STEPS .8 → 0) until clear.
  - Guns that were already clear keep their thumb.
- Result: dominant thumb has 0 stock entries on all guns. Dominant max depth is 6.1 mm on arsenal guns (trigger/palm contact, unchanged); legacy guns are unchanged at 8.5–9.4 mm. rifleA went from 24 mm to 0 in the stock. Close-ups show the thumb along the left side of the grip under the receiver.
- Test: viewmodel-thumb-stock-1306 (7 guns, all fail on old code).
  - 12.46 framing: the rifle thumb check is now tied to the palm (thumb no more than 0.1 NDC below the palm), because the rifleA thumb now sits at the bottom edge with the palm.
- Note: a finer step list (.1) or a .8-radius check left Ares at 1.8 %. Full radius with .2 steps is needed.

## M9 — Gun details showing through the fingers (commit 83353ea)
- Checked:
  - close-ups of the support hand on the fore-end from the right and below (Bulldog, Marshal, rifleA);
  - firing hand from the front;
  - the same views with the gun hidden on a magenta background;
  - finger-bone vertices (5–10) inside parts at >0.3 mm for 14 guns;
  - live Marshal and Spectre.
- Found: diamond-shaped holes in the support fingers where handguard ribs, vents and rails showed through. Rendering with the gun hidden showed the glove has no holes, so this is the gun poking through, not a mesh defect.
  - 2–4 % of support finger vertices, 2.5–4.3 mm deep.
  - Cause 1: each finger was only knuckle + 3 rings (.38/.72/1), so the tube ran straight between joints and cut ribs and edges.
  - Cause 2: the clearance was measured along the ray, so it shrank by cos θ on slanted faces.
- Fixed (ViewmodelArms):
  - finger marks [.19,.38,.55,.72,.86,1] (7 rings; joint bone still at .72);
  - the centre sample keeps its clearance along the face normal (1/cos, capped by MIN_SURFACE_COS .7; a cap of .5 left index joints 16 mm off the surface);
  - along-axis samples at ±.5 and ±1 width.
- Result: support fingers ≤ 0.4 % and ≤ 1.5 mm; firing fingers ≤ 0.7 % and ≤ 1.9 mm. Build time unchanged within noise (±30 ms).
- Test: viewmodel-finger-rings-1306 (8 guns, all fail on old code with 2–3.8 %).
- Remaining:
  - a few small specks on the firing middle and ring fingers at the grip's front (rifleA, Odin). The poke probe finds no gun edges inside there; the glove is not closed, so the parity test on it is unreliable;
  - dark fingertip interiors seen end-on on support fingertips (Marshal, rifleA: tips look open);
  - knuckle band shading.

## M10 — Magazine seating in play (commit 8b4f6ae)
- First checked support fingertips end-on (Marshal, rifleA, hands only on magenta). The tips are closed domes, so the "open tip" candidate was end-on shading: a false alarm.
- Checked:
  - RangeRenderer's per-frame part overrides (magazine, cylinder, hammer) against how each model is built;
  - the probe page given the renderer's rule (game=old/1);
  - gap from the magazine to the rest of the gun for all 20 guns (3-ray inside test, then nearest triangle);
  - live Frenzy, Stinger and Ares. The magazines were under the HUD there, so the check was by render.
- Found:
  - the renderer set `v.magazine.position.y=-0.06-reload*0.18` for every gun, but arsenal guns build the magazine group at rbt (receiver bottom) or 0 (pistols, parts authored absolutely). In play the Classic, Shorty and Ghost baseplates floated 54 mm below the grip, Bandit's 32 mm, and the Stinger magazine sat 24 mm low (2 mm gap below its well). Others shifted by ±2–20 mm but still overlapped their wells.
  - Separately, the legacy Operator magazine top stopped 10 mm below the receiver and floated (in the model itself).
- Fixed:
  - viewmodel.ts magazineRest() keeps the built height in userData.restY; the renderer drops from there (RELOAD_MAGAZINE_DROP .18).
  - The Operator magazine profile top is raised from .014 to .026.
  - The Unreal weapon-meshes export was regenerated (the unreal-export-sync test caught it).
- Result: every gun's magazine is ≤ 0.2 mm from or inside the gun at rest, and the reload drop is unchanged. Render shows the Classic baseplate seated in the grip.
- Test: viewmodel-magazine-seat-1306 (source rule plus 20 guns' seat and drop). The source check fails on old code. The old gaps were measured with a probe (oldseat).

## M11 — Knife attack arcs: clipping per frame (commit 2024c15)
- Checked: all six skins, slashes 0–2 and stab at 1 % phase steps, plus the draw (2 % steps) and rest, at 16:9 and 4:3:
  - visible vertices nearer than the viewmodel near plane (.03), and triangle edges cut by it on screen;
  - knife and hand vertices inside the forearm sleeve (tapered cylinder);
  - whether the sleeve's elbow end comes on screen.
  Renders of the worst frames (probe page now takes atk/ph/combo/draw for the knife) and live Range swings (field, tanto; burst captures after the press).
- Found:
  - No near-plane clipping: the closest on-screen vertex is 325 mm away (karambit draw).
  - The forearm always pointed at the elbow anchor while the fist turned with the swing keys (up to ~1 rad off). In the forward and saber grips the pommel ran 13–24 mm into the sleeve at the end of each cut and at the stab contact; the tanto palm went 13 mm in too. Visible on screen: the handle came out through the top of the sleeve.
  - The karambit/kunai draw spin passes the blade through the sleeve (up to 30 mm), but only below the screen edge: not visible, left as is.
- Fixed: KnifeView limits the wrist bend to MAX_WRIST_BEND .4 rad. Beyond it, the sleeve direction is pulled toward the fist's own forearm line (rest elbow direction carried by the fist rotation). Rest poses are unchanged (bend 0). A sweep of .8/.6/.5 still left 3–21 mm.
- Result: 0 mm on every attack frame for all skins; sleeve end stays off screen. Live: the pommel now shows below the sleeve.
- Test: knife-arm-swing-1306 (6 skins × all attack frames < 1 mm, plus rest forearm on the grip line). The four forward/saber skins fail on old code with 20.8–24.1 mm.

## M12 — Viewmodels across graphics presets (commit 0cee0a1)
- Checked:
  - live Range at Minimum and Low (Vandal, field knife, Odin, Sheriff). High/Medium stall under software GL ("long display stall" pause), so those were compared by render instead;
  - the probe page with the game's conditions: Neutral tone mapping at exposure .94, Low's 32 px environment at .8, the Minimum Lambert swap (new params tm/env/envs/envi/min/hemi/ground/lift/fill);
  - mean luminance and a per-pixel luminance error against Low for rifles, pistol, Odin, Spectre, Marshal, Classic and four knives.
- Found: on Minimum the weapon scene loses its environment map and every viewmodel material becomes Lambert. Guns, knives and gloves drew at 42–55 % of their Low luminance (steel near black, field blade black). Mean per-pixel error vs Low was 37.6.
- Fixed:
  - RangeRenderer keeps a separate SimpleMaterialSwap for the weapon scene, with metalLift: colour × max(0, 1 + lift × metalness);
  - a hemisphere fill (VIEWMODEL_MINIMUM_FILL: white / 0x909090, 5, metalLift −.4) is shown only on Minimum.
  - A first fit against an untonemapped probe overshot (Sheriff near white live), so the values were refitted under the game's tone mapping.
- Result:
  - mean error 17.5 and luminance bias −5…+0 on guns; knives stay a little dark (the field blade reads by its reflections);
  - live Vandal keeps its dark receiver with lit hands.
- Test: viewmodel-minimum-light-1306 (swap scaling and sync, fill hidden by default, separate swaps in the renderer). Fails on old code.

## Next model candidates (see the open list at the end)
- Firing-finger specks at the grip front (rifleA, Odin).
- Support thumb wraps vertically around the fore-end instead of lying along it.
- Dominant knuckle ridge cuts the grip side panel (dark shards in right-side close-ups).
- Reload magazine/hand contact; clipping during draw.
- Knife: blade/handle proportions; karambit draw spin vs ring finger (off-screen blade-in-sleeve during the spin).
- Third-person (bot) weapon models and hands; world metal on Minimum (same Lambert darkening, not checked).

## M13 — reload support-hand clipping (commit d9b6e53)
- Checked: support glove vs gun parts through the reload (pose .2–1), all rifles/SMGs/shotguns/MGs and sidearms; raycast parity on every 2nd glove vertex. Orbit close-ups at reload .6 (rifleA, bulldog, frenzy, classic).
- Found: the support hand slid back z +.12 / down .065 with fingers still curled round the fore-end. Inside the gun at pose 1: rifleA 23.7 % / 31.7 mm, operator 23 %, spectre 19 %, bulldog 16 %, judge 16 %, stinger 16 %, marshal 13 %, ares 13 %, odin 8 %. Arsenal sidearms used the same slide: frenzy ~10 %, bandit ~5 %, classic/ghost/shorty 2–3 %.
- Fix (ViewmodelArms): support fingers open at RELOAD_FINGER_OPEN 2.5 × pose; new `sidearm` arg (ArsenalView passes layout.type==='pistol') drops the support hand straight down by SIDEARM_RELOAD_DROP .09 instead of sliding. Sheriff path unchanged.
- Result: 0 % for every gun at every pose except spectre ≤1.1 % / 8 mm and stinger 1.9 % at pose .2 (both near the rest overlap). Renders: rifle fingers open below the receiver, pistol hand under the grip catching the magazine.
- Test: src/tests/viewmodel-reload-hand-1306.test.ts (rifleA, bulldog, marshal, frenzy, bandit at pose .5 and 1: < 2 %; old code 12–15 %).

## M14 — Firing palm against the grip's side panels
- Checked: gun surface points inside the firing glove (new probe `gunin`: 10 samples per
  gun triangle, 3-ray parity against the posed glove, depth to its nearest triangle) for
  all 20 guns; palm footprint heights along the palm normal; orbit close-ups from the
  right (az 90) and with the gun hidden; live Vandal and Guardian (the firing hand sits
  under the HUD at 16:9, so the check was by render).
- Found: the firing palm sat at a fixed `radius + .014` from the grip axis. The palm
  slab is turned between the grip's side and its back strap, so on flat grips the side
  panel and the back edge stood 25–29 mm out along the palm normal while the palm's inner
  face was at 20 mm. Grip parts came 7–11 mm through the back of the hand on rifles
  (rifleA 10.5, rifleB 11.0, Sheriff 10.0, Operator 8.8 mm) and 6–8 mm on the arsenal
  guns, seen as dark shards and panel edges on the back of the hand.
- Fixed (ViewmodelArms): the firing palm is seated on the highest front face found by
  rays along -side over its footprint (5 × 3 samples, 1.5 mm gap). A seated palm ends
  7 mm above the knuckle line (PALM_END_LIFT, as the cupping support palm already did).
  The hand that closes on a bolt knob (Marshal) keeps the old palm: a raised palm moved
  the fist off the knob and the bolt test caught it.
- Result: grip-part depth inside the firing glove ≤ 1.5 mm on rifleA, rifleB, Guardian,
  Classic and Sheriff (0 points deeper than 4 mm); Odin 3.5 mm, Judge 4.1 mm. Renders
  show the panel no longer on the back of the hand.
- Test: viewmodel-palm-seat-1306 (5 guns; the old code fails all with 5.4–11 mm).
- Seen, not fixed:
  - the trigger blade sits 4–5 mm inside the index fingertip on most guns (the tip is
    centred on the trigger point instead of resting its pad on the trigger face);
  - Odin support hand: fore-end detail 13.7 mm inside the support glove;
  - the palm end shows as a flat plate between the palm and the finger roots (design);
  - Marshal firing palm still meets the grip panel (≈8 mm), see above.

## M15 — Index fingertip on the trigger
- Checked: trigger points inside the firing glove (gunin) and index bones inside any
  part (recpen at rest) for all 20 guns; close-ups from the front-left, below.
- Found: the index tip ring was centred on the trigger point, inside the 8 mm blade:
  4.0–5.4 mm of blade in the fingertip on 18 of 20 guns. The old inside test (tube
  centre and six axis offsets) missed the thin blade on most guns.
- Fixed (ViewmodelArms): `padBlocked` samples the last segment and the tip dome at
  8 turns each; when the pad is inside a part it moves toward the muzzle in 1 mm steps
  (middle ring half as far) to the first clear spot, and stays put when none is clear
  (Operator: the pad sits in a detail beside its trigger, and moving it only pushed it
  into the trigger guard, 5.8 → 9.4 mm).
- Result: trigger blade in the fingertip ≤ 1.5 mm on all guns but Operator; index
  bones inside any part fell on 15 guns (rifleA 2.8 → 1.6 mm, Sheriff 2.9 → 0.7, pistols
  2.3 → 0). Close-ups show the pad against the blade's front face.
- Test: viewmodel-trigger-pad-1306 (6 guns; old code fails all with 4.0–5.2 mm). The
  glove-contact measurement moved to src/tests/helpers/gloveContact.ts (shared with M14).

## M16 — Support hand against the fore-end

- Checked: gun surface inside the support glove at rest on 20 guns (3-ray parity, depth to
  the glove), orbit close-ups of the support hand on rifleA, Bulldog, Stinger, Guardian,
  Odin and Ares.
- Found: the support palm sat at a fixed distance from the fore-end axis. Rails and edges
  came 4-9 mm into the hand (rifleA 8.9, Stinger 8.0, Spectre 6.0, Operator 4.8 mm), and the
  folded bipod of Odin and Ares ran back under the fore-end, through the support palm and
  fingers (13.7 / 12.9 mm).
- Fixed: the M14 palm seat now also applies to the support hand when it does not cup; the
  bipod legs fold forward under the barrel shroud, ending about 11 cm ahead of the fore-end.
- Result: Odin, Ares, Operator, Judge, Bulldog, Guardian, Warden, Bucky, Outlaw 0 mm;
  rifleA 1.6, Marshal 1.3, Spectre 3.1, Stinger 4.2, Sheriff 2.6 mm; pistols 0. The support
  glove inside the gun stays 0 except Stinger's magazine (1.3 %, pre-existing), Spectre 0.4 %
  and Sheriff 0.1 %.
- Test: `viewmodel-support-seat-1306` (Odin, Ares, rifleA, Operator, Judge, Bulldog,
  Guardian; old code 3.5-12.9 mm).

## M17 — Operator index pad

- Checked: gun surface inside the firing glove on the Operator (3-ray parity), with the
  trigger target swept from 6 to 15 mm behind the blade; side close-ups before and after.
- Found: the "detail beside the trigger" left open in M15 is the Operator's own trigger, an
  unnamed swept-back plate batched with other rubber parts. Its trigger point was inside the
  blade (blade z -0.3 to 9.3 mm at that height, point at 6 mm), so the blade ran 4.7 mm into
  the fingertip, and M15's pad nudge had no clear step to take.
- Fixed: the trigger point moved to the blade's rear face (z 14 mm); the blade is named
  `trigger` (the Unreal mesh export was regenerated).
- Result: blade inside the fingertip 4.7 mm -> 0.2 mm with the pad touching (0.0 mm gap);
  nothing else inside either Operator glove.
- Test: `viewmodel-operator-trigger-1306` (old code 4.6 mm).

## M18 — Bolt rifle firing palm and the start of the bolt stroke

- Checked: gun surface inside the Marshal firing glove at rest and through the bolt stroke
  (0-1, finer steps over 0-0.1); side close-ups at rest, at 0.05 and with the fist on the knob.
- Found: M14 skipped the palm seat for the hand that works the bolt, so the thumbhole grip's
  side ran 7.9 mm through the back of the hand. Separately, at strokes 0.03-0.05 the middle
  finger curled up into the grip (2.0 mm before, 5.6 mm once the palm was seated): the
  hand began to rise toward the knob before the fingers had opened.
- Fixed: the bolt hand's palm is seated like the others, and its knob target moves with the
  seat (the fist on the knob is unchanged). The fingers open with a square-root ease, ahead
  of the hand.
- Result: Marshal firing glove 7.9 -> 0 mm at rest and 0 through the whole stroke; the
  knob-pose checks (palm and fingers within 6 cm of the knob) still pass.
- Test: `viewmodel-bolt-hand-seat-1306` (stroke 0, 0.03, 0.04, 0.05; old code 7.9 / 2.7 /
  4.5 mm).

## M19 — Action stroke clipping, and the trigger finger under the receiver

- Checked: gun surface inside both gloves at action stroke 0, 0.25, 0.5, 0.75 and 1 on 18
  guns. The draw racks the action (slide, charging handle, pump, bolt) with this stroke;
  the rest of the draw moves gun and arms together. Glove vertices inside gun parts by bone
  on rifleA, Odin and Judge; side close-ups of the index finger.
- Found: the action stroke adds no clipping on any gun; the depth is the same from 0 to 1
  (the Marshal bolt hand is covered by M18). The firing-hand residuals at rest come from two
  places. The trigger finger's straight first joint rose from the knuckle to the trigger
  point and rode into the receiver's underside (rifleA 2.4 mm, Odin 4.4 mm). On Odin the
  trigger point sat only 8 mm below its deep receiver, so the fingertip grazed it too. The
  web of the hand also presses into the stock and receiver corner (Odin 4.0, rifleA 4.9,
  Judge 4.6 mm), which is left open below.
- Fixed: when the top of the index finger's first segments is inside a part, the middle
  joint drops down the grip (up to 10 mm) until it is clear. Long guns put the trigger point
  at least 16 mm below the receiver's underside (this changes only Odin).
- Result: index finger segments inside the gun: rifleA 2.4 -> 0, Odin 4.4 -> 0 mm; Ares,
  Judge, Bulldog, Guardian and rifleB stay 0.
- Test: `viewmodel-index-clearance-1306` (7 guns; old code fails on rifleA and Odin).

## M20 — Web of the firing hand under the receiver and stock

- Checked: firing-glove vertices inside gun parts by bone on rifleA, Odin and Judge; close-ups
  of the top of the hand from above and from the right, with and without the gun; the firing
  hand lowered 0, 4 and 8 mm down the grip on those guns.
- Found: the web of the hand (palm bone, top rear) met the receiver's bottom corner and the
  front of the stock: rifleA 2.8, Odin 3.7, Judge 4.1 mm of gun inside the glove. The hand's
  height on the grip is the same on every long gun, so deep receivers and high stocks hit it.
- Fixed: `GripSpec.drop` lowers the whole hand (centre, wrist, elbow) down the grip axis:
  rifleA 5 mm, Odin and Judge 8 mm. The trigger point stays where it is; the index chain from
  M19 keeps the finger clear.
- Result: gun inside the firing glove rifleA 2.8 -> 1.8, Odin 3.7 -> 1.7, Judge 4.1 -> 1.2 mm.
  The receiver-corner edges no longer cross the top of Odin's hand. All viewmodel tests pass.
- Test: `viewmodel-hand-web-1306` (old code 2.8 / 3.7 / 4.1 mm).

## M21 — Hand mesh winding

Checked: why the Stinger and Spectre support hands showed a flat slab and the firing hands
showed specks of grip panel through creases, when ray casts found no gun part under the glove.

Found: every first-person hand tube was wound inward. The loft rings turn clockwise about the
tangent, and the old index order faced each triangle toward the tube's centre (558 of 572
sleeve triangles; mesh and bone determinants were all +1, so nothing was mirrored). With
back-face culling the renderer dropped the near wall of each finger, palm and sleeve and drew
the far wall from inside: in a 6-direction ray grid, 100 % of first hits on the Stinger,
rifleA and Odin gloves were back faces, and gun parts inside the near wall showed through.
Hiding the static `batched` detail removed the slab, and drawing the gloves double-sided made
the hands look solid. The knife hand (palm and finger lofts in `KnifeView`) had the same order.
The third-person character parts were already wound outward (no back-face first hits).

Fixed: the loft indices and both end caps in `ViewmodelArms` and `KnifeView` are wound outward;
`computeVertexNormals` runs after, so shading follows. Gloves keep 0 open edges.

Result: back-face first hits on the gloves of Stinger, rifleA, Odin and Classic fell from 100 %
to 0–0.11 %, and the knife palm and fingers from 100 % to about one ray. Close-ups show solid,
rounded hands: the Stinger support slab, the specks on the rifleA web and the crease shards on
the Odin hand are gone. Penetration depths (double-sided probes) are unchanged. The probe page
gained `hide=` and `ds=1` for this kind of check.

Test: `viewmodel-glove-winding-1306` (gloves of rifleA, Operator, Sheriff, Classic, Stinger,
Odin and Marshal, and the knife hand meshes, each under 1 % back-face first hits; all 8 cases
fail on the old order).

## M22 — Re-check after M21, and the Stinger support strip

Checked: the M20 items that M21 might have explained. Close-ups of the rifleA and Odin firing
hands (back of the hand, web, bottom of the grip) and the Stinger and Spectre support hands from
below show no grip-panel specks, slabs or crease shards. Geometry: gun surface inside the firing
glove is under 2 mm on rifleA (1.8), Odin (1.7), Stinger (1.3, trigger) and 0 on Spectre and
Classic, so the specks were the culled near wall, not penetration.

Found: the remaining Stinger support residual (4.2 mm) is the strip under the front of the
slotted handguard. It runs 1–7 cm behind the fore-end front; on the Stinger's 10 cm fore-end that
is under the whole seated support palm (centre z −0.17, half length 4.5 cm), and its lower face
(6 mm deep) stood inside the palm. The seat had found it, but the palm loft's lower surface
between the palm centre and the knuckles reaches about 5 mm past the slab thickness the seat
assumes. On the Guardian the same strip sits well ahead of the hand.

Fixed: the strip ends 5 cm ahead of the support grip centre, and is left out where less than
2 cm would remain (Stinger). The Guardian keeps its full strip; the Unreal export is unchanged.

Result: Stinger support 4.2 → 2.9 mm. The remainder is the heel of the support hand on the
magazine's front edge (z −0.113) and the fingertips on the top rail (2.3 mm). Spectre's 3.1 mm
is the palm on the bottom of the round handguard, plus the thumb and ring finger on its side
vents (2.3 mm).

Test: `viewmodel-slotted-strip-1306` (Stinger support hand under 3.5 mm; 4.2 mm on the old code).

## M23 — Support thumb along the fore-end

Checked: the support thumb on rifleA, rifleB, Operator, Odin, Spectre, Stinger, Bulldog, Judge
and Bucky, in side close-ups (orbit −90°, 15°) and by the direction of the thumb's last joint
(bones 11 → 12) against the fore-end axis.

Found: the support thumb's authored turn (−28° → −118°) swept it round the fore-end, so its last
joint stood 77–90° off the barrel axis: on every rifle and arsenal long gun the thumb was raised
straight up the side of the fore-end, at right angles to the barrel. A first version that moved
it forward ran past the fore-end's front onto the suppressor (Spectre) and the barrel shroud
(Judge): an off-the-part ray reported the nominal radius as a surface.

Fixed: rifle and arsenal support specs carry a `lie` (`SUPPORT_THUMB_LIE`): the thumb turns only
to −62° while moving up to 6 cm toward the muzzle, then runs along the side. It stops moving
forward where a ray a tip's length ahead misses, meets a part much nearer or farther than here,
or passes the arsenal fore-end's front (`front`). With less than half its run available it keeps
the authored turn (Stinger, 10 cm fore-end). The glove-winding test now casts 49 × 49 rays per
side: with 25 × 25 a small support glove was met ~100 times and one ray on overlapping fingertips
read as 1 % (0.17 % at the finer grid).

Result: last thumb joint 37–47° off the axis (was 77–90°) on eight guns; the thumb lies along
the lower side of the fore-end and ends at its front. Support-glove clipping is unchanged or lower
(Spectre 28 → 22 points, worst 3.1 mm; others unchanged). Unreal export unchanged.

Test: `viewmodel-support-thumb-1306` (angle under 55° on eight guns, no part 3.5 mm into the
support hand on rifleA and Judge).

## M24 — Knife draw spin against the hand

Checked: the karambit (ring grip, spun once round the index finger) and the kunai (reverse grip,
flipped end over end about the middle of the handle) through the draw, every 0.05 of the draw:
each hand vertex tested against the knife meshes (parity, depth to the nearest triangle, morphed
positions). First-person frames (the probe page now applies `draw` without an attack) and live
draws with slot 3 in the range.

Found: the hand stayed curled while the knife turned in it. Karambit: middle/ring/little fingers
up to 7.7 mm inside the blade, the palm 6.7 mm, the thumb 4.7 mm, the index finger 1.5 mm in the
ring. Kunai: all four fingers up to 7.0 mm, the palm 4.0 mm. The draw is on screen (the hand rises
into view while the knife turns).

Fixed: each finger (not the one through the karambit ring) gets three morph stages that
straighten every joint by a third, two thirds and 85 % of its curl, keeping segment lengths.
Blending between neighbouring stages keeps the finger off the handle, where one straight blend
from closed to open cut through it. The hand opens from 8 % to 20 % of the draw and closes from 80 % to 92 %. While
open, the knife slides along the finger axis away from the palm (karambit 14 mm, sliding the ring
along the index finger; kunai 7 mm) and the thumb moves clear (20 mm / 8 mm). A rigid rotation of
each finger about its knuckle was tried first and drove the far joints through the handle.
Rest grips and attacks are unchanged.

Result: karambit worst 0.7 mm (palm, one frame), kunai 0. Frames show an open hand with the knife
turning beside it; the grip is closed again when the knife is ready.

Test: `knife-draw-spin-1306` (no hand vertex 1 mm inside the knife over the draw, both skins; the
hand closed at rest).

## M25 — world metal on Minimum (no defect)
- Checked:
  - a new probe page (`tools/model-probe/world.html`) that draws the field-agent-6 defender and its weapon with the
    game's world lights (hemisphere, sun, fill, Neutral tone mapping), the surface material library and the
    Minimum Lambert swap; gun and body measured apart on magenta for rifleA, sheriff and operator from two sides;
  - live corner-peeking map at Low and Minimum (Xvfb, headed Chromium), mean luminance of walls, trim, skirt and floor.
- Found: the M12 darkening does not apply to the world. Low already draws the world scene without an environment map
  (only the weapon scene keeps one), so the Lambert swap is compared with the same direct light. Defender body
  0.99–1.00 of Low; defender guns 0.91–0.94 facing the sun side (Lambert has no sun highlight) and 1.23–1.24 on the other
  side (full diffuse); map surfaces +2 to +6 %. Medium is brighter than both (its environment map), as intended.
- Fixed: nothing. The world swap keeps no metal lift; a lift like the viewmodel's would darken world metal below Low.
- Test: none (no change). The probe page is kept for later lighting checks.

## M26 — residual support-hand contacts on the Stinger and Spectre (no change)
- Checked:
  - glove-in-gun (fpen) and gun-in-glove (gunin) at rest on stinger, spectre, odin and bulldog, now with the nearest glove
    bone for every point deeper than 1.5 mm;
  - end angle of every finger's curl on all 16 guns (temporary instrumentation), and close-ups from the first-person
    camera, below, the near side and the far side.
- Found:
  - glove vertices inside the gun are 0.4 % at most (0.8 mm) on both;
  - Stinger: the support wrist's heel meets the magazine's front edge (2.9 mm, wrist bone, underneath), and the middle and
    ring fingertips rest on the rail's far top edge (1.6–2.3 mm). Spectre: the palm under the round handguard (3.1 mm) and
    the index and ring finger bases on the side vents (1.7–2.2 mm);
  - every support finger ends inside its grip's wrap range (156–204° of 205°, except the operator and marshal, whose
    support hands curl round a narrow stock-side fore-end);
  - none of these points can be seen from the first-person camera or the side close-ups. The Stinger fingertips that
    show over the fore-end in first person are the far-side wrap reaching the rail edge, as a real wrap-around grip does.
- Fixed: nothing; the contacts are hidden and under 3.1 mm.
- Test: none (no change).

## M27 — support fingers past their wrap range; a finger raised to the scope
- Checked:
  - where every support finger's curl ends on all 20 guns (temporary instrumentation), and glove vertex
    moves between the old and new code;
  - close-ups from the first-person camera, the near side, the top and the far side on the operator,
    marshal, rifleA and odin, before and after; live play with the marshal and operator (Xvfb, headed Chromium).
- Found:
  - operator: the index, middle and ring fingers curled their full length round the narrow fore-end, over
    the top and down the thumb's side (centre lines at 219-235 degrees, past the grip's 205). From the
    near side the fingertips showed over the fore-end next to the thumb;
  - marshal: the ring finger stood straight up toward the scope (73.7 mm off the fore-end axis against
    50 mm for its neighbours, also visible in first person). The surface ray at the top of the fore-end
    met the scope first (66 mm off the axis) and the finger rested on the scope's underside. The outlaw's
    ring finger was raised the same way, by less;
  - rifleA: the ring finger rests on a raised rail block, 14 mm over its neighbours (left open).
- Fixed:
  - the finger curl stops at the grip's tip angle (`wrap[1]`); a finger that reaches it first ends there
    with its joints closer together. Only the operator (three fingers, 8-19 mm shorter) and the marshal
    (two fingers, 2-7 mm) change;
  - the finger surface cast skips a part that stands clear of the held part by an empty gap a finger fits
    through (checked with the inside test at the gap's middle; the scope mesh is open, so hit parity
    cannot tell). This moves the marshal and outlaw support fingers onto the fore-end, the bucky's
    firing thumb off the air beside the receiver onto the grip side, and the spectre's firing thumb a
    little higher on the grip.
- Result: operator support fingertips end at the far top edge; the marshal's fingers over the top are
  49.8-50.6 mm off the axis, none raised. Glove-in-gun and gun-in-glove are unchanged on all five changed
  hands (marshal support 1.0 to 0 mm).
- Test: viewmodel-support-finger-reach-1306 (the operator tip angle and the marshal raised finger fail on
  the old code).

## M28 — a support fingertip climbing rifleA's front sight frame
- Checked:
  - the surface rays under rifleA's ring finger (M27 left it 14 mm over its neighbours), then the largest
    outward surface step in every finger's curl on all 20 guns;
  - close-ups from the far side, the near side and the first-person camera on rifleA and the Stinger,
    before and after; glove vertex moves on all 20 guns; live play with both (Xvfb, headed Chromium).
- Found:
  - rifleA: at 186-190 degrees the ring finger's rays meet the front sight frame's lower bar, 39-49 mm off
    the fore-end axis and only 7 mm over the fore-end top (too close for M27's floating-part rule). The
    surface steps out 10-17 mm in one curl step and the finger climbed on top of the frame: 64.4 mm high
    against 51.3 mm for the index and middle fingers, its tip showing beside the sight in first person;
  - largest steps elsewhere: fingertips stepping onto rail edges up to 8.5 mm (spectre, bucky, bulldog,
    guardian, odin), the Stinger's index finger 17.4 mm onto the rail top, and the sheriff's cupping hand
    16.7 mm over the firing fingers (intended).
- Fixed: a finger's curl ends where the surface steps out by more than 9.5 mm in one step (a cupping hand
  is exempt); the fingertip meets the part's side. Only rifleA's ring finger and the Stinger's index
  finger change.
- Result: rifleA's ring finger is level with the others and below the sight frame; the Stinger's index
  finger ends against the rail's side. Glove-in-gun and gun-in-glove are unchanged on both.
- Test: viewmodel-finger-wall-1306 (fails on the old code); viewmodel-support-finger-reach-1306 now
  includes rifleA.
- Noted: rifleA's open sight posts in the probe page show their top blades detached above the frames.

## M29 — rifle open sights standing on the gun
- Checked:
  - every part of rifleA's and rifleB's open sight group, split back out of its batches: whether each
    touches another part and, through them, rests on the gun body (rays from each part's bottom face);
  - the body surface under each sight leg; side, top and three-quarter close-ups before and after; glove
    vertices and glove/gun penetration on both rifles; live hip and ADS play with both (Xvfb, headed Chromium).
- Found:
  - the four top blades (y 131-156 mm) floated 21 mm over their legs, which stopped at 110 mm; the front
    caps floated with them;
  - the leg frames themselves hung in the air: the legs sit at x ±35 mm, outside the handguard (top 31 mm
    on rifleA and 36 mm on rifleB, about ±25 mm wide), so the front legs ended 15 mm over nothing; the rear
    legs reached the receiver edge with about 1 mm to spare.
- Fixed: the legs run up into the blades, and each frame stands on a low base clamped to the handguard or
  to the receiver behind the rail (sunk about 0.3 mm). rifleB's front frame moved 15 mm forward, because
  its base would otherwise sit under the support hand's index finger and cut its wrap short.
- Result: every sight part rests on the gun; the sight picture, the clear ADS head rays and the gloves are
  unchanged (glove vertices move 0.0 mm on both rifles across reload; penetration probes identical).
- Test: sight-post-attachment-1306 (fails on the old code); viewmodel-finger-wall-1306 measures the frame
  above its new base.

## M30 — third-person guns at Low and Minimum (no defect)
- Checked: the defender's gun alone and the body alone (magenta background) under the game's world lights on the
  world probe page, for rifleA, operator and sheriff from both sides at Low, Medium and Minimum; the third-person
  palette against the first-person one.
- Found:
  - gun luminance at Low is 16-36 of 255 against 34-56 at Medium (Minimum 20-45); the body drops too (45-59 against
    70-80), so most of the difference is the whole scene losing Medium's environment map;
  - relative to the body the gun is 0.40-0.44 at Low and 0.51 at Medium: its 0.24 metalness loses the reflected
    environment, about 15-20 % of its contrast with the body;
  - the third-person palette is not darker than the first-person one (steel 0x5d6c73 against 0x3e484d; near-black
    0x161e22 against 0x1c282f). The first-person gun reads brighter at Low only because the weapon scene keeps its
    environment map there.
- Fixed: nothing. Low draws the world without an environment map by design (M25), and a lift for the gun alone would
  break its match with the rest of the scene.
- Test: none (no change).

## M31 — knife glove size against the firearm glove
- Checked: knife blade, handle and hand proportions on all six skins (geometry probe in the skin frame),
  then the knife hand against the firearm glove at the same scale (orbit renders at 0.3 m), in the
  first-person view and in live play (Xvfb, headed Chromium; field knife and karambit).
- Blades and handles are in proportion: blades 152–192 mm (karambit 112 mm chord), 4.2–5 mm thick,
  handles 94–122 mm, 16–24 mm across, all longer than the fist.
- Found: the knife glove was two thirds the size of the firearm glove. Fingers 13.6–14 mm thick and
  15 mm apart (firearm: about 21 mm, knuckles 19.8 mm apart), palm 62–65 mm across the handle (firearm
  84 mm), thumb 14.8 mm thick. Next to the 74 mm sleeve the fist looked like a child's hand.
- Fixed in `KnifeView`: fingers 16.6–19.6 mm thick and 18–19.5 mm apart, about 12 % longer so they still
  wrap the thicker grip, palm 78–80 mm across, thumb 20.4 mm. The karambit index through the ring stays
  slimmer (82 %) so it clears the ring. The draw spin moves the knife and thumb further clear (ring
  18 mm / 30 mm, reverse 10 mm / 15 mm).
- Also fixed: `settle`, which moves a hand part out of the handle, took its direction from the part's
  position; the lofted palm is built in place at the origin, so it was never moved. It now moves along
  the deepest vertex's direction from the axis (the larger karambit palm was 1.1 mm into a liner).
- Result: every knife hand test passes as before (contact under 0.5 mm, draw spin under 1 mm, swings
  inside the sleeve under 1 mm). Renders and live play show a full fist in proportion with the sleeve.
- Test: knife-glove-size-1306 (finger thickness, spacing and palm span on all skins; fails on the old code).

## M32 — third-person gloves against the grip
- Checked: the defender's glove size and where the drawn glove sits on rifleA, the operator and the
  Sheriff at low ready, half and aimed, pitch −0.3 to 0.3 (geometry probe in the gun frame), close
  renders under the game's lights, and live play on a tactical route (defenders engage normally).
- Glove size: 103 × 93 × 114 mm, a stylised fist about a fifth larger than a real gloved hand; no change.
- Found: the arm meshes are drawn 51 mm in from their joints, and the hold aimed the joint line at the
  grip. The drawn firing glove sat 46 mm inside and 51 mm behind the rifle's pistol grip and beside the
  Sheriff's grip; the support glove was up to 30 mm off the fore-end's centre line. The 13.06 hold test
  measured the joint line, so it passed.
- Fixed in `weaponHold`: each arm reaches so the centre of the drawn glove lands on its point (three IK
  passes, each correcting by the glove's error). The support point is first picked by the joint's reach,
  then stepped back while the glove falls short. A hold costs 9.5 µs instead of 3.8 µs per defender pose.
- Result: firing glove within 0.5 mm of the grip at every pose and pitch; support glove on the centre
  line under the fore-end when aimed. At low ready with the muzzle down the support glove reaches the
  magazine well (45 mm ahead of the grip), the length of the arm. Renders show the fist round the grip.
- Tests: defender-glove-grip-1306 (new) and defender-hold-1306 (now measures the drawn glove); both fail
  on the old code.

## Open (after M32)
- Hidden support contacts under 3.1 mm (M26): Stinger heel on the magazine front edge and fingertips on the rail edge;
  Spectre palm under the handguard and finger bases on the vents.
- Stinger support thumb still stands up (fore-end too short to lie along); the thumb rides on the
  lower edge of the fore-end rather than mid-side.
- Reload: Spectre fore-end residual about 1 %; Stinger 1.9 % at the start of the reload.
- Knife: the draw-spin blade still passes through the sleeve below the screen edge (M11).
- Third person: the arm meshes still sit 51 mm in from their joints; arm swing while running is unchecked.

## M33 — third-person arm swing while running (no defect)
- Checked:
  - every drawn arm vertex (upper arms and forearms with their gloves) against the torso and leg meshes over 16
    gait phases, running forward, diagonally and backward at 0, 2.5 and 5.4 m/s and crouch-walking at 2 m/s
    (point-in-mesh rays on the drawn part geometry);
  - which arm swings with which leg (gaitPose signs); side, front and back renders of an unarmed bot mid-stride
    at full speed (`bot.html` gained `run=speed,phase` for this).
- Found:
  - forearms and gloves never enter the torso or the legs in any phase; only the top 5-6 shoulder vertices of the
    upper arm sit inside the torso, standing still as well as running (the shoulder joint);
  - the swing reaches 0.43 rad (25 degrees) at full run and is contralateral (each arm swings back as its own leg
    steps forward); side-steps keep the arms still. The drawn arms' 51 mm inward offset (M32) leaves them on the
    shoulders, clear of the hips.
- Fixed: nothing. Armed defenders take their arms from the weapon hold (M32), which overrides the swing.
- Test: none (no change). Live play not repeated: free-range bots face the player and side-step, so their arms do
  not swing in play; the renders show the running pose.

## Open (after M33)
- Hidden support contacts under 3.1 mm (M26): Stinger heel on the magazine front edge and fingertips on the rail edge;
  Spectre palm under the handguard and finger bases on the vents.
- Stinger support thumb still stands up (fore-end too short to lie along); the thumb rides on the
  lower edge of the fore-end rather than mid-side.
- Reload: Spectre fore-end residual about 1 %; Stinger 1.9 % at the start of the reload.
- Knife: the draw-spin blade still passes through the sleeve below the screen edge (M11).

## M34 — forearm stretch during the bolt and knob actions
- **Checked:** whether the first-person forearm keeps its length and line while a hand action moves the
  wrist: the operator bolt cycle (`animateBolt`) and the marshal knob reach (`animateAction`), plus the
  pump (bucky), reloads and the draw on outlaw, rifleA, sheriff and spectre. A geometry probe measured
  |wrist − elbow| against the rest length and the bend between that line and the elbow bone's own axis
  (the glove cuff sits on that seam). Orbit close-ups at bolt .3 and action .5; live play with the operator
  and marshal bought from the buy menu, firing and sampling frames through the bolt cycle.
  `tools/model-probe/model.html` gained `bolt=` (operator bolt cycle 0..1).
- **Found:** both actions moved only the wrist bone while the elbow stayed put. The operator forearm
  stretched to 1.106× its length and bent 16.2° at the cuff; the marshal to 1.215× and 19.5°. The
  close-ups showed the glove cuff kinked and sheared off the sleeve end with its opening visible. Every
  other weapon and the reloads stayed rigid (the pump moves the whole support arm).
- **Fixed:** `ViewmodelArms.animate` now swings the forearm toward the moved wrist about a pivot 0.3 m
  behind the elbow, keeps its length, places the wrist at the same point the action asked for and takes
  the forearm's turn back out of the hand, so the grip on the bolt and knob is unchanged.
- **Result:** all weapons rigid in every phase (length within 0.5 %, bend under 0.5°); the cuff stays on
  the sleeve through the stroke. The hand still travels over 6 cm to the bolt.
- **Test:** `src/tests/forearm-follow-1306.test.ts` (fails on the old code: length off by 6 % and 3 % at
  phase .1). `operator-art.test.ts` now reads the hand's bolt travel in the arm's frame.

## Open (after M34)
- Hidden support contacts under 3.1 mm (M26): Stinger heel on the magazine front edge and fingertips on the rail edge;
  Spectre palm under the handguard and finger bases on the vents.
- Stinger support thumb still stands up (fore-end too short to lie along); the thumb rides on the
  lower edge of the fore-end rather than mid-side.
- Reload: Spectre fore-end residual about 1 %; Stinger 1.9 % at the start of the reload.
- Knife: the draw-spin blade still passes through the sleeve below the screen edge (M11).
- Elbow and upper arm off screen: the forearm swing (M34) is not yet checked against the screen edge
  at wide fields of view.

## M35 — sleeve open end on screen; the Stinger support thumb
- **Checked:**
  - the sleeve's open end (the ring nearest the elbow) through the bolt and knob strokes now that the
    forearm swings (M34), on the operator, marshal, bucky, rifleA, spectre and outlaw at 4:3, 16:10 and 16:9,
    projected through the viewmodel camera;
  - the support thumb's last joint against the barrel axis, and gun-into-glove depth, on all 14 long
    guns; side close-ups (orbit −90°, 12°) of the Stinger and Spectre; a trace of the thumb's lie path
    (`lieAlong`) on the Stinger.
- **Found:**
  - the sleeve end stays at least 1.8 screen heights below the frame everywhere (no defect);
  - the Stinger support thumb stood straight up the side of the handguard, 77.9° off the barrel (all
    other long guns 37–47°), its tip up at the top rail. The trace showed why: 6 mm ahead of the thumb's
    root the ray leaves the 10 cm handguard, so the lie had 6 mm of its 3 cm forward run and fell back to
    the authored turn. A longer handguard alone did not help (the hand moved with its middle), and moving
    the hand back puts its heel on the magazine (M26). Letting a short run still use the lie only reached
    67.6° and changed the Spectre's thumb (46.7° → 61.8°), so it was not kept.
- **Fixed:** long-gun layouts take an optional `support` z for the support hand. The Stinger's handguard now
  runs from −0.26 (was −0.22) with the hand kept at −0.17; the barrel and flash hider still stand 3 cm and
  more past it. Firing-trigger motion was also looked at: neither the trigger blade nor the index moves on a
  shot, so animating only the finger would push its pad into the blade; left as it is.
- **Result:** Stinger thumb 37.6° off the barrel, lying along the lower side and ending at the handguard's
  front; support-glove depth 2.34 → 1.54 mm, firing glove 1.34 mm; other guns unchanged.
- **Test:** `src/tests/stinger-support-thumb-1306.test.ts` (fails on the old code: 77.9°);
  `src/tests/sleeve-end-offscreen-1306.test.ts` (guard for the M34 swing; passes on the old code too).

## Open (after M35)
- Hidden support contacts under 3.1 mm (M26): Spectre palm under the handguard and finger bases on the vents;
  re-measure the Stinger's after M35.
- Reload: Spectre fore-end residual about 1 %; Stinger 1.9 % at the start of the reload.
- Knife: the draw-spin blade still passes through the sleeve below the screen edge (M11).

## M36 — third-person hold while crouched (no defect in play)
- **Checked:** the defender's held gun against its own body parts (3-ray parity, every second gun vertex) and
  the floor, for rifleA, the operator and the sheriff at crouch 0, 0.5 and 1, hold pose 0 to 1 and pitch −0.3
  to 0.3; the drawn firing glove against the grip while crouched; where DefenderAI lets the hold pose settle;
  orbit renders of crouched holds (`bot.html` gained `crouch=`).
- **Found:**
  - the gun never enters the legs or the head at any crouch; the 38–49 gun vertices inside the torso at every
    pose, standing or crouched, are the stock in the shoulder pocket;
  - at low ready (pose 0) a fully crouched operator's muzzle reaches 3.6 cm below the floor (from crouch
    about 0.9). In play the hold pose never settles below 0.25 (moving 0.25, holding 0.35, alert 0.6,
    firing 1) and crouches are queued only around shots, so this pose is not reached; at pose 0.25 the
    crouched operator's lowest point is 12 cm up, rifleA 30 cm, the sheriff 58 cm;
  - the firing glove stays on the grip while crouched (within 5 mm, as standing).
- **Fixed:** nothing (no reachable defect). Changing the low-ready angle with the crouch would also move the
  arm hit boxes and recorded replays, for a pose that does not occur.
- **Test:** `src/tests/defender-crouch-hold-1306.test.ts` (guard: crouched gun at least 10 cm off the floor and
  glove on the grip at the poses DefenderAI uses).

## Open (after M36)
- Hidden support contacts under 3.1 mm (M26): Spectre palm under the handguard and finger bases on the vents;
  re-measure the Stinger's after M35.
- Reload: Spectre fore-end residual about 1 %; Stinger 1.9 % at the start of the reload.
- Knife: the draw-spin blade still passes through the sleeve below the screen edge (M11).
- Third person: arsenal guns share the rifle hold (holdFor maps every non-sheriff, non-operator weapon to it).

## M37 — which guns third-person defenders hold, and the support fist round the gun (no defect)
- Checked:
  - which weapons defenders can carry: map angles, the mixed rotation (every practice map and course, eight
    defenders each) and the defender weapon setting; how rifleB's third-person body differs from rifleA's;
  - the gun volume inside each drawn arm mesh (4 mm grid, point-in-mesh on both) for rifleA, the operator and the
    Sheriff at poses 0, 0.25, 0.35, 0.6 and 1, sorted by gun part;
  - close renders of the held pose (0.35) from the support side and from below, aimed rifleA, and the operator.
- Found:
  - defenders carry only rifleA, rifleB, the operator and the Sheriff; the setting refuses arsenal guns. The open
    item "arsenal guns share the rifle hold" cannot happen in play. rifleB's body matches rifleA's vertex for
    vertex behind z 0.4 m (it only adds a muzzle device), so the rifle hold fits it;
  - the firing fist encloses the whole pistol grip (113-149 cm3) and the support fist the magazine well and the
    top of the magazine at low ready (mag 45-97 cm3) or the fore-end when aimed (22-52 cm3); upper arms hold no
    gun volume. The renders read as fists closed round the grip and the magazine well, with the magazine coming
    out below the hand: the solid stylised fist is how the hold wraps, not a gun passing through the arm.
- Fixed: nothing.
- Test: defender-weapon-holds-1306 (guard): every map hands defenders only the four held weapons, the setting
  refuses arsenal ids, and rifleB keeps rifleA's receiver, grip and magazine.

## Open (after M37)
- Hidden support contacts under 3.1 mm (M26): Spectre palm under the handguard and finger bases on the vents;
  re-measure the Stinger's after M35.
- Reload: Spectre fore-end residual about 1 %; Stinger 1.9 % at the start of the reload.
- Knife: the draw-spin blade still passes through the sleeve below the screen edge (M11).
- Third person: the fists are solid, so a close look shows no fingers round the grip or the magazine well.

## M38 — Stinger and Spectre support contacts after M35, and their reload (no defect in play)
- Checked:
  - glove-in-gun (fpen) and gun-in-glove (gunin) at rest on the Stinger and the Spectre after M35's longer handguard;
  - the reload (recpen, pose 0.02-1) on all 16 arsenal guns, then the Stinger and Spectre with the hand motion and
    the magazine drop taken apart; side, under and first-person close-ups at reload 0, 0.1, 0.15 and 0.2;
  - the magazine and every support-glove vertex inside it projected through the viewmodel camera at 4:3 and 16:9.
- Found:
  - at rest both are as M26 left them or better: no glove vertex inside the gun on the Stinger, 0.4 % (0.8 mm) on the
    Spectre; gun points in the glove at most 2.9 mm (Stinger) and 3.1 mm (Spectre), all hidden;
  - early in the reload (pose 0.05-0.3) the dropping magazine runs 5-13 mm into the Stinger's support wrist and
    5-10 mm into the Spectre's (every other gun under 1 mm): their support hand rests just ahead of the magazine, so
    the drop alone reaches the heel (5 mm) and the hand's way back to the magazine adds the rest. Squaring the back
    travel or moving the hand aside left 5 mm or pushed the fingers into the receiver;
  - none of it can be seen: from the first reload frame the gun is lowered so far that the magazine's top projects
    at NDC -1.18 (4:3) to -1.57 (16:9) or lower, and the glove points inside it lower still.
- Fixed: nothing (hidden at every aspect).
- Test: reload-support-offscreen-1306 (guard: the contact exists and stays below the frame at 4:3 and 16:9).

## Open (after M38)
- Hidden support contacts under 3.1 mm (M26, M38): Spectre palm under the handguard and finger bases on the vents.
- Reload: the Stinger and Spectre magazine passes through the support wrist below the frame (M38).
- Knife: the draw-spin blade still passes through the sleeve below the screen edge (M11).
- Third person: the fists are solid, so a close look shows no fingers round the grip or the magazine well.

## M39 — floating parts on the first-person guns and knives
- **Checked:** whether every part of each model touches the rest of it, on all 20 first-person guns and the six
  knife skins. Each mesh was split into its triangle islands (batched meshes hold many parts), islands whose
  boxes come within 1 mm were joined, and every island outside the largest group was reported with its gap.
  Side, angled and first-person close-ups before and after.
- **Found:**
  - Operator: the scope tube stopped 10 mm short of the objective bell, a visible break in the scope, and both
    scope mounts stood 2.5 mm above the receiver.
  - Sheriff: the rear sight ears floated 4.5 mm above the frame with nothing under them.
  - rifleB: the shared left-side magazine release stood 1.5 mm off its narrower receiver.
  - Arsenal long guns (11, Stinger to Odin): the selector stood 2 mm off the narrower lower receiver; on the iron-sighted guns
    (Stinger, Bucky, Judge, Bulldog, Guardian) the front sight's protective ears hung 1.4 mm beside their base.
  - Karambit and kunai: the handle began 2.9 / 3 mm behind the blade's root (the fingers hid it from the first
    check, which counted the hand as part of the model).
  - Aether: the two blade shards and their lit seam float ahead of the handle by design; kept.
  - Kunai's first report was the glove's own shell against the sleeve, not the knife.
- **Fixed:** the scope tube reaches the bell and the mounts reach the receiver; the Sheriff's ears stand on a low
  base on the frame; rifleB's release sits on its receiver side; the arsenal selector sits on the lower receiver
  and the front sight base is wide enough to carry the ears (the sight picture is unchanged); the karambit and
  kunai handles start at the blade. The Unreal mesh export was regenerated.
- **Result:** every gun is one group and every knife skin but the aether (its three floating blade pieces) is
  one piece.
- **Test:** `src/tests/gun-parts-attached-1306.test.ts` (old code fails 14 guns and the knife skins).

## M40 — Floating parts on the third-person guns
- Checked: the four third-person guns defenders carry (rifleA, rifleB, operator, Sheriff; DefenderWeaponGeometry)
  split into triangle islands and joined where their boxes come within 1 mm, as M39 did for first person; side and
  top renders of the held guns on the bot page and under the game's medium-preset lights.
- Found: four parts stood off the rest of the model. The rifles' front post floated 18 mm over the fore-end (clearly
  visible in profile), the Sheriff's front post 12 mm over the barrel and its rear sight 6.5 mm over the frame, and the
  operator's bolt handle was a loose vertical peg 6.5 mm off the receiver's side.
- Fixed: the rifle post reaches down to the fore-end, the Sheriff's sights stand on the barrel and the frame (tops
  unchanged), and the operator's bolt handle is a rod out of the receiver's side ending in a round knob.
- Result: every third-person gun is one group; the renders show the sights seated and the handle on the receiver.
  The silhouettes and the hold are otherwise unchanged (third-person geometry is not in the Unreal export).
- Test: defender-gun-parts-1306 (fails on the old code for all four guns).

## M41 — Third-person guns against the body (guard)
- Checked: the four held third-person guns (standing and crouched) against every body part. Points sampled over each
  gun triangle were tested for being inside a part (ray parity on three axes) and the depth of each inside point was
  taken as its distance to the part's surface; top, far-side and near-side renders of the rifle and operator holds.
- Found: no defect. Only the butt plate (gun z -0.35 to -0.30) sits in the chest, 13 mm deep, which is the shoulder
  pocket of a shouldered stock; the grip and fore-end sit inside the solid fists (up to 36 mm); the operator's bolt
  handle from M40 touches no part; nothing reaches the head, upper arms, waist or legs. Crouching does not change it
  (the upper body keeps its pose).
- Fixed: nothing.
- Result: guard test pins it. Lengthening the stock by 5 cm (butt 21 mm into the chest) fails it.
- Test: defender-gun-body-1306.

## M42 — Viewmodels against the 3 cm near plane (guard)
- Checked: the game's viewmodel camera clips at 3 cm (RangeRenderer's weaponCamera) while the probe page draws from
  1 cm, so a part that came closer would be cut open in play but whole in probe renders. All 20 guns with their
  gloves (skinned vertices included) were posed at the hip, in ADS, on a shot, through the reload, the draw and the
  pump, bolt or knob action, and all six knife skins through the draw and every slash and stab phase, at 16:9 and
  4:3; triangles crossing the near plane on screen were counted and the nearest on-screen point measured. Live play
  (Xvfb, headed Chromium) captured the Judge, Guardian and knife draws frame by frame.
- Found: no defect. No triangle crosses the near plane on screen; the nearest on-screen point is 270 mm away (Judge
  and Guardian early in the draw), 320 mm for the knife (karambit draw); the live frames show no cut edges.
- Fixed: nothing.
- Result: guard test with a 100 mm floor; the Sheriff pulled to 4 cm from the eye fails it.
- Test: viewmodel-near-plane-1306.

## M43 — Firing fingers against the grip's length
- Checked: on all 20 guns, the share of each firing finger's outer segment (middle, ring, little) within 4 mm of the
  gun, and the nearest part; the firing-hand bone heights against the gun's lowest point on the five pistols; close
  renders from the front, below and the firing side, before and after; live play (Xvfb, headed Chromium) with the
  Classic, Ghost and Shorty at rest and mid-reload.
- Found: the firing hand is the same on every pistol, with the little finger about 3 cm down the grip (centre line
  at y -0.131 to -0.137). The Classic, Shorty and Ghost grips ended at -0.126 (baseplate), so the little finger curled
  round empty air under the grip: 0.7-1 % of its outer segment touched the gun, against 11-18 % on every other gun.
  The Bandit (18 mm magazine drop) and Frenzy (85 mm) were long enough.
- Fixed: the three short grips take the Bandit's 18 mm magazine drop, so the grip and baseplate reach -0.144. The hand
  does not move; the curl now finds the grip, and the little finger rests 1.2 mm off it (13 % of the segment within
  4 mm). Arsenal guns are not in the Unreal export (unchanged).
- Result: every firing finger on every gun has 10-18 % of its outer segment on the gun. In play the longer grip and
  the hand show together at rest and through the reload, with no gap under the little finger.
- Test: viewmodel-little-finger-grip-1306 (fails on the old code for the Classic, Shorty and Ghost).

## M44 — Knife fingers against the handle's length (guard, no defect)
- Checked: after M43, the same measure on the knife: for each of the six skins, the share of each finger's surface
  within 4 mm of the knife and the part it rests on, plus the finger centres along the handle; close renders of the
  field, obsidian, kunai and karambit hands; the field knife at rest and mid-slash in live play (Xvfb, headed Chromium).
- Found: no defect. Every finger rests on its handle with 16-23 % of its surface within 4 mm (karambit index finger,
  through the ring, 11 %), all on the handle part. None hangs past the pommel or onto the guard. In play the hand sits
  mostly below the screen.
- Also looked at: the open "trigger and index do not move on a shot". Both are built into the static batch and the
  skinned glove, and the trigger sits below the screen at the hip on every gun checked, so a press animation is a
  large change for a motion the player rarely sees. Left open.
- Test: knife-finger-handle-1306 (guard): every finger over 8 % (karambit index 6 %); it checks itself by sliding the
  field hand 4 cm toward the pommel, which drops a finger under the floor.

## M45 — Fingers against each other (guard, no defect)
- Checked: on all 20 guns at rest, each glove's fingers rebuilt as tubes from their 12-vertex rings. For each pair
  of neighbouring fingers, the thumb against the index and middle finger, and on two-handed pistols every support
  finger against every firing finger: the deepest overlap of one tube with the other. Live play (Xvfb, headed Chromium)
  with the Classic, Ghost and Spectre in first person.
- Found: no defect.
  - Neighbouring fingers overlap 0.6-2.4 mm along their whole length (knuckles 19.8 mm apart, tubes about 21 mm
    across), so they read as closed fingers with no gap.
  - The firing index on the trigger sits 10-22 mm apart from the middle finger, as intended.
  - Thumbs stay at least 11 mm clear of their own index and middle finger.
  - Support fingers press at most 3.1 mm into the firing hand (sheriff little finger; 1.7-2.7 mm elsewhere). That is
    under a third of a finger's radius and reads as contact in the renders and in play.
- Fixed: nothing.
- Test: viewmodel-finger-spacing-1306 (guard).
  - Neighbours must overlap 0.3-3 mm, thumbs must stay 5 mm clear, and support fingers on pistols must touch without
    going in more than 4 mm.
  - Self-check: knuckle spacing of 26 mm (splayed fingers, 4.2 mm gap) fails it; 14 mm (fingers sunk 4.1 mm into each
    other) fails it too.

## M46 — Wrist bend (guard, no defect)
- Checked: each glove's wrist bend, between the forearm (elbow to wrist bone) and the hand (wrist to the middle
  knuckles), split into flexion or extension and deviation toward the thumb or little finger.
  - Poses: all 20 guns at rest and through the reload, plus the operator bolt and the pump and lever actions
    (bucky, judge, marshal, outlaw) at seven phases.
  - Close-up renders of the most bent poses: operator mid-bolt, sheriff end of reload, rifleA mid-reload.
  - No separate live run: these poses were seen in play in M7, M19 and M43.
- Found: no defect.
  - Every wrist bends 27° or less in all. Flexion or extension is at most 25°, ulnar deviation at most 25° (operator
    firing hand at the bolt knob) and radial deviation at most 10°.
  - At rest the firing hand sits 4-13° bent with 4-11° ulnar deviation, as on a real pistol grip.
  - The pump support hands keep their rest bend through the stroke (the arm moves with the fore-end).
  - A human wrist reaches about 70-80° of flexion and extension, 30-35° ulnar and 20° radial deviation.
- Fixed: nothing.
- Test: viewmodel-wrist-range-1306 (guard).
  - Every pose must stay under 45° of flexion, 30° ulnar and 18° radial deviation.
  - Self-check: a reload wrist turned 1.2 rad (69°) instead of 0.32 rad fails it on the rifleB support hand.

## M47 — Trigger press on a shot
- Checked: the trigger blade and the index finger on every shot, on all 20 guns (geometry at rest and at full press:
  blade travel at the pad, the pad's clearance to the blade, the deepest index-finger point inside the gun); close
  renders from the side (rifleA, Classic, Sheriff, Operator); live play (Xvfb, headed Chromium): a Vandal burst and
  a Ghost shot.
- Found: nothing moved. The blade and the finger stood still through every shot and every spray.
- Fixed:
  - The blade turns back on its top pin, 4 mm at the pad's contact point (3.0-4.6 mm across the guns).
  - The index pad follows it. The finger bends at its middle joint, and both links keep their length. The joint gives
    way outward and down the grip. A bend in the finger's own plane pushed the middle joint up to 3 mm into the
    receiver (rifleA).
  - The pad bends with the middle link; turning it with the blade swung the link's blended rings 7 mm into the
    Sheriff's frame.
  - A single shot holds the trigger 60 ms and lets it forward over 80 ms, inside the fastest semi-automatic interval
    (Classic, 148 ms). An automatic gun holds it until the next round is due (at most 250 ms), so a spray keeps it
    back. A finger working a bolt or a pump lets go of it.
- Result:
  - The pad's clearance to the blade changes by at most 0.6 mm.
  - The deepest index-finger point inside the gun is 2.0 mm pressed (Guardian, 1.5 mm at rest). No gun goes more
    than 1.1 mm deeper than at rest.
  - Renders: the blade tips back under the pad and the middle joint bows out.
  - Live: no errors. In the first-person framing the trigger sits behind the hand, so the press mostly shows in close
    and side views.
- Test: viewmodel-trigger-press-1306 (the press curve and the renderer's call; blade travel, the pad on the blade,
  depth in the gun and the return to rest on all 20 guns; the Marshal's bolt lets go of the trigger). The probe page
  takes `trig=0..1`.

## M48 — The firing hand against the gun on a shot's kick
- Checked: every glove vertex at rest and at full kick (the value set on each shot, decaying at 22/s) on all 20 guns;
  the index pad against the trigger blade; the deepest finger point inside the gun at both; the Sheriff's hammer
  turning with the kick; side renders of the Stinger and the Sheriff before and after; live play (Xvfb, headed
  Chromium): a Vandal spray and a Sheriff shot.
- Found: the firing wrist flexed 2° against the gun on every shot (kick × 0.035 rad), on top of the whole viewmodel's
  own kick. The gun did not turn with the hand, so the hand slid on it:
  - The index pad moved 5.1-6.3 mm down and 2.4-3.9 mm toward the muzzle, against the trigger press (M47). The
    before renders show it off the blade: on the Stinger's guard bar, and behind the Sheriff's blade.
  - Fingers went deeper into the gun: Stinger and Bucky 0.6 to 2.8 mm (24 vertices), Operator 0.4 to 2.3 mm, Sheriff
    thumb 0.7 to 2.5 mm, Spectre 0 to 1.6 mm. Other hands lifted off their grips.
  - The hammer adds nothing: the Sheriff's thumb stays at 0.7 mm with it turned.
- Fixed: no wrist flex on a shot. The hands hold the gun; the viewmodel's kick and recoil still move gun and hands
  together. The bolt pull's wrist turn is unchanged.
- Result: every glove vertex stays where it rests at full kick on all 20 guns, with and without the trigger pressed.
  The renders show the pad on the blade at the kick. Live: the spray and the shot kick as before, without errors.
- Test: viewmodel-kick-grip-1306 (both gloves on all 20 guns at full kick, with and without the trigger pressed; it
  fails on the old code at 6.4 mm on rifleA).

## M49 — The sight picture when aiming down the sights (guard, no defect)
- Checked:
  - which guns aim in play (ADS zoom over 1: the two rifles, Stinger, Spectre, Bulldog, Guardian, Warden, Ares,
    Odin; the Marshal, Outlaw and Operator draw a scope, and the pistols, shotguns and Judge do not aim);
  - on all 20 guns at the ADS pose, every sight part's place in the viewmodel camera (rear aperture or ring,
    front post and dot) and rays from the eye along the axis and 4, 8 and 15 mrad around it;
  - ADS renders of every gun on the probe page, and live ADS (Xvfb, headed Chromium) with the Vandal, Guardian,
    Spectre, Bulldog, Stinger and Odin in the range.
- Found:
  - iron sights: the rear aperture is centred on the axis and the centre ray stops on the front dot (0.2 mm
    over the axis); rings and the pistols' notch are centred, and the pistols' post top sits 0.2 mm under the
    notch top; the rifles' front blade top is 0.8 mm under the axis;
  - nothing but the sights comes within 4 mrad of the crosshair on any gun that aims; live, the crosshair sits on
    the front post, dot or ring centre on all six.
- Fixed: nothing.
- Test: ads-sight-picture-1306 (guard; lowering the iron sight line by 6 mm fails it on the Stinger).

## M50 — Coplanar faces of different parts (z-fighting)
- Checked:
  - on all 20 guns at rest, every pair of triangles from differently coloured parts that lie in the same plane
    (normals within 0.01 rad, planes within 0.05 mm), and the area they share, by face direction;
  - close-up orbit renders of the largest pairs on the probe page, and the first-person view.
- Found:
  - the Phantom-style rifle's polymer side panels sat exactly on the receiver's sides (x = ±31.5 mm), and the
    dark strip on each panel sat exactly on the panel's faces: 22,565 mm2 of shared plane, which renders as
    crawling stripes across the side of the gun;
  - the panel fastener lay inside the receiver wall, so it never showed;
  - the other guns share at most 180 mm2 on faces the camera can see; the larger shared planes elsewhere are
    muzzle-facing end caps (Odin, Judge, Spectre, Ares, Ghost) and parts butted end to end, which the camera
    never sees.
- Fixed: each layer of the rifle's side stands proud of the one under it: panel 1.8 mm out from the receiver,
  strip and fastener 1 mm out from the panel. Close-ups show a clean panel with its strip and fastener.
- Result: no gun shares more than 180 mm2 of a visible plane with another colour (was 22,565 mm2).
- Test: `viewmodel-coplanar-faces-1306` (fails on the old panel placement).

## M51 — Coplanar faces on the knives, third-person guns and bodies
- Checked:
  - M50's measure on the six knife skins, the four guns defenders carry and the eleven parts of the agent body:
    faces of different colours in one plane, and (for third person, seen through the world camera's 5 cm near
    plane) within 1.5 mm, where a far defender's depth steps reach about a millimetre at 30 m;
  - close-up renders of the torso on the bot page, before and after.
- Found:
  - the torso's left chest panel lay exactly in the undershirt panel's plane (z .471 in body units) while its mirror
    stood .003 proud: the undershirt's diagonal edge showed through the panel as a dashed line;
  - knives: no shared plane; third-person guns: only the operator's rail side, 1 mm inside the scope mount's side
    (buried, one depth step at 30 m, one or two pixels there).
- Fixed: from field-agent-10 the left chest panel stands at .474 like its mirror. Hit queries cast against the body
  triangles, so field-agent-9 and earlier keep the flush panel. The close-up no longer shows the line.
- Result: no body part shares a plane (within 1.5 mm) between colours on field-agent-10.
- Test: `character-coplanar-faces-1306` (fails on the old body; knives and third-person guns as guards). The
  plane measure moved to `src/tests/helpers/coplanar.ts`, shared with `viewmodel-coplanar-faces-1306`.

## M52 — Face winding on the guns, knives and third-person guns
- Checked:
  - every non-skinned, single-sided part of the 20 first-person guns, the six knife skins and the four
    third-person guns: each part scanned alone with a ray grid (1/50 of its size) from the six axis directions,
    counting first hits that land on a back face (with back-face culling the renderer drops that wall);
  - close-up orbit renders of the sheriff's frame window, the default first-person view and the sheriff in play
    (headed Chromium), before and after.
- Found:
  - the sheriff's fluted cylinder wall (a hand-built strip) was wound toward its axis: every first hit on it was a
    back face (29,288 mm2). The renderer drew the far wall from inside, so the frame window showed a hollow
    half-pipe with the flutes as grooves, and the outer wall was missing on the left of the view in play;
  - nothing else: the next worst parts were one or two rays through seams of merged detail meshes (at most 2 % of
    the part), and the double-sided knife blades. The operator's hand-built receiver is wound outward.
- Fixed: the cylinder wall's triangles turn outward; the close-ups show a solid fluted cylinder in the window and
  the view in play shows its rounded outer wall. The Unreal mesh export is regenerated.
- Result: no part shows more than 2 % of its seen area from inside (the cylinder showed 100 %).
- Test: `viewmodel-winding-1306` (fails on the old cylinder); the scan is in `src/tests/helpers/winding.ts`.

## M53 — Shading normals against their faces (guard; the palm fold stays open)
- Checked:
  - every mesh of the 20 first-person guns (gloves included, in their bind pose), the six knife skins, the four
    third-person guns and the eleven body parts: faces with a vertex normal more than 90 degrees from the face, which
    the renderer lights from behind;
  - where the glove faces sit (skin bones, ring numbers, ring-to-ring advance) and close-ups of both hands on rifleA,
    and the first-person view on rifleA, the Classic and the Odin, before and after a trial fix.
- Found:
  - gun parts, knives and third-person guns: none;
  - gloves: on every gun, both hands, the palm loft folds where it turns toward the knuckle line (`palmAt`): its 42 mm
    wide ring there reaches 9-13 mm behind the previous ring's plane, so a band of faces turns inside out (vertex
    normals down to -1.0 against the face; 600-1,040 mm2 of faces per hand). It shows as a ragged bright band across
    the wrist side of the palm in close-ups;
  - body parts: the torso, head and limbs have smaller patches (worst -0.73), not yet looked at on screen.
- Tried: turning the folding rings toward each other until every edge runs forward (worst normal -0.45, a fifth of
  the area). Close-ups traded the bright band for a hard crease on the back of the hand and a shard at the index base;
  the first-person view looked the same either way (the firing palm is behind the gun). Not kept.
- Result: no change; the fold needs a palm reshaped around the turn, not a frame fix.
- Test: `viewmodel-normals-1306` (guard: gun parts, knives and third-person guns at zero; gloves under 1,300 mm2).

## M54 — Third-person body panels lit from behind
- Checked: every triangle of the eleven body parts in all ten field body versions (a vertex normal more than
  90 degrees from its face); which builder and outline each bad face came from; the turn of every panel outline
  corner; close-ups of the chest at 0, +-25 and 30 degrees elevation under the game's world lights, before and after.
- Found: every bad face was a panel wall at a sharp outline corner. Walls share their corner vertices, so where an
  outline turns sharply (the lapel tips turn 150 degrees) a narrow wall took the averaged normal of its wide
  neighbour and was lit from behind: 2.9 % of the torso (both lapels, strap ends, worst -0.64), and patches on the
  head (-0.73), the left arm (-0.40) and both boots (-0.56). Lofts were clean.
- Fixed: a panel corner that turns more than 100 degrees gets a second pair of wall vertices for the wall that starts
  there. Positions, colours, triangles and hit regions are unchanged (same 27,563 triangles and digest for all
  versions), so hit queries and replays are unaffected and no body version is needed.
- Result: back-lit share 0.00 % on every part except the head mask (0.01 %, one small face, worst -0.36). Close-ups:
  81-375 pixels change per view, all thin wall slivers at panel tips (lapels, strap, plate corners); no new crease.
  No live run: the change only touches these slivers, which a bot at play distance draws in a few pixels.
- Test: `character-normals-1306` (fails on the old code for all ten versions; pins the triangle digest).

## M55 — The palm's turn toward the knuckles
- Checked: on all 20 first-person guns, both gloves:
  - the palm loft's authored path (wrist, palm centre `palmAt`, knuckle line) and its turn;
  - inside-out faces on the palm loft alone and on the whole glove;
  - palm and wrist vertices inside the gun (fpen, bones 1-2), gun points inside each glove (gunin), and the gap
    from the palm's grip-facing side to the gun (rays along each vertex normal);
  - hand-only close-ups of rifleA (back and palm of both hands), first-person views at rest of rifleA, Classic, Odin,
    Spectre and Marshal, before and after, and live play (Xvfb, headed Chromium) with the default rifle.
- Found:
  - the palm runs up the grip to `palmAt` and turns 67-84 degrees there toward the knuckle line, over 31-50 mm, with
    84 mm wide rings, so the rings fold back through each other at the turn;
  - inside-out faces on the palm loft: 613-779 mm2 on every firing palm and 288-774 mm2 on every support palm;
  - on screen this was the ragged band M53 saw, plus a shard at the knuckles on the back of the firing hand and an
    angular, octagon-like outline on both palms; the support palm shows it under the handguard in the first-person
    view (rifleA, Marshal).
- Tried: a plain quadratic curve through the turn. The folds went, but the curve cut the corner toward the grip:
  firing palms went 2-4.8 mm into the grip's side panels (from 0-2.3).
- Fixed (`ViewmodelArms`, `PALM_TURN_LIFT`):
  - the palm follows a quadratic curve with `palmAt` as its control point, and is never lower over the grip (along
    the palm normal) than the old path;
  - mid-way it is lifted at most 4 mm (firing) or 2.5 mm (support), where the turned rings' wide edges dip toward
    the grip.
- Result:
  - inside-out palm faces: 0 on every firing palm (Odin 17 mm2) and 0-40 mm2 on support palms. Whole gloves: at
    most 384 mm2, the rest at the finger bases;
  - contacts are as before or better on every gun:
    - palm vertices in the gun: at most 1.0 mm (firing; was up to 2.3) and unchanged on the support side (Stinger
      5.0 mm at the wrist, M38; Spectre 1.7);
    - gun points in the gloves: the same or fewer (Spectre support 22 points at 3.1 mm, now 18 at 2.2);
    - the firing palm's closest tenth sits 1.5-3.9 mm off the grip (was 1.4-4.6). The support palm sits 0.5-1.8 mm
      further off the handguard (closest tenth 2.6-7.1 mm on the rifles; the pistols' support palm cups the firing
      hand).
  - Close-ups: smooth back and palm outlines, no shard. First person: 420-3,500 pixels change per gun, all on the
    palms' outlines. Live: the support palm under the handguard is smooth.
- Also found: `viewmodel-finger-spacing-1306` (M45) read finger rings in blocks of 12 from vertex 0. The palm's ring
  count put the fingers off that stride, so it mixed half rings: 0.6-2.4 mm between neighbours and 3.1 mm into the
  firing hand. The new count lines them up by chance, and the same fingers then read 0.8-1.1 mm and 2.6 mm, with a
  0.2 mm gap between the cupping ring and little fingers on the pistols. These are the same fingers, and both the old
  and new palm code give the same values when read from the first finger ring. The test now starts there and allows
  a gap up to 0.5 mm.
- Test:
  - `palm-turn-1306`: under 60 mm2 per palm. All 40 hands fail on the old code;
  - `viewmodel-normals-1306`: the glove limit is now 450 mm2, down from 1,300.

## M56 — Finger bases on the firing hand
- Checked: on all 20 first-person guns, both gloves, at rest:
  - inside-out faces per loft (sleeve, cuff, palm, knuckle ridge, each finger, thumb) and the rings they sit on;
  - each firing finger's authored path in grip coordinates (along, angle, distance from the grip axis), the turn at
    every joint, and each ring's nearest distance to the gun;
  - side effects: glove vertices in the gun (fpen), outer-segment contact (M43), thumb-to-finger clearance (M45), the
    two-handed pistol hold, and the bolt hand through its stroke;
  - close-ups of rifleA (both sides), the Marshal and the Classic, before and after, and live play (Xvfb, headed
    Chromium) with the default rifle.
- Found:
  - the firing palm leaves spheres so the cupping hand's fingers stop on it, and the firing hand's own fingers met
    them too. Every middle, ring and little finger left its knuckle 25 mm outward onto them (first curl mark 21-28 mm
    off the grip), then bent 93-110 degrees back down onto the grip;
  - at that bend the rings folded inside out: 36-67 mm2 per finger, plus the thumb on the Operator (169) and the
    Marshal (142). The fingers also stood off the grip by the knuckles, as the bulge in the close-ups shows.
- Fixed (`ViewmodelArms`):
  - a palm's spheres no longer stop its own fingers;
  - the thumb's path is found first, and a firing finger stops 28 mm (centre to centre) short of it
    (`FINGER_THUMB_CLEAR`). Wrapping the grip itself, the middle fingertip had reached the thumb tip and gone up to
    4.6 mm into it;
  - the bolt hand's fingers open sooner on the way to the knob (`KNOB_FINGER_EASE` 0.2, was 0.5): flush on the grip,
    they cut 4-5 mm into it at the start of the stroke;
  - two-handed pistols (Sheriff, Classic, Shorty, Frenzy, Ghost, Bandit) keep the old path. Their cupping hand covers
    the finger bases and rests on them: with the new path the Classic's support little finger hung 14 mm off the firing
    hand, and the firing ring fingertip went 6.5 mm into the support palm.
- Result (the 14 guns without a cupping hand):
  - finger-base folds 0 and thumb folds 0; each glove's remaining folds are the trigger pad's hook (37-52 mm2);
  - firing fingers: the worst ring is 3.5-8.9 mm from the gun (was 22-28 mm) and the mean 1.3-3.2 mm (was 5.6-10.3);
  - thumbs clear the index and middle finger by 6.2 mm or more;
  - outer segments within 0-2.3 mm of the gun (contact share 5.6-15 %, was 11-18 %, since they now reach round the
    grip's far corner);
  - glove vertices in the gun: at most 1.1 mm, single vertices, as before.
  - Close-ups: the fingers wrap the grip without the bulge at the knuckles, and the thumb sits clear above the middle
    fingertip. Live play shows the default rifle as before (the firing hand is behind the gun).
- Tests:
  - new `finger-base-1306`: no folds on the middle, ring and little finger or the thumb, and every curl ring within
    9.5 mm of the gun; fails on the old code for all 14 guns;
  - `viewmodel-little-finger-grip-1306`: share above 5 % and a new nearest-gap check under 2.5 mm;
  - `viewmodel-normals-1306`: glove limit down from 450 to 260 mm2 (pistols up to 251).

## M57 — The trigger finger's turn into its pad
- Checked: the firing index finger on all 20 guns: the tube's fold area (faces whose vertex normals turn more than
  90 degrees from the face), the turn between neighbouring ring centres, ring spacing and radius along the finger;
  which finger vertices lie inside a gun part at rest and pressed; close-up renders of rifleA (side and from below),
  Classic and Guardian before and after; live first-person play (Xvfb, headed Chromium, rifleA).
- Found: the finger's path is knuckle, middle joint, pad joint, pad end, and the pad joint turns it 70-84 degrees into
  a 10 mm pad segment. Drawn through that corner, the rings next to it sat 3.4 mm apart and turned up to 40 degrees
  (52 on the pistols) each, so the 8.6-9.1 mm tube folded inside out on the inner side: 37-52 mm2 on the rifles and
  SMGs, 95 mm2 on the five pistols, seen as a dark pinched crease under the finger. The middle joint itself turns only
  4-9 degrees. In the default first-person view the finger is under the receiver, so it shows in close views only.
- Fixed: the pad joint's corner is rounded with an arc of up to 12 mm radius, tangent to the middle segment and the
  pad, ending on the same pad point (an arc that would end within 30% of the pad's end ends on it). The arc is
  checked against the gun at 90% of the tube radius and tightens in steps where it meets a part (it cuts the corner
  by up to 3 mm); the pad's rounded tip keeps the pad's direction. The pad joint bone stays at the corner, so the
  trigger press (M47) moves exactly as before.
- Result: fold area 0 on every rifle, SMG, shotgun, sniper and machine gun and 3 mm2 on the pistols; the sharpest
  ring turn is 11-20 degrees. Finger points inside a part stay as before (the pad on the blade, at most 1.5 mm).
  Renders: the crease under the turn is gone on all three guns; the pad still rests across the blade.
- Tests: `index-pad-fold-1306` (all 20 guns; fails on the old code on every gun). Trigger press, pad, clearance,
  grip contact and normals tests pass unchanged.

## M58 — Knife fingers over steps in the handle
- Checked:
  - inside-out faces per loft and the sharpest turn between ring centres on every finger and thumb of both gloves on
    all 20 guns (bind pose), and on the four knife fingers of all six skins, closed and in the three draw-spin
    opening stages (M53 had checked only the knives themselves, not the knife hand);
  - each knife finger's path: step length, distance from the handle axis, and turn at every point;
  - finger-to-handle distance (share within 4 mm, rings within 1 mm, median and largest ring gap) before and after;
  - close-ups of the karambit hand from four sides before and after, the first-person view of the karambit, tanto
    and field knife, and live play with the karambit (Xvfb, headed Chromium, two slash combos).
- Found:
  - knife fingers rest on the handle's outermost surface within 0.3 rad of each point. Where a side scale or liner
    edge enters that window, the resting distance jumps within one 2.2 mm step: 3.3 mm on the karambit's middle,
    ring and little finger, which turned 75-81 degrees there (and 39 at the knuckle), 1.5 mm on the tanto;
  - their 8-10 mm tubes folded inside out: 143-240 mm2 per karambit finger, 14-56 mm2 on the tanto. The karambit's
    fingers looked stepped and broken in close views (the ring grip turns the back of the hand to the camera); the field, kunai, aether
    and obsidian hands have no fold;
  - guns: as before (M56/M57), the remaining folds are the two-handed pistols' firing fingers (36-65 mm2) and some
    support palms (10-40 mm2); new: the Spectre support thumb (75 mm2, under the handguard).
- Fixed (`KnifeView`, `FINGER_RAMP` 0.25): the resting distances along each finger are raised, never lowered, so
  they change by at most a quarter of the step length; the knuckle's own lift above the palm is added as before.
- Result:
  - folds: 0-2 mm2 on every knife finger except the karambit's index through the ring (26 mm2 at its knuckle, as
    before); the sharpest turn is 22-23 degrees (was 41-81). The opening stages follow (they uncurl the same path);
  - field, kunai, aether and obsidian are unchanged; tanto points rise at most 1.0 mm, karambit points up to 3.6 mm
    before a step. Karambit fingers: share within 4 mm 14-16 % (was 17-23 %, M44 guard 11 % and up), median ring gap
    2.7-3.1 mm (was 2.1-2.5), largest ring gap 8.9 mm (was 10.2);
  - close-ups show smooth fingers round the handle; live play shows the same through slashes.
- Test: `knife-finger-fold-1306` (all six skins, closed and opening stages; fails on the old code for the tanto
  and karambit).

## M59 — The support thumb's tip on a short fore-end
- Checked:
  - inside-out faces, ring-centre turns and ring step lengths along the support thumb of all 20 guns (bind pose);
  - the thumb's last-joint angle to the barrel, gun parts inside the support glove and the share of thumb
    vertices within 3 mm of the gun, before and after;
  - close-ups of the Spectre support hand from two sides before and after, and live first-person play with the
    Spectre and Judge (Xvfb, headed Chromium).
- Found:
  - the thumb's lie-along walk stops at the fore-end's front. On seven guns (rifleA, rifleB, Operator, Spectre,
    Bulldog, Judge, Stinger) it ended before the thumb's length, and the joints it had not reached repeated the end
    point: the tip ring steps fell to 3.5-5.5 mm after 10-14 mm ones (25-45 % of the middle steps);
  - the ring spline curled round that stub: on the Spectre it turned 43 degrees there and folded 75 mm2 of the thumb
    inside out under the handguard (Judge 2 mm2); close-ups showed a pinched hook at the thumb tip.
- Fixed (`ViewmodelArms`, `lieAlong`): a walk that ends short is run again over the length it reached, so the
  joints are spaced along it, as the finger paths already do. Two other fixes were tried and dropped: spreading the
  turn over the reachable run raised the Spectre's last-joint angle to 55.4 degrees (over the M23 limit), and
  easing the forward stop only reduced the fold to 61 mm2.
- Result:
  - folds: 0 mm2 on every support thumb (Spectre was 75, Judge 2); the Spectre tip turn is 26 degrees (was 43);
  - tip steps are 54-99 % of the middle ones (Spectre 5.4-5.6 mm). Last-joint angles rise 1-5 degrees, all under
    55 (Spectre 51.5, Judge 46.0, rifleA 41.2);
  - gun parts inside the support glove are unchanged (counts and worst depths identical); thumb vertices within
    3 mm of the gun are similar (Spectre 4.0 -> 3.3 %);
  - close-ups show a straight, rounded thumb tip; live play shows the same.
- Test: `support-thumb-stub-1306` (fold on all 20 guns; tip spacing on five guns; fails on the old code for the
  Spectre fold and the spacing on rifleA, Operator, Spectre, Judge and Stinger).

## M60 — Palm rings across the turn into the knuckles
- Checked:
  - inside-out faces per loft on both gloves of all 20 guns (bind pose), and along the palm loft: ring steps and how
    far each ring's two wide edges advance past the previous ring's plane;
  - where the folded faces sit (root space after the first-person pose) and close-ups aimed at them on the Operator
    and Spectre (hands only), first-person views of five guns before and after, gun parts inside both gloves, and how
    far the palm's vertices move;
  - live first-person play with the Operator and Stinger (Xvfb, headed Chromium).
- Found:
  - after M55 the palm loft still folded 10-40 mm2 on 14 support palms (Spectre 40, Stinger 36, Operator 34) and on
    the Odin's firing palm (17). The folds sit at the knuckle end, under the handguard on its far side;
  - the palm's quadratic curve slows into the knuckle line (ring steps fall from 17 to 5.6 mm). Its last sideways
    turn of about 40 degrees fell between two rings 6 mm apart, so the 84 mm wide ring's inner edge stopped
    advancing or stepped back (Spectre -1.9 mm). The firing palm turns the other way and kept 1.1 mm;
  - not this fold: the Operator's support hand shows small shards where the palm's end meets the finger bases, from
    below with the gun hidden; they stay after the fix (new Open item).
- Tried: sampling the curve once more before its end (more folds: 13-26 mm2 on most firing palms); limiting each
  ring's turn so its edges stay ahead (the lag built up at the last rings, which then folded up to 84 mm2).
- Fixed (`ViewmodelArms`, `PALM_RING_SMOOTH`): palm rings face a weighted mean (1, 2, 3, 2, 1) of the tangents of
  the five rings around them, which spreads the turn over them. The path and ring sizes are unchanged.
- Result:
  - folds: 0 on every palm, both hands, all 20 guns; every other loft is unchanged;
  - palm vertices move at most 2.2-3.1 mm, at the ring edges. Gun parts inside the gloves: the same on 10 of 12 guns
    measured, Spectre support 16 -> 18 points over 1 mm (worst 2.2 mm as before), rifleB firing 10 -> 8;
  - first person: 11-33 pixels change per gun, on the palm outlines; close-ups and live play look the same.
- Test: `palm-ring-turn-1306` (both palms of all 20 guns under 3 mm2; fails on the old code for 15 guns).

## Open (after M60)
- Two-handed pistols keep the old firing path; re-seating the cupping hand on a flush firing hand would unfold them.
- Support hand, seen from below with the gun hidden: small shards where the palm's end meets the finger bases
  (Operator, M60); hidden under the handguard in play.
- Hidden support contacts under 3.1 mm (M26, M38): finger bases on the vents (the Spectre palm is 2.2 mm after M55).
- Reload: the Stinger and Spectre magazine passes through the support wrist below the frame (M38).
- Knife: the draw-spin blade still passes through the sleeve below the screen edge (M11).
- Third person: the fists are solid, so a close look shows no fingers round the grip or the magazine well. Hit
  queries cast against the same triangles, so fingers there need a new body version (M49 note).
- Coplanar end caps on muzzle-facing faces (Odin 2,781 mm2, Judge, Spectre, Ares, Ghost) only show from the front,
  for example in a future inspect pose (M50).

## M61 — The palm's end against the finger bases (guard, no defect in play)
- Checked:
  - the palm loft's end cap on both gloves of all 20 guns: how much of it lies outside every finger, thumb and
    knuckle-ridge tube (bind pose), and a map of where; close-ups of the Operator's support hand with the gun hidden;
  - how much of the cap is in view: points on it cast from the viewmodel camera (16:9, also 4:3 at rest) against the
    gun and both gloves at rest, aimed, mid-draw (0.3, 0.6), through the reload (0.1-0.9), on a shot's kick and in the
    pump/bolt stroke (0.3, 0.6), 20 guns; first-person renders of the worst case; live play with the Operator, Spectre
    and Shorty (Xvfb, headed Chromium).
- Found:
  - the palm ends in a flat lid 82 x 34 mm across the knuckle line. The finger bases (10.5 mm round) and the knuckle
    ridge cover its back half, but its palm-side half stands 6-7 mm past them: 25-65 % of the lid (300-800 mm2) on
    every glove. That is the M60 item: with the gun hidden it reads as a ledge with saw-tooth edges where the finger
    bases cut it;
  - it faces the grip or the fore-end. In view: nothing at rest (all 20 guns, both aspects), aimed, through the
    reload, on the kick or in the actions; at most 1-3 mm2 on a pistol's support hand mid-draw, where the hands are
    small and seen from behind. Live play shows none of it;
  - thinning the lid toward the finger thickness (17 to 10 mm half-thick) still left 230-260 mm2 outside the fingers,
    because each finger tube starts with its own flat cap at the knuckle.
- Fixed: nothing (out of view in every pose measured).
- Test: `palm-end-hidden-1306` (guard: less than 5 mm2 of either palm lid in view on six guns over seven poses; a
  100 x 70 mm lid fails it).

## Open (after M61)
- Two-handed pistols keep the old firing path; re-seating the cupping hand on a flush firing hand would unfold them.
- The palm's flat end stands past the finger bases on the palm side (M61); out of view in play, but a future inspect
  pose or a closer camera would need finger roots that start inside the palm.
- Hidden support contacts under 3.1 mm (M26, M38): finger bases on the vents (the Spectre palm is 2.2 mm after M55).
- Reload: the Stinger and Spectre magazine passes through the support wrist below the frame (M38).
- Knife: the draw-spin blade still passes through the sleeve below the screen edge (M11).
- Third person: the fists are solid, so a close look shows no fingers round the grip or the magazine well. Hit
  queries cast against the same triangles, so fingers there need a new body version (M49 note).
- Coplanar end caps on muzzle-facing faces (Odin 2,781 mm2, Judge, Spectre, Ares, Ghost) only show from the front,
  for example in a future inspect pose (M50).

## M62 — Third-person gun proportions against first person
- Checked:
  - overall size of the four defender guns (rifleA, rifleB, Operator, Sheriff) against their first-person models,
    and the Sheriff part by part (frame, barrel, muzzle, sights);
  - side and three-quarter renders of a defender aiming and holding each gun (bot probe), first-person side views
    with the gloves hidden.
- Found:
  - the rifles and the Operator are within 4 % of first-person length (1014 / 1006, 1039 / 1023, 1294 / 1332 mm);
    their height is lower by design (shorter magazine and sight tower) and reads the same at range;
  - the Sheriff was 319 mm long against 490 mm in first person (65 %). Its barrel was a 24 mm rod ending 135 mm past
    the frame, while the first-person barrel is a 36 mm square shroud with a muzzle cap 272 mm out. Beside the
    rifles the defender's revolver read as a thin toy.
- Fixed: the third-person Sheriff barrel is a 34 mm slab shroud flush with the frame top, ending with a dark muzzle
  cap 190 mm past the frame; the front post moved onto the shroud. The gun is now 362 mm (74 %), in line with the
  smaller third-person frame. Holds, crouch, floating-part, winding and normal checks are unchanged.
- Test: `defender-gun-proportions-1306` (each defender gun at least 72 % of its first-person length; the Sheriff
  barrel at least 30 mm tall at z .18 and reaching 170 mm past the frame nose). The old model fails both.

## Open (after M62)
- Two-handed pistols keep the old firing path; re-seating the cupping hand on a flush firing hand would unfold them.
- The palm's flat end stands past the finger bases on the palm side (M61); out of view in play, but a future inspect
  pose or a closer camera would need finger roots that start inside the palm.
- Hidden support contacts under 3.1 mm (M26, M38): finger bases on the vents (the Spectre palm is 2.2 mm after M55).
- Reload: the Stinger and Spectre magazine passes through the support wrist below the frame (M38).
- Knife: the draw-spin blade still passes through the sleeve below the screen edge (M11).
- Third person: the fists are solid, so a close look shows no fingers round the grip or the magazine well. Hit
  queries cast against the same triangles, so fingers there need a new body version (M49 note).
- Coplanar end caps on muzzle-facing faces (Odin 2,781 mm2, Judge, Spectre, Ares, Ghost) only show from the front,
  for example in a future inspect pose (M50).
- Third person: defender guns are lower than first person (rifle 243 vs 397 mm, Sheriff 170 vs 260 mm); the
  first-person sight towers and long magazines are not carried over (M62).

## M63 — Where the hip bore points
- Checked:
  - the bore line of all 20 guns in the hip pose at rest (16:9): where it crosses the line of sight, where it points
    at 20 m, and on screen the angle between the barrel and the player's tracer, which is drawn from the muzzle's
    screen position to the crosshair; live play (Xvfb, headed Chromium) with the Vandal, Sheriff, Spectre and Odin,
    with the barrel line and the tracer's path drawn over the frames, before and after the change;
  - the first-person lengths M62 compared against, with hidden parts left out.
- Found:
  - the hip yaw (.16 rad on the rifles, .09-.1 on the long arsenal guns, .07 on the pistols) turned every barrel
    across the line of sight 1.9-2.9 m in front of the camera. At 20 m the rifles pointed 8.3 degrees left of the
    crosshair, the others 3.6-5.0; on screen the Vandal aimed at the target group left of the crosshair;
  - every hip shot's tracer therefore left the muzzle 8-23 degrees off the barrel's line (22.5 on the rifles, 14.8
    on the Sheriff, 17-20 on the heavy guns);
  - M62's first-person lengths included the hidden muzzle-flash cone (70-80 mm past the muzzle). Visible lengths:
    Sheriff 433 mm (barrel 201 mm past the frame, not 272), rifles 934-949, Operator 1227. The M62 conclusion
    stands: the old third-person Sheriff was 74 % of first person, now 86 %; the rifles and Operator are 5-10 % longer.
- Fixed: the hip yaw is .03 on the rifles, the Operator and the long arsenal guns and .013 on the pistols, so the
  bore meets the line of sight about 8 m out. The tracer now leaves the barrel at 0.8-5.9 degrees; the muzzle moves
  10-60 px right at 1280 x 720 and both gloves stay on screen (the framing, near-plane and hand checks pass
  unchanged). ADS is unchanged (the yaw blends out). The M62 test measures visible parts only (80-112 %).
- Test: `hip-bore-convergence-1306` (every gun's bore crosses the line of sight more than 5 m out, the tracer leaves
  the barrel at under 7 degrees, the muzzle stays right of centre; all 20 fail on the old yaw).

## Open (after M63)
- Two-handed pistols keep the old firing path; re-seating the cupping hand on a flush firing hand would unfold them.
- The palm's flat end stands past the finger bases on the palm side (M61); out of view in play, but a future inspect
  pose or a closer camera would need finger roots that start inside the palm.
- Hidden support contacts under 3.1 mm (M26, M38): finger bases on the vents (the Spectre palm is 2.2 mm after M55).
- Reload: the Stinger and Spectre magazine passes through the support wrist below the frame (M38).
- Knife: the draw-spin blade still passes through the sleeve below the screen edge (M11).
- Third person: the fists are solid, so a close look shows no fingers round the grip or the magazine well. Hit
  queries cast against the same triangles, so fingers there need a new body version (M49 note).
- Coplanar end caps on muzzle-facing faces (Odin 2,781 mm2, Judge, Spectre, Ares, Ghost) only show from the front,
  for example in a future inspect pose (M50).
- Third person: defender guns are lower than first person (rifle 243 vs 397 mm, Sheriff 170 vs 260 mm); the
  first-person sight towers and long magazines are not carried over (M62).
- The hip bore meets the line of sight about 8 m out; while moving, the sway and bob turn it a little more (M63).

## M64 — The hip bore while moving (guard, no defect)
- Checked:
  - all 20 guns at the hip with the game's viewmodel motion (bob, strafe shift and tilt, turn sway) for 3 s of
    running forward and strafing left and right at 5.4 m/s, plus turns at 3 and 10 rad/s on seven guns: where the
    bore crosses the line of sight, and the screen angle between the barrel and the tracer (M63 measure);
  - live play (Xvfb, headed Chromium) firing the Odin while strafing and the Sheriff, frames 40-90 ms after the press.
- Found:
  - the bob and strafe motion move the gun sideways and roll it about the bore but never turn it, so running and
    strafing add at most 0.7 degrees to the rest angle (Odin 5.9 -> 6.3) and the bore still meets the line of
    sight 6.6-8.9 m out; the live tracers leave along the barrel while strafing;
  - turning trails the gun by design (springy lag up to 0.036 rad): 3 rad/s adds up to 3 degrees, a 10 rad/s flick
    up to 5 (Odin 10.7 degrees for the length of the flick). Cosmetic and momentary, left as is.
- Fixed: nothing.
- Test: `hip-bore-moving-1306` (all 20 guns, running and both strafes: under 1.5 degrees over rest and crossing past
  5 m). Turning the bob into yaw (6 x the side bob) fails all 20.

## Open (after M64)
- Two-handed pistols keep the old firing path; re-seating the cupping hand on a flush firing hand would unfold them.
- The palm's flat end stands past the finger bases on the palm side (M61); out of view in play, but a future inspect
  pose or a closer camera would need finger roots that start inside the palm.
- Hidden support contacts under 3.1 mm (M26, M38): finger bases on the vents (the Spectre palm is 2.2 mm after M55).
- Reload: the Stinger and Spectre magazine passes through the support wrist below the frame (M38).
- Knife: the draw-spin blade still passes through the sleeve below the screen edge (M11).
- Third person: the fists are solid, so a close look shows no fingers round the grip or the magazine well. Hit
  queries cast against the same triangles, so fingers there need a new body version (M49 note).
- Coplanar end caps on muzzle-facing faces (Odin 2,781 mm2, Judge, Spectre, Ares, Ghost) only show from the front,
  for example in a future inspect pose (M50).
- Third person: defender guns are lower than first person (rifle 243 vs 397 mm, Sheriff 170 vs 260 mm); the
  first-person sight towers and long magazines are not carried over (M62).
- The Sheriff's shot kick lifts the gun steeply in the first 40-90 ms (seen live in M64); not yet measured against
  the hand and the screen edge.

## M65 — The kick of a hip shot, gun by gun
- Checked: one hip shot on all 20 guns posed as the renderer does it (the base pose's own kick decaying at 13/s on the
  Sheriff and 22/s on the others, plus the 12.53 recoil springs), at 240 Hz for 0.5 s: the gun's pitch, how much of it
  arrives in the first frames, the muzzle's height on screen and how long it takes to settle; where the Sheriff's two
  kicks come from in the history; live play (Xvfb, headed Chromium) with the Sheriff at rest and on three shots,
  before and after.
- Found:
  - the Sheriff kept its pre-12.53 kick (.29 rad of pitch and 68 mm back, from the 5.00 viewmodel) on top of the
    12.53 springs, which already flip it as hard as the Shorty (6.5 and 6.8 rad/s; the rest 1.4-5.2). It snapped up
    15 degrees in a single frame, peaked at 17 degrees 8 ms after the shot with the muzzle above the crosshair, and
    stayed over 1 degree for 270 ms. Every other gun peaks at 1.9-5.5 degrees, 25-29 ms after the shot, and settles
    in about 90 ms;
  - in the live frames the revolver at rest already stands tall in perspective, so the low frame rate under Xvfb
    (12 fps) shows the kick only partly; the measurement is the evidence.
- Fixed: the Sheriff's own kick is a third of what it was (.1 rad of pitch, 35 mm back). It now peaks at 8.4 degrees
  after 25 ms, 7.3 degrees in the first 8 ms, keeps the muzzle at the crosshair line and settles in 125 ms: still the
  hardest kick, about 1.5 times the next (Shorty 5.5). The hammer, cylinder and recoil springs are unchanged.
- Test: `sheriff-kick-1306` (peak under 10 degrees, under 8 in the first 8 ms, muzzle not above the crosshair, settled
  in 150 ms; still 1.3 times every other gun's peak). The old pose fails the first.

## Open (after M65)
- Two-handed pistols keep the old firing path; re-seating the cupping hand on a flush firing hand would unfold them.
- The palm's flat end stands past the finger bases on the palm side (M61); out of view in play, but a future inspect
  pose or a closer camera would need finger roots that start inside the palm.
- Hidden support contacts under 3.1 mm (M26, M38): finger bases on the vents (the Spectre palm is 2.2 mm after M55).
- Reload: the Stinger and Spectre magazine passes through the support wrist below the frame (M38).
- Knife: the draw-spin blade still passes through the sleeve below the screen edge (M11).
- Third person: the fists are solid, so a close look shows no fingers round the grip or the magazine well. Hit
  queries cast against the same triangles, so fingers there need a new body version (M49 note).
- Coplanar end caps on muzzle-facing faces (Odin 2,781 mm2, Judge, Spectre, Ares, Ghost) only show from the front,
  for example in a future inspect pose (M50).
- Third person: defender guns are lower than first person (rifle 243 vs 397 mm, Sheriff 170 vs 260 mm); the
  first-person sight towers and long magazines are not carried over (M62).

## M66 — How close the hip view comes to the crosshair (guard, no defect)
- Checked: in M65's live frames the Sheriff's revolver stood tall in the middle of the view. Every gun at the hip, with
  its gloves, projected through the viewmodel camera at 4:3, 16:9 and 21:9, at rest and early in a shot's kick: the
  on-screen top edge, the share of the screen covered and the nearest visible vertex to the crosshair (on a 720 px tall
  screen); live play (Xvfb, headed Chromium) at 4:3 with the Sheriff and the Shorty.
- Found: no gun comes near the crosshair. The nearest visible part is 57-138 px from it at 4:3 and 77-184 px at 16:9
  and 21:9 (the vertical field is fixed from 16:9 up); an early kick brings it at most 15 px closer (Sheriff 52 px at
  4:3). A head at 20 m is about 15 px tall. The pistols cover 3.6-4.9 % of a 16:9 screen and the rifles 13 %; the
  Sheriff's tall look is its rear end seen in perspective, with its top edge level with the crosshair 70 px to the right.
- Fixed: nothing.
- Test: `hip-crosshair-clearance-1306` (all 20 guns, rest and shot: over 45 px at 4:3 and 60 px at 16:9). Moving the
  Sheriff's hip 50 mm toward the centre fails it (22 px).

## M67 — Where the draw starts
- Checked: the first frame of the draw (weapon swap) for all 20 guns, gloves included, at 4:3, 16:9 and 21:9: the
  highest vertex in front of the camera and inside the view's width, the share of the rest view's pixels already on
  screen in close renders, and every 60 fps frame of the rise; live play (Xvfb, headed Chromium, 4:3) with the draw
  held at 0, 5, 10 and 20 % on swaps to the Classic and the Vandal, before and after the change.
- Found: the draw is designed to rise from below the screen, but its start drop is shared (200 mm, 160 mm for pistols,
  230 mm for heavies) while the guns sit at different heights at the hip. In the first frame at 4:3 every gun but the
  Bucky was already partly in view: a quarter of a pistol (25-27 % of its rest pixels), a third of the Sheriff (35 %),
  the Vandal and Phantom sights (10-12 %), the Outlaw and Shorty (11-14 %). At 16:9 the pistols, Vandal, Phantom and
  Sheriff showed too. The old gun leaves at once, so the new one appeared out of nothing; live, the Classic and its hand
  were in view the instant 2 was pressed.
- Fixed: each gun gets its own extra start drop (`DRAW_START_DROP`, 70-200 mm: what it needs at 4:3, the tallest
  view, plus 15 mm for the walk bob), passed to `drawPose`. Only the start moves; the rise still ends at the same
  fraction of the equip time, the rest pose, the rack timing and the sound are unchanged.
- Result: every gun is out of view in the first frame at 4:3, 16:9 and 21:9 (with 10 mm of bob added), rises every
  frame and comes into view before a fifth of its draw. Live: nothing on screen at 0 %, the Classic's muzzle and the
  Vandal's barrel come up from the bottom edge at 5 %.
- Test: draw-start-hidden-1306 (all 20 guns fail on the old code).

## M68 — Where the knife draw starts
- Checked: the first frame of the knife draw for all six skins (knife, hand, forearm and sleeve) at 4:3, 16:9 and
  21:9: the highest vertex in front of the camera and inside the view's width, and each 60 fps frame of the rise;
  close renders at 16:9; live play (Xvfb, headed Chromium, 4:3) with the karambit draw held at 0, 10, 20 and 30 %,
  before and after the change.
- Found: as with the guns before M67, the knife draw lowers every skin by one shared 200 mm while the grips hold the
  blade at different heights. In the first frame at 4:3 every skin was partly in view (35-55 mm too high; the karambit
  137 mm, its blade and ring), and the karambit's blade tip also at 16:9 (71 mm). Live, its blade and orange handle
  were on screen the moment 3 was pressed.
- Fixed: `KNIFE_DRAW_DROP` gives each skin the extra drop it needs at 4:3 plus 15 mm for the walk bob (50-155 mm),
  scaled by the same lift curve. The elbow still follows the fist by half, so the forearm stays joined; the spin,
  the hand opening and the rest pose are unchanged.
- Result: every skin is out of view in the first frame at 4:3, 16:9 and 21:9 (with 10 mm of bob added) and comes into
  view within the first third of the draw. The knife hand, spin, wrist, sleeve and near-plane tests pass unchanged.
  Live: nothing on screen at 0 and 10 %; the karambit's tip comes up at 20 %.
- Test: knife-draw-start-hidden-1306 (all six skins fail on the old code).

## M69 — The reload pose at the end of short reloads
- Checked: the first-person reload pose frame by frame (60 Hz) on all 20 guns and every missing-round count, as the
  renderer computes it; the end of a Bucky reload (one round) and an Outlaw reload (one round) in live play (Xvfb,
  headed Chromium), recording the gun's roll each rendered frame, before and after the fix.
- Found: the renderer timed every reload against the profile's full reload time. Round-by-round reloads (Bucky and
  Marshal, 0.5 s a round against 2.5 s) and the Outlaw's one-round reload (2.3 s against 3.8 s) end sooner, so the pose
  stopped part-way and snapped back to rest in one frame: 0.57-0.96 of the full pose, up to 24 degrees of roll, 6 degrees
  of pitch and a 172 mm magazine jump. Live: the old Outlaw rolled 24.1 degrees and the old Bucky 14.0 degrees in one
  frame at the end. The other 17 guns change at most 0.06 of the pose per frame.
- Fixed: the reload pose runs over the reload the weapon is actually running (reloadProgress), so a one-round load
  dips and rises within its 0.5 s.
- Result: on every gun and count the pose now moves at most 0.105 of its range per 60 Hz frame and is at rest when the
  reload ends. Live: the largest frame-to-frame roll is 4.4 degrees on the Outlaw and 9.6 degrees on the Bucky (a
  0.5 s dip at the Xvfb frame rate of about 30 fps), with no snap at the end.
- Test: reload-pose-continuity-1306 (every gun and missing count stays under 0.12 of the pose per frame; the short
  reloads run the whole pose and end at rest; the renderer uses the same progress). On the old code it fails.

## M70 — Mechanical cycles at their edges (guard, no model defect)
- Checked: whether the Bucky pump and Marshal bolt strokes end before the next round can fire, at hip, aimed and
  alternate fire rates; how the Sheriff's cylinder index resets when a reload ends; which guns have a part that a
  reload moves (the magazine group) and where the support hand goes; close-up renders of the four per-round and
  break-action guns at rest and mid-reload; live play (Xvfb, headed Chromium) firing the Bucky and Marshal at their
  fastest rate and recording the stroke every rendered frame.
- Found:
  - The strokes end at 0.70 s (Bucky) and 0.56 s (Marshal), inside every interval (0.91 s; 0.67 and 0.83 s aimed).
    Live: both ran the full stroke and stood at rest on the frame before each of the next three shots.
  - The Sheriff's cylinder index resets by whole chambers (60 degrees) at the end of a reload, onto a cylinder whose
    walls, flutes and chambers are six-fold symmetric, so the jump cannot be seen.
  - The Bucky, Marshal, Outlaw and Sheriff have no magazine part; during a reload their support hand opens under the
    gun with nothing in it (kept as an open design item below).
  - The probe page drew the draw's start by default (equip 1), which M67 put below the frame, so a plain first-person
    probe render came out as an empty background.
- Fixed: the probe page now defaults to the rest pose (equip 0); the README says so. No model change.
- Test: action-cycle-edges-1306 (strokes end at least 50 ms before the next shot at every rate, only the Bucky and
  Marshal cycle; every Sheriff cylinder vertex has a partner one chamber round; the probe's default pose). The last
  case fails on the old page.

## Open (after M70)
- Two-handed pistols keep the old firing path; re-seating the cupping hand on a flush firing hand would unfold them.
- The palm's flat end stands past the finger bases on the palm side (M61); out of view in play, but a future inspect
  pose or a closer camera would need finger roots that start inside the palm.
- Hidden support contacts under 3.1 mm (M26, M38): finger bases on the vents (the Spectre palm is 2.2 mm after M55).
- Reload: the Stinger and Spectre magazine passes through the support wrist below the frame (M38).
- Knife: the draw-spin blade still passes through the sleeve below the screen edge (M11).
- Third person: the fists are solid, so a close look shows no fingers round the grip or the magazine well. Hit
  queries cast against the same triangles, so fingers there need a new body version (M49 note).
- Coplanar end caps on muzzle-facing faces (Odin 2,781 mm2, Judge, Spectre, Ares, Ghost) only show from the front,
  for example in a future inspect pose (M50).
- Third person: defender guns are lower than first person (rifle 243 vs 397 mm, Sheriff 170 vs 260 mm); the
  first-person sight towers and long magazines are not carried over (M62).
- Reload: the Bucky, Marshal, Outlaw and Sheriff load nothing that shows; the support hand opens under the gun with
  no round in it (M70). A round in the hand would need its own reach and clearance checks.

## M71 — The viewmodel in windows narrower than 4:3
- Checked: the viewmodel camera's vertical view below 4:3 (the default "native" aspect follows the window, so a square
  window beside another one or a 5:4 monitor is narrower than 4:3); the first draw frame of all 20 guns at aspects
  0.75 to 16:9; both hands at the hip at 1:1, 5:4 and 4:3 with a 4:3 floor; live play (Xvfb, headed Chromium, a
  900 x 900 window) with the Spectre and Stinger at rest, mid-draw and through the reload, before and after.
- Found: below 4:3 the camera kept its 72-degree horizontal view, so the view grew downward (72 degrees tall at 1:1
  against 53 at 4:3). The first draw frame's top stood at NDC -0.78 at 1:1 and -0.93 at 1.2 on every gun (below -1
  only from about 1.27 up), so the gun began on screen; live at 1:1 the viewmodel filled the lower right half and the
  reload showed the magazine and support wrist that 4:3 keeps below the frame (M38).
- Fixed: windows narrower than 4:3 keep the 4:3 vertical view and trim the sides, as the fixed 4:3 setting does for
  the world. 4:3 to 16:9 and wider are unchanged.
- Result: at 1:1 and 5:4 every gun and knife draw starts below the frame; both hands stay on screen at the hip on all
  20 guns (firing index at x 0.32-0.71, firing palm at most 0.99 at 1:1). Live at 1:1 the gun keeps its 4:3 size with
  the right edge trimmed, and the reload stays low.
- Test: narrow-window-viewmodel-1306 (the 4:3 floor and unchanged views from 4:3 up; first draw frames of every gun
  and knife below the frame at 1:1 and 5:4; both hands on screen); all 22 cases fail on the old code.

## Open (after M71)
- Two-handed pistols keep the old firing path; re-seating the cupping hand on a flush firing hand would unfold them.
- The palm's flat end stands past the finger bases on the palm side (M61); out of view in play, but a future inspect
  pose or a closer camera would need finger roots that start inside the palm.
- Hidden support contacts under 3.1 mm (M26, M38): finger bases on the vents (the Spectre palm is 2.2 mm after M55).
- Reload: the Stinger and Spectre magazine passes through the support wrist below the frame (M38).
- Knife: the draw-spin blade still passes through the sleeve below the screen edge (M11).
- Third person: the fists are solid, so a close look shows no fingers round the grip or the magazine well. Hit
  queries cast against the same triangles, so fingers there need a new body version (M49 note).
- Coplanar end caps on muzzle-facing faces (Odin 2,781 mm2, Judge, Spectre, Ares, Ghost) only show from the front,
  for example in a future inspect pose (M50).
- Third person: defender guns are lower than first person (rifle 243 vs 397 mm, Sheriff 170 vs 260 mm); the
  first-person sight towers and long magazines are not carried over (M62).
- Reload: the Bucky, Marshal, Outlaw and Sheriff load nothing that shows; the support hand opens under the gun with
  no round in it (M70). A round in the hand would need its own reach and clearance checks.

## M72 — The defender hold at steep aim pitch (guard, no defect within reach)
- Checked:
  - the aim pitch defenders reach on all 13 tactical routes, walked in learning mode (-0.38 on the stairs route to
    0.17 on the split-level route; the hold tests pinned -0.3 to 0.3);
  - both gloves against the grip and fore-end for the four defender guns at pose 0.6 and 1, pitch -1.0 to 0.8;
  - the held gun against every body part at pitch -0.9 to 0.6;
  - the forearm-to-barrel angle and the elbow height for the rifle and the Sheriff;
  - side, front-below and three-quarter renders of the rifle, operator and Sheriff holds at pitch -0.8 to 0.5.
    Live play from below a raised defender was tried on the crossfire route, but the run ended on the exposure rule
    before the defender aimed.
- Found:
  - within +/-0.8 rad the firing glove stays 0.9-1.8 mm from the grip and the support glove 0.4-5.4 mm from the
    fore-end on every gun; only at -1.0 (57 degrees down) does the support glove fall 9-13 mm short;
  - the butt stays 10-13 mm into the chest (the shoulder pocket) at every pitch; nothing reaches the head;
  - not fixed, because the arms are hit boxes:
    - the Sheriff turns about its grip, so the elbows stay put and the wrist takes the whole pitch (the barrel is
      42 degrees off the forearm at 0 and 75 degrees at -0.8; the rifle's 25 to 42);
    - aimed guns sit 31-38 cm under the eye.
    Raising the arms or swinging the pistol arms with the aim moves the arm hit boxes, so either needs a new body
    version (see Open).
- Fixed: nothing.
- Result: a guard test pins the hold to +/-0.8 rad. With one grasp pass instead of three, 4 of its 5 cases fail.
- Test: defender-steep-aim-1306.

## Open (after M72)
- Two-handed pistols keep the old firing path; re-seating the cupping hand on a flush firing hand would unfold them.
- The palm's flat end stands past the finger bases on the palm side (M61); out of view in play, but a future inspect
  pose or a closer camera would need finger roots that start inside the palm.
- Hidden support contacts under 3.1 mm (M26, M38): finger bases on the vents (the Spectre palm is 2.2 mm after M55).
- Reload: the Stinger and Spectre magazine passes through the support wrist below the frame (M38).
- Knife: the draw-spin blade still passes through the sleeve below the screen edge (M11).
- Third person: the fists are solid, so a close look shows no fingers round the grip or the magazine well. Hit
  queries cast against the same triangles, so fingers there need a new body version (M49 note).
- Coplanar end caps on muzzle-facing faces (Odin 2,781 mm2, Judge, Spectre, Ares, Ghost) only show from the front,
  for example in a future inspect pose (M50).
- Third person: defender guns are lower than first person (rifle 243 vs 397 mm, Sheriff 170 vs 260 mm); the
  first-person sight towers and long magazines are not carried over (M62).
- Reload: the Bucky, Marshal, Outlaw and Sheriff load nothing that shows; the support hand opens under the gun with
  no round in it (M70). A round in the hand would need its own reach and clearance checks.
- Third person: the Sheriff hold turns about the grip, so the arms do not follow the aim pitch (wrist +33 degrees at
  -0.8); aimed guns sit 31-38 cm under the eye and the head does not follow the pitch (M72). Each moves the arm or
  head hit boxes, so it needs a new body version; best after production is merged so the version names do not clash.

## M73 — Parts that the slide leaves behind when it racks
- Checked:
  - the M39 floating-part test (triangle islands joined within 1 mm) at action travel 0.25, 0.5, 0.75 and 1 on
    all 20 guns; until now it ran only at rest;
  - the firing glove against the slide box through the rack on the Classic, Frenzy, Ghost and Bandit;
  - side close-ups at rest and with the slide back, the first-person camera at the rack of the draw (draw 0.55), and
    a live draw of the Ghost and the Bandit in headed Chromium.
- Found:
  - the slide pistols rack their slide 24 mm back on the draw, but the barrel was only a 4 mm crown fixed to the frame;
  - from half travel the crown (Classic, Frenzy), the whole suppressor (Ghost) and the compensator (Bandit) hung in the
    air ahead of the slide;
  - the sights stayed put: at full travel the front post floated ahead of the slide, and the rear notch sat mid-slide;
  - the long guns' pumps, bolts and charging handles stay joined at every travel;
  - the slide never enters the firing glove (0 vertices at any travel).
  From the first-person camera the rack is seen almost end-on and the hip view hides the sights, so in play the gap
  shows only at the edge of the slide; side views show it plainly.
- Fixed:
  - the slide pistols' barrel runs 3 cm back under the slide: hidden at rest, it shows when the slide is back;
  - the crown, comp and suppressor stay on the barrel;
  - the sights group rides the slide.
- Result: no floating part on any gun at any travel; the rest pose is unchanged.
- Test: slide-rack-parts-1306 (on the old code the four slide pistols fail, and so does the sights check).

## M74 — The muzzle flash's direction and seat
- Checked:
  - the flash at rest on all 20 guns: a ray down the flash axis against the gun, base against the muzzle face;
  - the flash as the renderer poses it for magazine shots 0-30 at aim 0, 0.5 and 1 (tip direction, base position);
  - live play (Xvfb headed Chromium, simulation frozen on the shot frame): Vandal, Bulldog and Classic, shots 1-4;
    top-down close-ups of the Classic and Bulldog flash for shots 1-3 before and after.
- Found:
  - at rest every flash sits on its gun: the 16 arsenal guns on the muzzle face (0.0 mm), rifleA, rifleB, the
    Operator and the Sheriff 8-15 mm inside the barrel (hidden by it);
  - the per-shot turn (magazineShot x 1.7 rad) was written to rotation.z, which three.js applies before the
    rotation.x that lays the cone along the bore, so it swung the cone's axis across the horizontal plane. Only shot
    0 pointed forward, and the first shot of a magazine is shot 1: shot 1 pointed left, shot 2 back at the shooter
    (its base 8 cm ahead of the muzzle), shot 3 forward-right. Live, the flash showed as a pale patch beside the
    Vandal's muzzle and the Classic's slide;
  - the aim shrink scaled the cone about its middle, so at full aim the base stood 20 mm ahead of the muzzle on the
    arsenal guns (8-15 mm on the other four).
- Fixed: `poseMuzzleFlash` (new `muzzleFlash.ts`, used by the renderer and the model probe's `flash=` view) turns
  the cone about its own axis (rotation.y) and shrinks it about its base. Every shot now points down the bore from
  where the model seats the flash; it still turns from shot to shot.
- Result: on all 20 guns, every shot 0-30 at every aim: axis within 1e-9 of the bore, base unmoved. Live, the flash
  no longer shows beside the gun.
- Test: muzzle-flash-pose-1306 (21 of 22 cases fail with the old turn and shrink).

## M75 — Where the spent cases come from
- Checked:
  - the case's start on screen against each gun's port (Xvfb headed Chromium at 1280x720, ten guns, the shot frame);
  - which guns throw a case and when, against their actions;
  - every model's port node against its receiver or slide, its travel with the slide, the launch direction under a
    turned hold, and the stroke timing of the pump and bolt guns; screenshots after the shot on the Bulldog,
    Spectre, Classic, Ghost and Bucky before and after.
- Found:
  - every case started at one point fixed to the world camera (16 cm right, 12 cm down, 20 cm ahead), about (1050,
    670) px on every gun: under the gun, the right arm and the ammo panel, about 180 px from a rifle's port and 370
    px from a pistol's. Drawn in the world scene, the viewmodel covered it, so in play the case rarely showed;
  - every gun but the Sheriff threw a case on each shot: the break-action Shorty and Outlaw too, and the Bucky,
    Marshal and Operator at the shot rather than on their stroke;
  - one 16 x 30 mm case for every gun.
- Fixed:
  - each model carries an `ejection port` node: the right side of the receiver on the long guns, rifleA, rifleB
    and the Operator, and the slide's port on the slide pistols, where it rides the slide;
  - cases are drawn with the viewmodel and leave the port right, up and back in the gun's frame;
  - gas, blowback and slide guns throw on the shot, the Bucky and Marshal when their cycle is fully back, the
    Operator at the middle of its bolt stroke; the Sheriff, Shorty and Outlaw throw none;
  - cases are sized to the round (pistol 9.8 x 19 mm, rifle 12 x 45, full-power 13.6 x 65, shell 21 x 60).
- Result: in play the case starts 5-25 px from the port and is seen leaving it; the Bucky's shell leaves when the
  pump is back; the break actions throw nothing.
- Test: shell-ejection-1306 (25 cases; the module and ports do not exist in the old code, and the renderer check
  fails on the old fixed offset).

## M76 — Spent cases fly in the world
- Checked: the flight of a spent case after M75 (Vandal in play; a unit model of the two cameras at 70-103 degrees
  base field of view, zoom 1 and 1.25, views level, 60 degrees down and 46 degrees up). Measured where the case starts
  on screen, where it goes when the view turns during the flight, and which way gravity pulls it.
- Found: the case was drawn with the viewmodel and moved in the viewmodel's frame, which is the view itself.
  - A turn during the 0.8 s flight carried the case with the view: a case that had left the screen to the right 0.15 s
    after the shot stayed off screen through a 45 degree turn towards it.
  - Gravity pulled towards the bottom of the screen at any pitch: from a view 60 degrees down, 87 % of the pull ran
    along the floor, so the case flew off the right edge instead of falling. Live, it was off screen by the second
    frame after the shot.
- Fixed: the case now leaves the port into the world scene. It starts at the port's place on screen at the port's
  depth (the viewmodel is drawn with a narrower lens, so the start is scaled to the world lens). Its throw turns with
  the view and adds the shooter's velocity, and from then on it falls along the world's down. The viewmodel draws
  over the world, so the gun covers the case until it clears the gun.
- Result: in the unit model the start matches the port's screen point to 1e-9 for every lens and view, and a turn
  towards the case brings it back into view (level and 60 degrees down). Live, from a view 60 degrees down, the case
  stayed on screen for three frames, falling towards the floor in front of the gun; on the old code it was gone
  after one.
- Test: case-flight-1306 (start on screen, the turn, world gravity, the carried velocity, the renderer's world scene).
  It fails on the old code; shell-ejection-1306 now expects the world scene.

## M77 — Where the spent cases land
- Checked: where a spent case goes after M76 (a unit model at eye heights 1.6 and 1.05 m, views level, 34 and
  60 degrees down; crates 0.45, 0.9 and 1.2 m high; a wall 0.6 m to the right; Vandal in play, views 55 degrees down
  and up, then turned 60 degrees right after the burst).
- Found: nothing stopped a falling case.
  - Standing, level: it reached the floor 0.65 s after the shot and spent its last 0.16 s under it, 0.92 m deep at
    most; from a view 60 degrees down, 0.22 s and 1.32 m.
  - Crouched and looking down: 0.35 s under the floor, 1.87 m deep.
  - It flew through walls and crates, and it vanished 0.8 s after the shot, so a landed case never showed.
- Fixed: stepCase moves a case by one frame. It lands on the floor or on the top of a crate, deck or ramp under it,
  bounces at a third of its fall speed with half its slide, and rests on its side once the bounce is under 0.6 m/s.
  A wall or a crate's side throws it back at 35 % of its speed, and a case thrown from inside a wall is let out. A case
  now stays 1.5 s, and the pool holds 32, enough for the Stinger's 16 rounds a second.
- Result: in the unit model no case goes below the floor in any of the six throws; each lands at 0.46-0.65 s and
  rests at 0.68-0.97 s, 1.1-1.4 m to the right. Cases thrown onto the three crates rest on their tops, and a case
  thrown at the wall never passes its face. Live, the lowest case in a four-round burst was 6 mm above the floor (its
  radius) at every frame, three cases lay at rest on the floor 0.9 s after the burst, and turning towards them showed
  them lying beside the shooter.
- Test: case-landing-1306 (the floor at both heights and three pitches, the bounce, crate tops, the wall, a case
  inside a wall, lifetime and pool, the renderer's call). It fails on the old code; case-flight-1306 now expects the
  renderer's stepCase call.

## M78 — The Sheriff's spent cases on reload
- Checked: the Sheriff's reload after three shots (Xvfb headed Chromium at 1280x720, frames every 150 ms through
  the reload and a look at the floor after it); the cylinder's chambers in the model, shut and swung out.
- Found: the cylinder swings 9 cm out of the frame at the middle of the reload, but nothing left it. The six brass
  heads stayed in their chambers and no case fell, so a reload after three shots looked like a reload after none.
- Fixed:
  - the cylinder carries a node at each chamber's mouth on its rear face (radius 27 mm, z 51 mm, where the brass
    heads end);
  - when the reload reaches the point where the cylinder stands fully out (progress 0.5), one case per round fired
    since the last reload slides out of its chamber backwards along the cylinder's axis at 0.5-0.75 m/s;
  - it then falls, bounces and rests in the world like any other case (M76, M77);
  - Sheriff cases are sized to its round (11.6 x 33 mm): longer than a pistol's, shorter than a rifle's.
- Result: live, three cases left at progress 0.55 after three shots. They started at 1.42-1.47 m, about chest
  height, and fell to the floor, where they rested 7-23 cm ahead of the shooter's feet. They pass under the gun
  and the hand, so they show mainly on the floor. In the model, each case starts on its chamber at every cylinder
  pose, and its throw stays within 18 degrees of the cylinder's axis.
- Test: cylinder-cases-1306 (the chamber nodes, the start and throw, the cylinder clear of the frame, one case per
  round fired, at most six, once per reload, the renderer's call). It fails on the old code.

## M79 — Empty Sheriff chambers after the cases fall

- Checked: the Sheriff reload after M78, live (headed Chromium, 3 shots then R, the chambers' visibility read every
  60 ms with screenshots) and on the model.
- Found: the six brass heads on the cylinder's rear face were unnamed, so the build merged them into one static batch.
  When the three spent cases slid out at progress .51, all six chambers still showed brass beside the falling cases.
- Fixed: each brass head is its own mesh, marked with its chamber index (`markChamberBrass`). Each frame the renderer
  shows a spent chamber empty from the case drop (progress .5) until the load at progress .75, while the cylinder is
  still 71% out. With low effects no case falls, so the brass stays.
- Result: live, after 3 shots the chambers read 111111 up to .48, 000111 from .51 to .68, and 111111 from .77. The
  screenshot at .51 shows three dark chamber mouths and the three cases below the cylinder. The other first-person
  guns carry no chamber brass.
- Test: chamber-brass-1306 (one brass mesh per chamber at its mouth and none batched, the empty window, the
  per-frame update and the low-effects case, no brass on other guns; it fails on the old code).

## M80 — Three sidearms on one slide
- Checked: per-weapon detail of the three slide pistols (Classic, Ghost, Bandit) with side-view silhouette overlap
  (4 mm cells) and close-up renders; also turning sway of the viewmodel and the third-person reload.
- Found: the three pistols were built from one identical slide, serrations, frame and accessory rail; only length
  and height differed (side outlines 80-83 % alike, the same as two different rifles at 79 %). Turning sway peaks at
  3 cm, well inside the M42 near-plane and M35 sleeve margins, so no defect there. Third person shows no reload at
  all; adding one moves the hand hit geometry, so it waits for a new body version.
- Fixed: the suppressed pistol has a deep round-over slide, rear serrations only and a bare dust cover with no rail;
  the compensated pistol has a vented top rib and two lightening windows on each side. The Classic is unchanged.
- Result: the renders show three distinct slides; the side-silhouette metric moves little (.812/.796/.790), since the
  change sits on the top and the flanks. Related tests (coplanar, winding, float, near plane, slide travel, grips,
  ejection, muzzle) pass.
- Test: `pistol-slides-1306` measures the front slide face width, the rib height, the flank windows and the rail on
  each pistol; it fails on the old shared slide.

## M81 — One stock on six long guns
- Checked: per-weapon detail of the long guns' stocks, with side renders of all eleven and a side-outline overlap
  (2 mm cells) of every mesh behind the receiver, measured from the receiver's back and top.
- Found: the pump shotgun, the carbine, the battle rifle, the double rifle and both machine guns carried one solid
  stock (outline, dark inlay and pad), only shifted with the receiver; eight pairs of long guns had identical stock
  outlines (IoU 1.000), including three from the skeleton, thumbhole and panelled forms.
- Fixed: the shotgun has a sporting stock (falling comb, no inlay); the double rifle the same with a
  cheek piece and a steel butt plate; the light machine gun a square butt with a spur under the toe and side
  panels; the belt-fed gun a square butt with a recoil buffer and ribs. The wrist where the firing hand's web meets
  the stock is unchanged, and nothing behind the receiver stands above the panelled stock's comb.
- Result: identical pairs went from eight to three (Spectre and Guardian, Judge and Marshal, Bulldog and Warden).
  The loop was stopped at the owner's request after this round, so those three stay open.
- Test: `solid-stocks-1306` lists the long guns whose stock outlines overlap more than 85 % and keeps the new stocks
  under the comb line; it fails on the old shared stock.

## Open (after M81)
- Two-handed pistols keep the old firing path; re-seating the cupping hand on a flush firing hand would unfold them.
- The palm's flat end stands past the finger bases on the palm side (M61); out of view in play, but a future inspect
  pose or a closer camera would need finger roots that start inside the palm.
- Hidden support contacts under 3.1 mm (M26, M38): finger bases on the vents (the Spectre palm is 2.2 mm after M55).
- Reload: the Stinger and Spectre magazine passes through the support wrist below the frame (M38).
- Knife: the draw-spin blade still passes through the sleeve below the screen edge (M11).
- Third person: the fists are solid, so a close look shows no fingers round the grip or the magazine well. Hit
  queries cast against the same triangles, so fingers there need a new body version (M49 note).
- Coplanar end caps on muzzle-facing faces (Odin 2,781 mm2, Judge, Spectre, Ares, Ghost) only show from the front,
  for example in a future inspect pose (M50).
- Third person: defender guns are lower than first person (rifle 243 vs 397 mm, Sheriff 170 vs 260 mm); the
  first-person sight towers and long magazines are not carried over (M62).
- Reload: the Bucky, Marshal, Outlaw and Sheriff load nothing that shows; the support hand opens under the gun with
  no round in it (M70). A round in the hand would need its own reach and clearance checks.
- Third person: the Sheriff hold turns about the grip, so the arms do not follow the aim pitch (wrist +33 degrees at
  -0.8); aimed guns sit 31-38 cm under the eye and the head does not follow the pitch (M72). Each moves the arm or
  head hit boxes, so it needs a new body version; best after production is merged so the version names do not clash.
- Muzzle flash: from behind at the hip the flash now lies along the line of sight, so it reads only as a small
  disc at the muzzle (M74). Making it read more is a look decision, not a geometry defect.
- Cases: the break-action Shorty and Outlaw drop nothing on reload: their barrels do not open in the model (M75,
  M78). A case lands only on boxes
  and ramps: it does not roll, it ignores doors and moving parts, and on a ramp it rests level rather than along the
  slope (M77).
- Reload: the Sheriff's rounds appear in the swung-out cylinder at progress .75 with nothing in the support hand (M79,
  as M70). A reload cut short after the cases fall shows the spent chambers full again.
- Third person: no reload motion shows at all (M80); adding one moves the hand hit geometry (new body version).
- Stocks: the Spectre and Guardian (skeleton), the Judge and Marshal (thumbhole) and the Bulldog and Warden
  (panelled) still share identical stock outlines (M81).
