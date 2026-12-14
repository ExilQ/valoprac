# Unreal guns (13.14)

The installable Unreal client builds its guns from the same HD models as the website (public/models/arsenal-hd and the two form-study rifles), but runs them natively in UE 5.7. The website is unchanged.

## Pipeline

1. `node scripts/export-unreal-weapons.mjs` (also `pnpm export:unreal:weapons`, and the first step of both build scripts) writes:
   - `unreal/VALOPRAC/Content/Weapons/<id>.vgun`: one file per gun in Unreal centimetres, split into moving groups (body, magazine, action, hammer, cylinder) with their pivots, per-vertex normals and tangents, UVs, and baked wear (vertex colour R) and ambient occlusion (G). About 190 MB for 20 guns.
   - `unreal/VALOPRAC/SourceAssets/Weapons/*.jpg`: the 2048 finish textures and the textures embedded in the form-study rifles. About 108 MB.
   Both folders are generated, so they are in .gitignore and out of the source zip.
2. `Scripts/prepare_weapons.py` (run by both build scripts through UnrealEditor-Cmd) imports the textures into `/Game/Weapons/Textures` (normal maps with the green channel flipped) and creates `M_Gun`, `M_GunGlass` and `M_GunFlash`.
3. `UValopracGun` (Public/ValopracGun.h) loads a .vgun at runtime into procedural mesh sections, one material instance per finish, and animates:
   - reload: magazine drops and tilts out, a new one rises and seats; revolver cylinder swings out; slide, charging handle, pump or bolt cycles at the end;
   - recoil: spring-driven kick back, rise, yaw and roll with per-shot variation (GunMotion.h);
   - each shot: slide or charging handle cycles, hammer falls and recocks, revolver cylinder turns 60 degrees;
   - muzzle flash: a short star and blade flash with a point light;
   - heat: barrel parts glow after sustained fire and cool over about 7 seconds.
4. `AValopracPawn` loads the gun for the selected weapon. If a .vgun is missing, it falls back to the old flat-colour meshes from weapon-meshes.json.

## Checks

`pnpm test:core` compiles unreal/tests/gun_probe.cpp, checks the file format and the motion curves, and validates every exported .vgun that is present.

Not checked here: Unreal itself was not available, so the C++ module, the Python script, cooking and the in-game look are not yet compiled or run. Only the Core headers are compiled with g++ and clang++.

## Weapons in play

Only rifleA, rifleB and sheriff are playable in the Unreal client today, and they use the new models. The other 17 guns are exported and load the same way once they are added to the pawn's weapon list.
