# 13.11 Real-firearm models, reload detail, recoil and muzzle effects

The first-person guns are original procedural models. This pass moves them toward real
firearm proportions and part layout and makes the reload, recoil and muzzle effects follow
how real guns behave. No model copies any game's model or skin, and no part carries a
manufacturer's logo or trademark. Each gun is a generic member of a real *type*.

## Reference types

| In-game | Real type it follows | Muzzle device (effect) |
|---|---|---|
| rifleA | AKM-pattern 7.62x39 rifle | slant compensator (`slant`) |
| rifleB | AR-15/M4-pattern carbine, suppressed | suppressor (`suppressor`) |
| sheriff | 6.5" .44 N-frame double-action revolver | crown, cylinder-gap jets (`revolver`) |
| operator | bolt-action magnum precision rifle (AWM class) | brake (`brake`) |
| classic | polymer striker 9 mm pistol (G17 class) | crown |
| shorty | sawn-off side-by-side shotgun | crown |
| frenzy | select-fire 9 mm machine pistol (G18 class) | crown |
| ghost | suppressed .45 pistol (USP class) | suppressor |
| bandit | compensated 1911 | top-ported compensator (`comp`) |
| stinger | compact polymer 9 mm SMG with a folding stock (13.29) | flash hider |
| spectre | integrally suppressed SMG (MP5SD class) | suppressor |
| bucky | pump-action 12 gauge (870 class) | choke |
| judge | drum-fed automatic 12 gauge (Saiga class) | brake |
| bulldog | one-piece-upper 5.56 carbine with a folding stock (SCAR class, 13.29) | flash hider |
| guardian | 7.62 semi-auto DMR (SR-25 class) | brake |
| warden | wood-and-steel 7.62 battle rifle (FAL class, 13.29) | compensator |
| marshal | bolt-action hunting rifle (700 class) | brake |
| outlaw | side-by-side double rifle | crown |
| ares | RPK-class light machine gun | flash hider |
| odin | general-purpose machine gun (M60/PKM class) | brake |

## Model changes

- **rifleA (AKM pattern):** stamped receiver with trunnion rivets and a ribbed dust cover,
  rear sight block with a tangent leaf at the front of the receiver, upper handguard over the
  gas tube, palm-swell lower handguard, angled gas block, front sight tower with protective
  ears, cleaning rod, bayonet lug, slant compensator, fixed stock with drop, and a curved
  30-round magazine. The support hand holds the side of the handguard with the fingertips
  below the gas tube cover, as on the real rifle.
- **rifleB (AR pattern):** flat-top upper with ejection port, dust cover, forward assist and
  charging handle; lower with magazine well, bolt catch and A2 grip; free-float handguard with
  M-LOK slots; buffer tube and castle nut; straight STANAG magazine; flip-up ghost-ring rear
  sight and a winged post front sight; suppressor on a mount.
- **sheriff (N-frame revolver):** the cylinder was about twice its real share of the gun
  (86 mm across); it is now in proportion to the frame and barrel, with flutes between chambers, brass rims and primers, a ratchet, a half-lug
  ejector shroud, a ramp front sight, an adjustable rear sight and a ribbed 6.5" barrel.
- Sights on the two original rifles are real low iron sights, shown at the hip as well as in
  ADS. Their posts sit just under the sight line so nothing covers the centred target.

## Reload detail (`reloadMotion.ts`)

- **AK-pattern magazines rock** (rifleA, warden): the empty one is rocked forward off its rear
  catch about the front lug and tumbles as it falls; the fresh one comes up tilted, hooks the
  front lug, and rocks back until the catch clicks (a smaller push, a little twist).
- **Straight magazines** go in straight, then get a short tug test.
- After seating, a rifle's **bolt slams home** (a sharp forward jolt) and a pistol's **slide
  snaps forward**.
- All of it is still a pure function of time since the reload started.

## Recoil (`ViewmodelRecoil.ts`)

Each class has its own springs. A rifle's stock keeps the bore in line with the shoulder:
fast push, little flip. A handgun's bore sits high over the wrist: the muzzle flips later and
further (a magnum more so). Shotguns and magnum rifles shove the shoulder slowly; belt-fed guns
are held down by their weight. Automatics buzz with each bolt-carrier cycle. Springs run in
fixed substeps, so the motion is the same at 30 and 240 frames per second.

## Muzzle effects (`MuzzleEffects.ts`)

A real muzzle flash has a white primary flash and a reddish intermediate disc at the muzzle,
then a secondary flash (a yellow-orange fireball where propellant gases mix with air) a few
milliseconds later, with some glowing powder sparks. The device shapes it:

- a pronged **flash hider** breaks it into narrow jets and mostly suppresses the secondary flash;
- a **slant compensator** throws it up and to the right; a **brake** throws it sideways; a
  **top-ported compensator** throws it upward;
- a shotgun **choke** gives a wide cone with many sparks;
- a **suppressor** leaves only a faint glow, with a brighter first-round flash when cold;
- a **revolver** also flashes from the cylinder gap.

Sustained fire stores barrel heat (each shot adds heat by cartridge class; it cools
exponentially). After about a magazine of rapid fire smoke wisps rise from the muzzle; after
roughly 150 rounds a bare barrel end glows dull red (a suppressor much sooner). This follows
the rapid-fire overheating limits given for carbine barrels in the operator's manual cited
below. Everything runs on time since the shot, the first frame after a shot always shows the
flash, aiming down sights tones it down, and the "low" effects setting turns it off. It is one
mesh and one draw per gun.

## Sources

- Glock G17 Gen5 specification page (us.glock.com): pistol length, height, barrel length.
- Wikipedia, "AKM": dimensions, slant compensator, stamped receiver, magazine.
- Wikipedia, "M4 carbine": dimensions and AR-pattern layout.
- Wikipedia, "M1911 pistol": dimensions.
- Wikipedia, "Muzzle flash": primary, intermediate and secondary flash; effect of flash hiders
  and suppressors.
- The Firearm Blog, Smith & Wesson Model 29 review (2024-05-10): N-frame proportions.
- weaponsystems.net, MP5 entry: SMG dimensions.
- Remington 870 article (Wikipedia mirror): shotgun dimensions.
- TM 9-1005-319-10, M16/M4 operator's manual: sustained and rapid-fire round limits before
  barrel overheating (140, 150 and 180 rounds).

## FORM STUDY rifles (eXiL's own models)

eXiL modelled two rifles and their motions in FORM STUDY and shared the GLBs (the standard set, 1024 px textures):
**Ash** (AK-pattern, walnut furniture) and **Slate** (M16-pattern, carry handle, birdcage
hider). They ship unmodified in `public/models/form-study/` and replace the procedural
rifleA (Ash) and rifleB (Slate) in their original finish. Skins keep the procedural model.

How they are fitted (`src/engine/rendering/FormStudyModels.ts`):

- **Frame.** The GLBs face +X with the right side on −Z, so the mapping into the game frame
  is a reflection. Winding and tangents are flipped, and the untextured markings
  (Ivory/Amber) are reflected back per side so the text reads correctly. The selector
  (Ash) and forward assist (Slate) end up on the right, as on the real rifles.
- **Magazine.** The pieces under the magazine well are split into the `magazine` group, so
  the existing reload motion pulls and seats eXiL's magazine.
- **Sights.** The rear notch (Ash) or the gap between the rear ears (Slate) and the front
  post tip are levelled to the screen centre at ADS.
- **Hands.** The procedural arms grip the pistol grip and handguard; finger placement
  casts only against the pieces near each hand, which keeps the build under a second.
- **Motion.** The *Equip* clip is the draw, played at the weapon's own equip time. The
  *Inspect* clip plays on the inspect key (F by default, set under the key bindings). The
  key is display only, so it is saved apart from Settings and replays are unchanged; when
  another control takes F it moves to the first free letter. The inspect turns the gun alone: the hands follow it and the forearms
  swing to reach, while the shoulders stay put, so no arm sweeps across the screen. Firing,
  aiming, reloading or switching weapons cuts it short. The other clips (Idle, Walk, Sprint,
  Lean, Jump/Land, Focus, Impulse, Stow) are not wired in: the game already moves the
  viewmodel with its own springs for those, or has no matching action yet.
- **Muzzle.** Ash flashes through a slant compensator, Slate through a birdcage hider.
- **Loading.** The GLBs load in the background; the renderer waits up to 8 s before pointer
  lock and never swaps models mid-play. If loading fails, the procedural rifles stay.

**Hosting.** The two files add 13.3 MB. Cloudflare serves them as static assets (25 MiB per
file, 20,000 files per version on the free plan). The ChatGPT Sites response worker embeds
every file in one script and this repository holds it to a 10 MiB compressed budget, so the
GLBs are left out there (and out of the Unreal source zip) and that build keeps the
procedural rifles. The owner asked for these models on GitHub and Cloudflare only, not
ChatGPT Sites, so quality is not traded down for that budget.

## Real finishes, light and worn edges

Every procedural gun now wears a finish taken from real firearms (`src/config/gunFinishes.ts`):
hot-salt bluing, manganese phosphate (parkerizing), slide nitride, hard-anodized aluminium,
black-oxide small parts, machined bright steel, stainless, colour case hardening, brass,
Cerakote in FDE and olive, glass-filled polymer in black, FDE and olive, oiled walnut and
shellacked birch, and rubber. Each has its own colour, roughness and metalness; wood and the
polished blued steel take a clear coat (`MeshPhysicalMaterial`), so the light shows a soft second
reflection over the grain. Texture grain is scaled for gun-sized parts.

Worn edges (`src/engine/rendering/GunWear.ts`): every part carries its distance to the faces of its
own bounding box per vertex (`wearLo`/`wearHi`), which survives moving and batching. The shader uses
it to find the part's edges and, broken up by noise into chips and rubs, lets the metal or the
lighter wood under the finish show there: bluing to bright steel, anodizing to grey aluminium,
Cerakote to bare metal, polymer to a polished sheen.

Per gun (as the real reference): Classic/Frenzy/Ghost nitrided slide on a black polymer frame;
Shorty blued with walnut; Bandit stainless with walnut grip panels and grip screws; Sheriff blued
with checkered walnut grips (the cylinder's faces now point outward); Stinger/Spectre/Judge/Odin
phosphated with black polymer; Bucky blued with walnut stock and pump; Bulldog FDE; Guardian black
anodized; Warden blued with birch; Marshal phosphated with an olive stock; Outlaw case hardened with
walnut; Ares phosphated with birch; Operator phosphated with an olive painted stock and a black scope.

New small parts: frame and receiver pins, takedown pins, magazine releases, extractors, rear sight
dots, wood grip screws, sling swivels, barrel bands on wood fore-ends, a gas tube, rivets on the
machine guns, coated scope lenses, and darker checkered inlays on wood stocks in place of black plates.

## 13.12 HD models for every other gun

eXiL's FORM STUDY Vandal and Phantom are large model files (Ash.glb is 6.6 MB). The other 18 guns
(16 arsenal guns, Sheriff and Operator) now get large model files too, in `public/models/arsenal-hd`:
about 200 MB of models and 130 MB of finish textures.

- Detail (`GunDetail.ts`): the builders take a second level of detail, used only by the export.
  Boxes get rounded edges, side outlines get filleted corners, extrusions get four-step bevels and
  round parts get 48 or more sides with softened rims. The game level is unchanged.
- Export (`HdGunExport.ts`, `pnpm run models:hd`): each part gets creased normals, every edge is split
  to 3.5 mm or less (thin fan slivers stop at 28 mm), UVs are projected per face with U along the gun
  so brushing and grain follow the barrel, and ambient occlusion from the whole gun at rest is baked
  into each vertex (0.5 mm voxels, 48 rays, 3 cm reach). One GLB per gun, one node per part; a gun over
  22 MiB is split across files because Cloudflare serves files up to 25 MiB.
- Finish textures (`scripts/hd-guns/finish_textures.py`): every finish has tileable 2048 and 1024 px
  colour, normal and roughness maps: mottled, polished bluing; crystalline parkerizing; milling marks
  on nitride; brushed stainless, brass and bright steel; colour-case swirls; Cerakote orange peel;
  polymer stipple; walnut and birch grain with open pores; fine rubber texture.
- In game (`HdGunModels.ts`): the gun is still built procedurally, then each part's geometry and
  material are swapped in place, so groups, reloads, bolt and pump motion, arm grips and muzzle
  effects work as before. The HD material keeps the finish's average colour and roughness, its clear
  coat and its worn edges, and darkens crevices with the baked occlusion. Texture quality picks the
  maps: Low keeps the procedural guns, Medium uses 1024 px maps, High and Ultra 2048 px maps. The
  Sheriff, Operator and an equipped arsenal gun load at start (during shader preparation); other
  arsenal guns load on their first equip and swap in when ready. A model that does not match the
  gun's current build (a stale export) is refused, and the procedural gun stays.
- The models stay out of the response worker and the Unreal package (the whole `models` folder).

## 13.29 Long guns rebuilt

The twelve long guns above were still stacked chamfered blocks with different handguards. `LongGunParts.ts` holds the
shape tools (turned barrels and scopes, shells with windows cut through the skin, carved hulls whose section changes along
the length, curved magazines, drums) and the shared parts; `LongGunView.ts` builds each gun, `OperatorVisual.ts` the Operator
and `RifleFormView.ts` the Vandal and Phantom shown with a skin. Grips, sight lines and muzzles stayed where the hands,
aiming and effects expect them. `userData.trim` marks raised detail that the finger fit skips and the edge wear leaves alone.
