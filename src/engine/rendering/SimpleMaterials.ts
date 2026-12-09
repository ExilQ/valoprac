import * as THREE from 'three';
import {useEnemyRim,type EnemyRimUniforms} from './CharacterMaterial';

/**
 * Minimum preset (12.45): every physically based surface is drawn with a
 * Lambert material of the same colour. Lambert evaluates diffuse light only —
 * no specular lobe, no roughness/metalness/normal/environment maps — which is
 * the largest per-pixel saving available on older integrated GPUs and on
 * software rendering. Procedural surface maps are greyscale detail under a
 * colour tint, so the tint alone keeps each surface recognisable.
 *
 * Originals stay attached in userData and are restored when the preset
 * changes, so switching back needs no scene rebuild.
 */
const ORIGINAL='fullMaterial';
type Physical=THREE.MeshStandardMaterial;

export interface SimpleMaterialOptions {
  /** Colour scale for metal: a surface draws at colour x max(0, 1 + metalLift
   * x metalness). Lambert gives every surface its full colour as diffuse;
   * physically based metal has little diffuse and reads by what it reflects. */
  metalLift?:number;
}

export class SimpleMaterialSwap {
  private readonly simple=new Map<THREE.Material,THREE.MeshLambertMaterial>();
  constructor(private readonly options:SimpleMaterialOptions={}){}
  private enabled=false;
  get active(){return this.enabled;}

  /** Swap (enabled) or restore (disabled) every mesh under the given roots. */
  apply(roots:readonly THREE.Object3D[],enabled:boolean){
    this.enabled=enabled;
    for(const root of roots)root.traverse(object=>{
      const mesh=object as THREE.Mesh;
      if(!(mesh as {isMesh?:boolean}).isMesh&&!(mesh as {isBatchedMesh?:boolean}).isBatchedMesh&&!(mesh as {isInstancedMesh?:boolean}).isInstancedMesh)return;
      const original=mesh.userData[ORIGINAL] as THREE.Material|THREE.Material[]|undefined;
      if(!enabled){if(original){mesh.material=original;delete mesh.userData[ORIGINAL];}return;}
      const current=original??mesh.material;
      const next=Array.isArray(current)?current.map(m=>this.simplify(m)):this.simplify(current);
      if(next===current)return;
      if(!original)mesh.userData[ORIGINAL]=current;
      mesh.material=next;
    });
  }

  private simplify(material:THREE.Material):THREE.Material {
    const source=material as Physical;
    if(!(source as {isMeshStandardMaterial?:boolean}).isMeshStandardMaterial)return material;
    let lambert=this.simple.get(material);
    if(!lambert){
      // Managed procedural surfaces drop their maps; any other texture (signs,
      // decals, text) carries real content or alpha and is kept.
      const managed=!!source.userData.surfaceMaterialManaged;
      lambert=new THREE.MeshLambertMaterial({
        name:`${source.name||'surface'} (minimum)`,
        map:managed?null:source.map,alphaMap:managed?null:source.alphaMap,
        vertexColors:source.vertexColors,transparent:source.transparent,opacity:source.opacity,
        side:source.side,depthWrite:source.depthWrite,depthTest:source.depthTest,alphaTest:source.alphaTest,
        polygonOffset:source.polygonOffset,polygonOffsetFactor:source.polygonOffsetFactor,polygonOffsetUnits:source.polygonOffsetUnits,
        fog:source.fog,toneMapped:source.toneMapped,visible:source.visible,
      });
      lambert.userData.minimumOf=source.uuid;
      const rim=source.userData.enemyRim as EnemyRimUniforms|undefined;
      if(rim)useEnemyRim(lambert as unknown as THREE.MeshStandardMaterial,rim);
      this.simple.set(material,lambert);
    }
    // Colour and emissive can change at runtime (weapon accent, hit flashes).
    this.tint(lambert,source);lambert.emissive.copy(source.emissive);lambert.emissiveIntensity=source.emissiveIntensity;
    lambert.opacity=source.opacity;lambert.visible=source.visible;
    return lambert;
  }

  /** Copy per-frame changes (hit flashes, accents, fades) from the originals. */
  sync(){
    if(!this.enabled)return;
    for(const [source,lambert] of this.simple){const m=source as Physical;
      this.tint(lambert,m);
      if(!lambert.emissive.equals(m.emissive))lambert.emissive.copy(m.emissive);
      lambert.emissiveIntensity=m.emissiveIntensity;lambert.opacity=m.opacity;lambert.visible=m.visible;}
  }
  private tint(lambert:THREE.MeshLambertMaterial,source:Physical){
    lambert.color.copy(source.color);
    const lift=(this.options.metalLift??0)*(source.metalness??0);
    if(lift!==0)lambert.color.multiplyScalar(Math.max(0,1+lift));
  }
  /** Materials created by the swap (originals are owned elsewhere). */
  dispose(){for(const material of this.simple.values())material.dispose();this.simple.clear();}
}
