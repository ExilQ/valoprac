import {Box3,DoubleSide,type Material,Matrix3,Mesh,MeshBasicMaterial,Object3D,Raycaster,SkinnedMesh,Vector3} from 'three';

const shown=(o:Object3D)=>{for(let p:Object3D|null=o;p;p=p.parent)if(!p.visible)return false;return true;};
/** Double-sided materials draw both faces, so their winding cannot open a hole. */
const culledNowhere=(o:Mesh)=>([] as Material[]).concat(o.material).every(m=>m.side===DoubleSide);
const AXES=[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]] as const;
/**
 * Audit M52. Area (m2) of each shown mesh whose first surface, seen from outside along the six axes,
 * is a back face (`back`), and the area it shows at all (`seen`): with back-face culling the renderer drops that wall and shows the far one from inside.
 * Each mesh is scanned on its own (a 1/`cells` grid over its bounds), so other parts hide nothing.
 * Skinned gloves are left to their own winding test (M21); double-sided parts are skipped.
 */
export function backFacingArea(root:Object3D,cells=50){
 root.updateMatrixWorld(true);const result=new Map<string,{back:number;seen:number}>(),caster=new Raycaster(),normal=new Vector3(),normals=new Matrix3();
 const meshes:Mesh[]=[];root.traverse(o=>{if(o instanceof Mesh&&!(o instanceof SkinnedMesh)&&shown(o)&&!culledNowhere(o))meshes.push(o);});
 for(const mesh of meshes){
  // A detached copy keeps the world transform as its own matrix (Box3.setFromObject recomputes matrixWorld).
  const solo=new Mesh(mesh.geometry,new MeshBasicMaterial({side:DoubleSide}));solo.matrixAutoUpdate=false;solo.matrix.copy(mesh.matrixWorld);
  solo.updateMatrixWorld(true);normals.getNormalMatrix(mesh.matrixWorld);
  const box=new Box3().setFromObject(solo),size=box.getSize(new Vector3()),step=Math.max(.001,Math.max(size.x,size.y,size.z)/cells);
  const low=box.min.toArray(),high=box.max.toArray();let back=0,seen=0;
  for(const axis of AXES){const direction=new Vector3(...axis),depth=axis.findIndex(v=>v!==0),[u,v]=[0,1,2].filter(i=>i!==depth);
   for(let a=low[u]+step/2;a<=high[u];a+=step)for(let b=low[v]+step/2;b<=high[v];b+=step){
    const origin=[0,0,0];origin[u]=a;origin[v]=b;origin[depth]=axis[depth]>0?low[depth]-.01:high[depth]+.01;
    caster.set(new Vector3(...origin),direction);const hit=caster.intersectObject(solo,false)[0];if(hit)seen+=step*step;
    if(hit?.face&&normal.copy(hit.face.normal).applyMatrix3(normals).normalize().dot(direction)>.05)back+=step*step;}}
  const name=`${mesh.name||mesh.parent?.name||'mesh'} (${(mesh.geometry.index?.count??mesh.geometry.getAttribute('position').count)/3} triangles)`;
  const old=result.get(name);if(!old||back>old.back)result.set(name,{back,seen});}
 return result;
}
