import { existsSync,mkdirSync,readFileSync,writeFileSync } from 'node:fs';
import { createServer } from 'vite';
import * as THREE from 'three';
// Load the TypeScript sources through Vite, which resolves their whole import graph.
const server=await createServer({logLevel:'error',server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
// --check compares the generated files with the committed ones instead of writing them.
const check=process.argv.includes('--check'),stale=[];
const emit=(path,data)=>{if(!check){writeFileSync(path,data);return;}
 const expected=typeof data==='string'?Buffer.from(data):data;if(!existsSync(path)||!readFileSync(path).equals(expected))stale.push(path);};
const stop=async code=>{await server.close();
 if(check&&!code&&stale.length){console.error(`Out of date; run pnpm export:unreal:\n${stale.join('\n')}`);process.exit(1);}
 process.exit(code);};
process.on('unhandledRejection',async error=>{console.error(error);await stop(1);});
const module=path=>server.ssrLoadModule('/'+path);
const {WEAPONS,WEAPON_ORDER}=await module('src/config/weapons.ts'),{MOVEMENT}=await module('src/config/movement.ts');
// The portable core follows the current ruleset's ground acceleration (acceleration-v10, 12.35).
const {RECOVERY_GROUND_ACCELERATION}=await module('src/engine/simulation/consistencyRules.ts'),PORTABLE_MOVEMENT={...MOVEMENT,groundAcceleration:RECOVERY_GROUND_ACCELERATION};
// Firearm profiles only; the knife's viewmodel mesh is exported below for the desktop client.
const GUNS=Object.keys(WEAPONS).filter(id=>id!=='knife'),FIREARMS=Object.fromEntries(GUNS.map(id=>[id,WEAPONS[id]]));
const dir='unreal/VALOPRAC/Content/Data';if(!check)mkdirSync(dir,{recursive:true});
const data={schema:1,calibration:'2.0.0',units:'meters-degrees-seconds',movement:MOVEMENT,weapons:FIREARMS};
emit(`${dir}/calibration.json`,JSON.stringify(data,null,2)+'\n');
const fields=['fireRate','adsFireRate','adsZoom','equipTime','reserve','magazine','reloadTime','firstSpread','movementSpread','airSpread','bloomPerShot','maxBloom','bloomRecovery','resetTime','recoilRecovery','recoveryDelay','cameraScale','randomness','crouchSpread','crouchRecoil','adsSpread','adsMoveModifier','yawSwitchTime','yawSwitchChance','protectedBullets'];
let header='// Generated from src/config; run npm run export:unreal. Do not edit.\n#pragma once\n#include "SimulationCore.h"\nnamespace valoprac {\ninline Profile profile(int id){Profile p;switch(id){\n';
for(const [i,w] of WEAPON_ORDER.map(id=>WEAPONS[id]).entries()){header+=`case ${i}:\np.semi=${w.fireMode==='semi'};\n`;for(const f of fields)header+=`p.${f}=${w[f]};\n`;header+=`p.damage={${w.damage.map(d=>`{${Number.isFinite(d.maxDistance)?d.maxDistance:-1},${d.head},${d.body},${d.leg}}`).join(',')}};\n`;header+=`p.pattern.clear();\np.pattern.reserve(${w.recoil.length});\n${w.recoil.map(([x,y])=>`p.pattern.push_back({${x},${y}});`).join('\n')}\nbreak;\n`;}
// The disabled portable staging core has a smaller tuning schema. Browser-only
// takeoff budgets and ballistic integration are not a native-engine port.
const portableMovementFields=['maxSpeed','groundAcceleration','groundDeceleration','friction','reverseAcceleration','lateralModifier','backwardModifier','walkModifier','crouchModifier','airAcceleration','airMaxSpeed','jumpImpulse','gravity','accuracyVelocityThreshold','standingEyeHeight','crouchingEyeHeight','radius'];
header+='default:break;}return p;}\n';
// reference-v11 (12.36): official spread tables and movement reference values.
const {VALORANT_REFERENCE:REF}=await module('src/config/valorantReference.ts');
header+='inline ReferenceSpread referenceSpread(int id){ReferenceSpread r;switch(id){\n';for(const [i,id] of WEAPON_ORDER.entries()){const r=REF.spread[id];if(!r)continue;header+=`case ${i}:r.first=${r.first};r.max=${r.max};r.adsFirst=${r.adsFirst??-1};r.adsMax=${r.adsMax??-1};r.crouch=${r.crouch};r.penaltyCrouch=${r.penalties.crouch};r.penaltyWalk=${r.penalties.walk};r.penaltyRun=${r.penalties.run};r.penaltyAir=${r.penalties.air};break;\n`;}header+='default:break;}return r;}\n';
header+=`inline ReferenceRules referenceRules(){ReferenceRules r;r.deadzone=${REF.deadzone};r.walkAccuracy=${REF.walkAccuracy};r.landingSpread=${REF.landing.spread};r.landingSeconds=${REF.landing.seconds};r.brakeFriction=${REF.braking.friction};r.brakeDeceleration=${REF.braking.deceleration};r.counterFriction=${REF.counterStrafe.friction};r.counterDeceleration=${REF.counterStrafe.deceleration};return r;}\n`;
header+='inline MovementTuning movementProfile(){MovementTuning p;\n';for(const key of portableMovementFields)header+=`p.${key}=${PORTABLE_MOVEMENT[key]};\n`;header+='return p;}\n}\n';emit('unreal/VALOPRAC/Source/VALOPRAC/Core/GeneratedProfiles.h',header);
if(process.argv.includes('--profiles-only')){console.log('Exported portable calibration profiles; Unreal runtime remains disabled');await stop(0);}
const {createWeaponView}=await module('src/engine/rendering/WeaponView.ts');
const models={schema:1,license:'Original VALOPRAC geometry; no Riot assets',weapons:{}};
for(const id of GUNS){
 const geometries=[],materials=[];const view=createWeaponView(id,g=>(geometries.push(g),g),m=>(materials.push(m),m));view.root.updateMatrixWorld(true);
 const meshes=[];// The first-person arms (skinned) are not weapon geometry.
 view.root.traverse(obj=>{if(!obj.isMesh||obj.isSkinnedMesh||obj===view.muzzle)return;
  let part='body';for(let p=obj.parent;p&&p!==view.root;p=p.parent){if(p===view.magazine)part='magazine';if(p===view.cylinder)part='cylinder';if(p===view.hammer)part='hammer';}
  const g=obj.geometry,positions=[],normals=[],uvs=[],position=g.getAttribute('position'),normal=g.getAttribute('normal'),uv=g.getAttribute('uv');const v=new THREE.Vector3(),nm=new THREE.Matrix3().getNormalMatrix(obj.matrixWorld);
  for(let i=0;i<position.count;i++){v.fromBufferAttribute(position,i).applyMatrix4(obj.matrixWorld);positions.push(...v.toArray().map(x=>+x.toFixed(6)));v.fromBufferAttribute(normal,i).applyMatrix3(nm).normalize();normals.push(...v.toArray().map(x=>+x.toFixed(5)));uvs.push(uv?.getX(i)??0,uv?.getY(i)??0);}
  // Colours pass through Math.pow (sRGB to linear), whose last bit can differ between Node
  // versions, so they are rounded like the positions to keep the export identical everywhere.
  const fixed=c=>c.map(x=>+x.toFixed(6));
  // Unlit parts (sight glass, reticle) have no PBR terms: export them as self-lit.
  const m=obj.material,lit=!!m.emissive;meshes.push({part,positions,normals,uvs,indices:g.index?Array.from(g.index.array):Array.from({length:position.count},(_,i)=>i),color:fixed(m.color.toArray()),roughness:lit?m.roughness:1,metallic:lit?m.metalness:0,
   emissive:fixed(lit?m.emissive.toArray():m.color.toArray())});
 });models.weapons[id]=meshes;geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());
}
// Desktop client: the browser knife (field skin) and the hands that hold it, in the knife viewmodel's rest pose.
{const {createKnifeView}=await module('src/engine/rendering/KnifeView.ts');
 const geometries=[],materials=[],view=createKnifeView(g=>(geometries.push(g),g),m=>(materials.push(m),m),undefined,'field');
 view.animate(0,0,null,0);view.root.updateMatrixWorld(true);const meshes=[];
 const shown=obj=>{for(let p=obj;p;p=p.parent)if(!p.visible)return false;return true;};
 view.root.traverse(obj=>{if(!obj.isMesh||obj.isSkinnedMesh||!shown(obj))return;
  let part='hand';for(let p=obj.parent;p&&p!==view.root;p=p.parent)if(/^knife skin /.test(p.name))part='blade';
  const g=obj.geometry,positions=[],normals=[],uvs=[],position=g.getAttribute('position'),normal=g.getAttribute('normal'),uv=g.getAttribute('uv');const v=new THREE.Vector3(),nm=new THREE.Matrix3().getNormalMatrix(obj.matrixWorld);
  for(let i=0;i<position.count;i++){v.fromBufferAttribute(position,i).applyMatrix4(obj.matrixWorld);positions.push(...v.toArray().map(x=>+x.toFixed(6)));v.fromBufferAttribute(normal,i).applyMatrix3(nm).normalize();normals.push(...v.toArray().map(x=>+x.toFixed(5)));uvs.push(uv?.getX(i)??0,uv?.getY(i)??0);}
  const m=Array.isArray(obj.material)?obj.material[0]:obj.material,lit=!!m.emissive,glow=lit&&m.emissiveIntensity>0&&m.emissive.getHex()!==0;
  meshes.push({part,positions,normals,uvs,indices:g.index?Array.from(g.index.array):Array.from({length:position.count},(_,i)=>i),color:m.color.toArray(),roughness:lit?m.roughness:1,metallic:lit?m.metalness:0,emissive:glow?m.emissive.clone().multiplyScalar(m.emissiveIntensity).toArray():[0,0,0]});
 });models.knife=meshes;view.dispose?.();geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());}
emit(`${dir}/weapon-meshes.json`,JSON.stringify(models)+'\n');
const {synthesize}=await module('src/engine/audio/synthesis.ts');
const audioDir='unreal/VALOPRAC/SourceAssets/Audio';if(!check)mkdirSync(audioDir,{recursive:true});
for(const id of GUNS)for(const action of ['fire','reload','equip','elimination']){const samples=synthesize(id,action,48000),b=Buffer.alloc(44+samples.length*2);b.write('RIFF',0);b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(48000,24);b.writeUInt32LE(96000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(samples.length*2,40);for(let i=0;i<samples.length;i++)b.writeInt16LE(Math.round(Math.max(-1,Math.min(1,samples[i]))*32767),44+i*2);emit(`${audioDir}/${id}_${action}.wav`,b);}
emit(`${dir}/audio-profiles.json`,JSON.stringify({schema:1,status:'original-substitutes',riotRecordingsIncluded:false,profiles:{rifleA:{reference:'Champions 2023 Vandal',path:'/Game/Audio/rifleA_'},rifleB:{reference:'Champions 2026 Phantom',path:'/Game/Audio/rifleB_'},sheriff:{reference:'Ion Sheriff',path:'/Game/Audio/sheriff_'}}},null,2)+'\n');
console.log(`Exported ${GUNS.length} weapon profiles and original indexed meshes`);await stop(0);
