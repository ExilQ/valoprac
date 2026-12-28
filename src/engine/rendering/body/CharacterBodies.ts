import * as THREE from 'three';
import type {BodyAsset} from './bodyAsset';
import {BODY_BONE_COUNT,poseBodyRig,restBodyRig} from './bodyRig';
import {useDualQuaternionSkinning} from './bodySkinning';
import {bodyMapsMaterial,type BodyLevelMaps} from './bodyMaps';
import {useBotVisor} from './botVisor';
import {useBodyFade,writeBodyFade} from './bodyFade';
import {useEnemyRim,type EnemyRimUniforms} from '../CharacterMaterial';

/**
 * 13.11 sculpted bodies on screen: one skinned mesh per level of detail per target, sharing a skeleton
 * whose bones are written straight from the animated hit parts (bodyRig.ts). Visual only: nothing here
 * is read by hits, replays or the simulation. The part meshes stay the fallback (Minimum preset, before
 * the asset arrives, older character versions).
 */
export interface BodyMaterials {head:THREE.MeshStandardMaterial;outfit:THREE.MeshStandardMaterial;}
export type BodyDetail='minimum'|'low'|'medium'|'high'|'ultra';
/** Distances (m) at which each finer level gives way to the next: close-up, near, mid, far. */
const LOD_RANGES:Record<BodyDetail,readonly number[]>={minimum:[0,0,0],low:[0,0,9],medium:[0,6,18],high:[3,10,26],ultra:[5,14,34]};

/** Levels a preset ever draws (a level whose range is empty is skipped), so only their maps are fetched. */
export function bodyLevelsInUse(detail:BodyDetail,levels:number){
  const ranges=LOD_RANGES[detail],used:number[]=[];
  for(let lod=0;lod<levels;lod++){const from=lod===0?0:ranges[lod-1]??Infinity,to=lod<ranges.length?ranges[lod]:Infinity;if(to>from)used.push(lod);}
  return used;
}

interface Body {skeleton:THREE.Skeleton;meshes:THREE.SkinnedMesh[];bones:THREE.Bone[];sphere:THREE.Sphere;}

export class CharacterBodies {
  readonly group=new THREE.Group();
  private readonly bodies:Body[]=[];
  private readonly rig=Array.from({length:BODY_BONE_COUNT},()=>new THREE.Matrix4());
  private readonly geometries:THREE.BufferGeometry[];
  /** Materials and maps made for the textured levels (owned here). */
  private readonly owned:{materials:THREE.Material[];textures:THREE.Texture[]}={materials:[],textures:[]};
  /**
   * `maps` holds each level's baked maps (bodyMaps.ts) where they loaded; a level without them draws the
   * vertex colours with the shared character materials.
   */
  constructor(asset:BodyAsset,count:number,materials:BodyMaterials,prepare:(geometry:THREE.BufferGeometry)=>THREE.BufferGeometry,restParts:readonly THREE.Matrix4[],
    maps:readonly (BodyLevelMaps|null|undefined)[]=[],visor=false){
    this.group.name='sculpted characters';
    this.geometries=asset.lods.map(lod=>prepare(splitHead(lod)));
    const inverses=restBodyRig(restParts).map(m=>m.clone().invert());
    // Joints keep their volume when they bend (bodySkinning.ts); the part meshes sharing these materials are not skinned.
    for(const material of [materials.head,materials.outfit])useBodyFade(useDualQuaternionSkinning(material) as THREE.MeshStandardMaterial,BODY_BONE_COUNT);
    if(visor)useBotVisor(materials.head);
    const levelMaterials=this.geometries.map((geometry,lod)=>{
      const level=maps[lod];if(!level||!geometry.getAttribute('bodyUv'))return [materials.head,materials.outfit];
      this.owned.textures.push(level.albedo,level.normal,level.orm);
      return [materials.head,materials.outfit].map((source,part)=>{
        const material=bodyMapsMaterial(source,level,lod),rim=source.userData.enemyRim as EnemyRimUniforms|undefined;
        if(rim)useEnemyRim(material,rim);useDualQuaternionSkinning(material);useBodyFade(material,BODY_BONE_COUNT);if(visor&&part===0)useBotVisor(material);
        this.owned.materials.push(material);return material;
      });
    });
    for(let i=0;i<count;i++){
      // One bone more than the rig: it carries how much of the body has faded (bodyFade.ts).
      const bones=Array.from({length:BODY_BONE_COUNT+1},()=>{const b=new THREE.Bone();b.matrixAutoUpdate=false;b.matrixWorldAutoUpdate=false;return b;});
      const skeleton=new THREE.Skeleton(bones,[...inverses.map(m=>m.clone()),new THREE.Matrix4()]);
      const sphere=new THREE.Sphere(new THREE.Vector3(),1.25);
      const meshes=this.geometries.map((geometry,lod)=>{
        const mesh=new THREE.SkinnedMesh(geometry,levelMaterials[lod]);
        mesh.name=`sculpted character ${i} lod ${lod}`;
        mesh.bindMode=THREE.DetachedBindMode;mesh.bind(skeleton,new THREE.Matrix4());
        mesh.matrixAutoUpdate=false;mesh.visible=false;
        // Culling uses this sphere, moved with the target each frame, not the bind-pose bounds.
        mesh.boundingSphere=sphere;
        this.group.add(mesh);return mesh;
      });
      this.bodies.push({skeleton,meshes,bones,sphere});
    }
  }
  /**
   * Poses target `index` from its 11 part matrices (unscaled, death fall applied) and picks a level
   * of detail by camera distance; `visible` false hides it.
   */
  update(index:number,parts:readonly THREE.Matrix4[],state:{ground:number;scale:number;air:number;limp:number;fade?:number},visible:boolean,distance:number,
    detail:BodyDetail,shadows:boolean){
    const body=this.bodies[index];if(!body)return;
    const ranges=LOD_RANGES[detail],last=body.meshes.length-1;let lod=0;while(lod<last&&lod<ranges.length&&distance>=ranges[lod])lod++;
    body.meshes.forEach((mesh,i)=>{mesh.visible=visible&&i===lod;mesh.castShadow=shadows&&(state.fade??0)<.45;mesh.receiveShadow=true;});
    if(!visible)return;
    poseBodyRig({parts,ground:state.ground,scale:state.scale,air:state.air,limp:state.limp},this.rig);
    for(let b=0;b<BODY_BONE_COUNT;b++)body.bones[b].matrixWorld.copy(this.rig[b]);
    writeBodyFade(body.bones[BODY_BONE_COUNT],state.fade??0);
    body.sphere.center.setFromMatrixPosition(this.rig[11]);body.sphere.radius=1.25*state.scale;
  }
  hideAll(){for(const body of this.bodies)for(const mesh of body.meshes)mesh.visible=false;}
  /** Levels drawn with their baked maps (for stats and tests). */
  get textured(){return this.bodies[0]?.meshes.map(m=>Array.isArray(m.material)&&this.owned.materials.includes(m.material[0]))??[];}
  /** Triangles drawn per level (for stats and tests). */
  get triangles(){return this.geometries.map(g=>(g.index?.count??0)/3);}
  dispose(){
    for(const body of this.bodies)body.skeleton.dispose();
    for(const geometry of this.geometries)geometry.dispose();
    for(const material of this.owned.materials)material.dispose();for(const texture of new Set(this.owned.textures))texture.dispose();
    this.group.removeFromParent();this.group.clear();this.bodies.length=0;
  }
}

/** Orders triangles so the head finishes come first (group 0, head material) and the outfit after (group 1). */
export function splitHead(source:THREE.BufferGeometry){
  const geometry=source.clone(),index=geometry.index!,isHead=source.userData.headVertex as Uint8Array,head:number[]=[],outfit:number[]=[];
  for(let t=0;t<index.count;t+=3){
    const a=index.getX(t),b=index.getX(t+1),c=index.getX(t+2);
    (isHead[a]+isHead[b]+isHead[c]>=2?head:outfit).push(a,b,c);
  }
  const merged=head.concat(outfit),small=geometry.getAttribute('position').count<65536;
  geometry.setIndex(small?new THREE.Uint16BufferAttribute(merged,1):new THREE.Uint32BufferAttribute(merged,1));
  geometry.clearGroups();geometry.addGroup(0,head.length,0);geometry.addGroup(head.length,outfit.length,1);
  return geometry;
}

/** The field agent's part matrices in its built pose (before any gait): the body's bind pose. */
export function fieldRestParts(make:()=>{root:THREE.Object3D;parts:readonly {node:THREE.Object3D}[]}){
  const t=make();t.root.position.set(0,0,0);t.root.scale.setScalar(1);t.root.updateMatrixWorld(true);
  return t.parts.map(p=>p.node.matrixWorld.clone());
}
let pending:Promise<BodyAsset|null>|null=null;
/** The asset, fetched once per page. */
export function sculptedBodyAsset(load:()=>Promise<BodyAsset|null>){return pending??=load();}
