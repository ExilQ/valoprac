import {execFileSync} from 'node:child_process';
import {mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {resolve} from 'node:path';
const path=resolve('public/downloads/valoprac-unreal-source.zip');mkdirSync('public/downloads',{recursive:true});rmSync(path,{force:true});
// Python stdlib produces a portable archive without Unreal's transient build products.
const python=['python3','python'].find(name=>{try{execFileSync(name,['--version'],{stdio:'ignore'});return true;}catch{return false;}});
if(!python)throw new Error('package-unreal needs Python 3 (python3 or python) on PATH');
execFileSync(python,['-c',`
import os,zipfile,sys
roots=['security','drizzle','unreal','infrastructure/pixel-streaming','docs','src','scripts','patches','public','worker','dev']
extra=['docs/TACTICAL_OVERHAUL.md','public/tactical-guide.html','public/tactical-validation.json','docs/WEAPON_CALIBRATION.json','docs/AIM_SCIENCE.md','public/aim-methodology.html','public/aim-validation.json','docs/FOOTSTEP_CALIBRATION.md','public/footsteps.html','public/footstep-calibration.json','scripts/build-unreal.sh','scripts/build-unreal-windows.ps1','scripts/export-unreal-maps.mjs','scripts/export-unreal-data.mjs','scripts/export-unreal-weapons.mjs','scripts/test-unreal-core.mjs','scripts/verify-migration.mjs','scripts/package-unreal.mjs','scripts/compare-latency.mjs','src/config/weapons.ts','src/config/movement.ts','src/engine/rendering/WeaponView.ts','src/engine/audio/synthesis.ts','src/engine/simulation/random.ts','public/streaming-config.json','src/ui/tokens.css','patches/@epicgames-ps__lib-pixelstreamingfrontend-ue5.7@0.3.1.patch','package.json','pnpm-lock.yaml','pnpm-workspace.yaml','THIRD_PARTY_NOTICES.md','README.md','tsconfig.json','vite.config.ts','index.html','public/release.json','public/guide.html','public/migration.html','.openai/hosting.json','.gitignore']
skip={'Binaries','Intermediate','Saved','DerivedDataCache','builds','node_modules','__pycache__'}
with zipfile.ZipFile(sys.argv[1],'w',zipfile.ZIP_DEFLATED) as z:
 # Preserve reports and build inputs. Historical browser screenshots live with
 # the source repository and do not need to be embedded in the runtime Worker.
 capture_dirs={'scenarios','replay','exercises','rendering','localization'}
 for root in roots:
  for current,dirs,files in os.walk(root):
   # Optional QA screenshots are served separately. Avoid embedding
   # those binary copies twice in the self-contained response Worker.
   # public/models holds baked model data (rebuilt from src with BODY_BAKE=1), served by Cloudflare only.
   dirs[:]=[d for d in dirs if d not in skip and not (current=='public' and d in {'downloads','models','interface-comparison','validation','movement-ui','corrections-ui','physics-comparison','modern-web-comparison'}) and not (current in {'unreal/VALOPRAC/Content','unreal/VALOPRAC/SourceAssets'} and d=='Weapons')]
   # Per-release report screenshots (12.33 knife, 12.40 bots) also stay in the repository only.
   if current in {'docs/knife-12.33','docs/bots-12.40','docs/viewmodel-12.46'}:
    files=[f for f in files if os.path.splitext(f)[1].lower() not in {'.png','.webp','.jpg','.jpeg'}]
   # 13.12 baked character models for the Unreal build (unreal/VALOPRAC/SourceAssets/Characters, rebuilt
   # with BODY_BAKE=1) stay in the repository, like public/models: too large for the self-contained Worker.
   if current.startswith('unreal/VALOPRAC/SourceAssets/Characters'):
    files=[f for f in files if os.path.splitext(f)[1].lower()!='.glb']
   if current.startswith('docs/roadmap/') and current.split('/')[2] in capture_dirs:
    files=[f for f in files if os.path.splitext(f)[1].lower() not in {'.png','.webp','.jpg','.jpeg'}]
   for f in sorted(files):z.write(os.path.join(current,f))
 for f in extra:
  if not os.path.isfile(f):raise RuntimeError('Required source file missing: '+f)
  if f not in z.namelist():z.write(f)
`,path],{stdio:'inherit'});
writeFileSync('public/downloads/README.txt','VALOPRAC UE5.7 staging source. Not an Unreal packaged executable. Read docs/migration/README.md and VALIDATION.md. Actual Unreal build, GPU execution and latency validation are blocked. Optional interface comparison screenshots are served separately at https://valoprac.trade/interface-comparison.html; their original and lossless delivery hashes are in docs/interface-11.00/SCREENSHOTS.json. Other optional QA screenshots in public/validation, public/movement-ui, public/corrections-ui and public/physics-comparison are also served separately. Original material comparison hashes are in docs/physics-materials/VISUAL_DELIVERY.json. Historical roadmap capture images remain in the source repository. Gameplay/source assets and validation data remain included.\n');
console.log('Packaged UE staging source and original assets');
