import {describe,expect,it} from 'vitest';
import {existsSync,readFileSync} from 'node:fs';
import {resolve} from 'node:path';

const read=(p:string)=>readFileSync(resolve(p),'utf8');
const UE='unreal/VALOPRAC';
const rig=JSON.parse(read(`${UE}/Content/Data/character-rig.json`));

function glb(path:string){
 const b=readFileSync(resolve(path));
 expect(b.readUInt32LE(0)).toBe(0x46546c67);// 'glTF'
 expect(b.readUInt32LE(4)).toBe(2);
 const jsonLength=b.readUInt32LE(12);
 const json=JSON.parse(b.subarray(20,20+jsonLength).toString('utf8'));
 const binStart=20+jsonLength+8;
 return {json,bin:b.subarray(binStart)};
}

describe('Unreal desktop build',()=>{
 it('exports a skinned character whose joints are the hit-part rig bones',()=>{
  const {json,bin}=glb(`${UE}/SourceAssets/Characters/field-agent_lod0.glb`);
  expect(json.skins).toHaveLength(1);
  const joints=json.skins[0].joints.map((i:number)=>json.nodes[i].name);
  expect(joints).toEqual(rig.bones);
  expect(rig.restBones).toHaveLength(rig.bones.length-1);
  for(const bone of ['head','chest','abdomen','pelvis','thighLeft','shinRight','forearmLeft','footRight'])expect(rig.bones).toContain(bone);
  const prim=json.meshes[0].primitives[0];
  for(const a of ['POSITION','NORMAL','COLOR_0','JOINTS_0','WEIGHTS_0'])expect(prim.attributes[a],a).toBeTypeOf('number');
  const triangles=json.accessors[prim.indices].count/3;
  expect(triangles).toBeGreaterThanOrEqual(250000);
  // Every vertex's four normalised byte weights sum to exactly 255 and index real joints.
  const w=json.accessors[prim.attributes.WEIGHTS_0],j=json.accessors[prim.attributes.JOINTS_0];
  expect(w.componentType).toBe(5121);expect(j.componentType).toBe(5121);
  const wv=json.bufferViews[w.bufferView],jv=json.bufferViews[j.bufferView];
  const wo=(wv.byteOffset??0)+(w.byteOffset??0),jo=(jv.byteOffset??0)+(j.byteOffset??0);
  for(let i=0;i<w.count;i++){
   let sum=0;
   for(let k=0;k<4;k++){sum+=bin[wo+i*4+k];if(bin[jo+i*4+k]>=joints.length)throw new Error(`vertex ${i} uses joint ${bin[jo+i*4+k]}`);}
   if(sum!==255)throw new Error(`vertex ${i} weights sum to ${sum}`);
  }
 });
 it('ships lighter levels of detail for the same rig',()=>{
  let last=Infinity;
  for(const lod of [0,1,2,3]){
   const {json}=glb(`${UE}/SourceAssets/Characters/field-agent_lod${lod}.glb`);
   const prim=json.meshes[0].primitives[0];
   const triangles=json.accessors[prim.indices].count/3;
   expect(triangles).toBeLessThan(last);last=triangles;
   expect(json.skins[0].joints.length).toBe(rig.bones.length);
  }
 });
 it('exports the knife viewmodel with the weapon meshes',()=>{
  const meshes=JSON.parse(read(`${UE}/Content/Data/weapon-meshes.json`));
  expect(meshes.knife.length).toBeGreaterThanOrEqual(12);
 });
 it('splits the desktop target from the Pixel Streaming target',()=>{
  const desktop=read(`${UE}/Source/VALOPRAC.Target.cs`),streaming=read(`${UE}/Source/VALOPRACStreaming.Target.cs`);
  expect(desktop).not.toContain('PixelStreaming2');
  expect(streaming).toContain('EnablePlugins.Add("PixelStreaming2")');
  const build=read(`${UE}/Source/VALOPRAC/VALOPRAC.Build.cs`);
  expect(build).toContain('VALOPRAC_WITH_STREAMING=');
  const project=JSON.parse(read(`${UE}/VALOPRAC.uproject`));
  expect(project.Plugins.find((p:any)=>p.Name==='PixelStreaming2')?.Enabled).toBe(false);
  const pawn=read(`${UE}/Source/VALOPRAC/Private/ValopracPawn.cpp`);
  expect(pawn).toMatch(/#if VALOPRAC_WITH_STREAMING/);
 });
 it('cooks the character and packages the desktop target into an installer',()=>{
  expect(read(`${UE}/Config/DefaultGame.ini`)).toContain('+DirectoriesToAlwaysCook=(Path="/Game/Characters")');
  expect(read(`${UE}/Scripts/prepare_assets.py`)).toContain("'/Game/Characters/SK_FieldAgent'");
  expect(read(`${UE}/Source/VALOPRAC/Private/TrainingTarget.cpp`)).toContain('/Game/Characters/SK_FieldAgent.SK_FieldAgent');
  const ps=read('scripts/build-unreal-windows.ps1');
  expect(ps).toContain('-target=VALOPRAC ');
  expect(ps).toContain('valoprac.iss');
  expect(existsSync(resolve('unreal/installer/valoprac.iss'))).toBe(true);
  expect(read('unreal/installer/valoprac.iss')).toContain('PrivilegesRequired=lowest');
 });
});
