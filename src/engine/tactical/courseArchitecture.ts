import {Box3,Vector3} from 'three';
import type {CourseTheme} from '../../config/mapCourses';
import type {SurfaceId} from '../../config/surfaces';
import type {Obstacle} from '../collision/environment';

/** 13.12 map architecture. Map geometry is versioned apart from the simulation
 * rules: replays keep the geometry they were recorded on. grid-1 is the plan's
 * plain cell grid (one box per wall run, one box per cover); architecture-2
 * builds buildings, piers, cornices, doorway alcoves, composite cover and
 * wall-side props from the same plan, so routes, sectors and spawn stay put. */
export type MapGeometryVersion='grid-1'|'architecture-2';
export const LEGACY_MAP_GEOMETRY:MapGeometryVersion='grid-1';
export const CURRENT_MAP_GEOMETRY:MapGeometryVersion='architecture-2';
export const MAP_GEOMETRY_VERSIONS:readonly MapGeometryVersion[]=Object.freeze(['grid-1','architecture-2']);

export type Side='xn'|'xp'|'zn'|'zp';
/** What the renderer kit draws for an obstacle. Never read by the simulation. */
export interface ArtPiece {
 type:'mass'|'pier'|'corner'|'cornice'|'lintel'|'bridge'|'cover'|'prop';
 /** Cover and prop design, e.g. crate, barrier, sandbags. */
 design?:string;
 /** Faces of a mass that face open floor, or the face a piece belongs to. */
 faces?:readonly Side[];
 side?:Side;
 seed:number;
 /** Pieces of one composite cover or prop share a group. */
 group?:number;
}
export interface Alcove {x:number;z:number;side:Side;width:number;depth:number;height:number;}
export interface CourseArchitecture {
 version:'architecture-2';
 style:CourseTheme;
 cell:number;
 alcoves:Alcove[];
 /** Painted site letters on the floor. */
 sites:{label:string;x:number;y:number;z:number}[];
}

type Grid={rows:readonly string[];width:number;depth:number;cell:number;tiles:string};
const OPEN=(t:string|undefined)=>t!==undefined&&t!=='#'&&t!=='*';
const SECTOR=/^[A-GI-Ra-gi-o]$/;

/** FNV-1a over the course id and a salt; stable across JavaScript engines. */
export function archHash(id:string,salt:number){
 let h=0x811c9dc5;
 for(const c of id+':'+salt){h^=c.charCodeAt(0);h=Math.imul(h,0x01000193)>>>0;}
 h^=h>>>15;h=Math.imul(h,0x2c1b3c6d)>>>0;h^=h>>>12;return h>>>0;
}
const pick=<T,>(list:readonly T[],h:number)=>list[h%list.length];

/** Local cover and prop designs: boxes in metres, x along the long side, z depth,
 * centred on the footprint, y from the floor. Every design keeps one part at the
 * plan's crouch-cover height (1.28 m) and most add a head-high edge to peek from. */
type Part=[x:number,z:number,w:number,d:number,y0:number,h:number,surface:SurfaceId];
const COVERS:Record<CourseTheme,Record<string,Part[]>>={
 facility:{
  'crate-stack':[[-.58,0,1.3,1.3,0,1.28,'thickWood'],[.72,.08,1.04,1.04,0,1.04,'thickWood'],[-.66,-.04,.82,.82,1.28,.74,'thickWood']],
  'cargo-cage':[[0,0,2.3,1.2,0,1.3,'thinMetal'],[.68,0,.9,1.2,1.3,.62,'thickWood']],
  'barrels-pallet':[[-.62,0,1.24,1.24,0,1.28,'thinMetal'],[.66,0,1.2,1.2,0,.98,'thickWood']],
 },
 research:{
  'cabinet-crate':[[-.5,0,1.5,.8,0,1.96,'paintedMetal'],[.78,.12,1.0,1.0,0,1.28,'composite']],
  'cryo-case':[[0,0,2.4,1.1,0,1.28,'composite'],[-.7,0,.9,.9,1.28,.5,'paintedMetal']],
  'server-pair':[[-.48,0,.92,1.0,0,1.9,'paintedMetal'],[.62,0,1.22,1.0,0,1.28,'paintedMetal']],
 },
 urban:{
  'barrier-crate':[[0,-.32,2.5,.62,0,1.02,'concrete'],[.5,.4,1.12,.96,0,1.28,'thickWood']],
  'dumpster':[[0,0,2.2,1.3,0,1.3,'thickMetal'],[-.86,0,.5,1.3,1.3,.38,'thickMetal']],
  'crate-stack':[[-.58,0,1.3,1.3,0,1.28,'thickWood'],[.72,.08,1.04,1.04,0,1.04,'thickWood'],[-.66,-.04,.82,.82,1.28,.74,'thickWood']],
 },
 courtyard:{
  'sandbags':[[0,-.22,2.4,.72,0,1.08,'fabric'],[-.95,.4,.6,.66,0,1.08,'fabric'],[.95,.4,.6,.66,0,1.28,'fabric']],
  'stone-wall':[[.25,0,1.95,.6,0,1.12,'stone'],[-1,0,.66,.66,0,1.96,'stone']],
  'cart-crates':[[0,0,2.2,1.2,0,1.28,'thickWood'],[.55,0,.86,.86,1.28,.62,'thickWood']],
 },
};
/** Wall-side props: they stand against a building face, inside the outer 0.9 m of a cell. */
const PROPS:Record<CourseTheme,Record<string,Part[]>>={
 facility:{
  'crates':[[-.2,0,1.1,.86,0,1.06,'thickWood'],[.12,0,.7,.7,1.06,.6,'thickWood']],
  'drums':[[0,0,1.5,.72,0,.98,'thinMetal']],
  'electrical':[[0,0,.96,.42,0,1.62,'paintedMetal']],
  'pipes':[[0,0,.58,.36,0,4.2,'steel']],
 },
 research:{
  'tank':[[0,0,1.0,.86,0,2.1,'brushedMetal']],
  'rack':[[0,0,.84,.6,0,1.9,'paintedMetal']],
  'drums':[[0,0,1.5,.72,0,.98,'thinMetal']],
  'pipes':[[0,0,.58,.36,0,4.2,'steel']],
 },
 urban:{
  'dumpster':[[0,0,1.8,.88,0,1.24,'thickMetal']],
  'ac-unit':[[0,0,1.04,.62,0,.92,'thinMetal']],
  'pallets':[[0,0,1.22,.9,0,.62,'thinWood']],
  'electrical':[[0,0,.96,.42,0,1.62,'paintedMetal']],
 },
 courtyard:{
  'planter':[[0,0,1.6,.82,0,.72,'stone']],
  'urns':[[0,0,1.3,.7,0,1.1,'stone']],
  'bench':[[0,0,1.7,.5,0,.5,'thickWood']],
  'crates':[[-.2,0,1.1,.86,0,1.06,'thickWood'],[.12,0,.7,.7,1.06,.6,'thickWood']],
 },
};
export const COVER_DESIGNS=COVERS,PROP_DESIGNS=PROPS;

const sideVector:Record<Side,[number,number]>={xn:[-1,0],xp:[1,0],zn:[0,-1],zp:[0,1]};
const SIDES:readonly Side[]=['zn','xp','zp','xn'];

interface ArchSpec {id:string;rows:readonly string[];cell:number;height:number;style:CourseTheme;palette:readonly [number,number,number];
 wall:SurfaceId;floor:SurfaceId;}

/** Adds architecture-2 solids for a tactical course. `routeCells` are the plan cells
 * on the walk to every sector; nothing new is placed in them. Returns the plan the
 * renderer kit needs. The base (perimeter, decks, ramps) is added by the caller. */
export function buildArchitecture(spec:ArchSpec,obstacles:Obstacle[],routeCells:ReadonlySet<number>):CourseArchitecture{
 const {rows,cell}=spec,width=rows[0].length,depth=rows.length,tiles=rows.join('');
 const g:Grid={rows,width,depth,cell,tiles};
 const at=(c:number,r:number)=>c<0||r<0||c>=width||r>=depth?undefined:tiles[r*width+c];
 const cx=(c:number)=>(c-(width-1)/2)*cell,cz=(r:number)=>5+(r-depth+1)*cell;
 const wallColor=spec.palette[0],coverColor=spec.palette[1];
 const add=(x0:number,y0:number,z0:number,x1:number,y1:number,z1:number,kind:Obstacle['kind'],surfaceId:SurfaceId,art:ArtPiece)=>{
  const o:Obstacle={box:new Box3(new Vector3(Math.min(x0,x1),y0,Math.min(z0,z1)),new Vector3(Math.max(x0,x1),y1,Math.max(z0,z1))),kind,surfaceId,
   color:kind==='wall'?wallColor:coverColor,art};
  obstacles.push(o);return o;
 };
 // Buildings: connected wall cells share one height, chosen from the plan.
 const component=new Int32Array(tiles.length).fill(-1),heights:number[]=[];
 for(let i=0;i<tiles.length;i++){
  if(tiles[i]!=='#'||component[i]>=0)continue;
  const id=heights.length,stack=[i];component[i]=id;
  while(stack.length){const k=stack.pop()!,c=k%width,r=Math.floor(k/width);
   for(const [dc,dr] of [[1,0],[-1,0],[0,1],[0,-1]]){const n=(r+dr)*width+c+dc;
    if(at(c+dc,r+dr)==='#'&&component[n]<0){component[n]=id;stack.push(n);}}}
  heights.push(pick([4.8,5.6,6.4,7.6],archHash(spec.id,1000+id)));
 }
 const exposed=(c:number,r:number,s:Side)=>{const [dc,dr]=sideVector[s];return OPEN(at(c+dc,r+dr));};
 const facesOf=(c:number,r:number)=>SIDES.filter(s=>exposed(c,r,s));
 // Doorway alcoves: in the middle of a face run, in front of plain floor off the route.
 const alcoves:Alcove[]=[],carved=new Map<number,Side>();
 const candidates:{i:number;side:Side;h:number}[]=[];
 for(let i=0;i<tiles.length;i++){
  if(tiles[i]!=='#')continue;const c=i%width,r=Math.floor(i/width);
  for(const s of SIDES){
   const [dc,dr]=sideVector[s],front=(r+dr)*width+c+dc;
   if(at(c+dc,r+dr)!=='.'||routeCells.has(front))continue;
   const along:[number,number]=dc===0?[1,0]:[0,1];
   const sideOk=[-1,1].every(k=>at(c+along[0]*k,r+along[1]*k)==='#'&&exposed(c+along[0]*k,r+along[1]*k,s));
   if(sideOk)candidates.push({i,side:s,h:archHash(spec.id,2000+i*4+SIDES.indexOf(s))});
  }
 }
 candidates.sort((a,b)=>a.h-b.h);
 for(const cand of candidates){
  if(alcoves.length>=3)break;
  const c=cand.i%width,r=Math.floor(cand.i/width);
  if([...carved.keys()].some(k=>Math.abs(k%width-c)+Math.abs(Math.floor(k/width)-r)<3))continue;
  carved.set(cand.i,cand.side);
  const [dx,dz]=sideVector[cand.side],w=Math.min(1.7,cell*.36),d=Math.min(.9,cell*.2);
  alcoves.push({x:cx(c)+dx*cell/2,z:cz(r)+dz*cell/2,side:cand.side,width:w,depth:d,height:2.75});
 }
 // Wall masses: horizontal runs of uncarved cells; carved cells split into four solids.
 for(let r=0;r<depth;r++)for(let c=0;c<width;){
  const i=r*width+c;
  if(tiles[i]!=='#'){c++;continue;}
  const h=heights[component[i]];
  if(carved.has(i)){
   const side=carved.get(i)!,x=cx(c),z=cz(r),half=cell/2,a=alcoves.find(q=>Math.abs(q.x-x-sideVector[side][0]*half)<1e-6&&Math.abs(q.z-z-sideVector[side][1]*half)<1e-6)!;
   const faces=facesOf(c,r),art=(type:ArtPiece['type'])=>({type,faces,seed:archHash(spec.id,3000+i),side});
   const ax=side==='xn'||side==='xp',sign=side==='xn'||side==='zn'?-1:1,wd=a.width/2,face=sign*half,back=face-sign*a.depth;
   // Local frame: u along the face, v from the centre towards the face.
   const box=(u0:number,u1:number,v0:number,v1:number,y0:number,y1:number,type:ArtPiece['type'])=>ax
    ?add(x+v0,y0,z+u0,x+v1,y1,z+u1,'wall',spec.wall,art(type)):add(x+u0,y0,z+v0,x+u1,y1,z+v1,'wall',spec.wall,art(type));
   box(-half,-wd,-half,half,0,h,'mass');box(wd,half,-half,half,0,h,'mass');
   box(-wd,wd,sign<0?back:-half,sign<0?half:back,0,h,'mass');
   box(-wd,wd,sign<0?face:back,sign<0?back:face,a.height,h,'lintel');
   c++;continue;
  }
  let count=1;
  while(c+count<width&&tiles[i+count]==='#'&&!carved.has(i+count)&&heights[component[i+count]]===h)count++;
  const faces=new Set<Side>();for(let k=0;k<count;k++)for(const s of facesOf(c+k,r))faces.add(s);
  const x0=cx(c)-cell/2,x1=cx(c+count-1)+cell/2,z0=cz(r)-cell/2,z1=cz(r)+cell/2;
  add(x0,0,z0,x1,h,z1,'wall',spec.wall,{type:'mass',faces:[...faces],seed:archHash(spec.id,3000+i)});
  c+=count;
 }
 // Piers at cell joints along exposed faces, corner piers at outside corners, and a cornice band.
 const pw=Math.min(.56,cell*.12),pp=Math.min(.21,cell*.045),cornice=.3,band=.46,corners=new Set<string>();
 for(let r=0;r<depth;r++)for(let c=0;c<width;c++){
  const i=r*width+c;if(tiles[i]!=='#')continue;const h=heights[component[i]];
  for(const s of SIDES){
   if(!exposed(c,r,s))continue;
   const [dc,dr]=sideVector[s],along:[number,number]=dc===0?[1,0]:[0,1],ax=dc!==0;
   const fx=cx(c)+dc*cell/2,fz=cz(r)+dr*cell/2;
   // Face plane coordinate and the run interval of this cell along the face.
   const u0=(ax?cz(r):cx(c))-cell/2,u1=u0+cell;
   const box=(a0:number,a1:number,out0:number,out1:number,y0:number,y1:number,type:ArtPiece['type'],kind:Obstacle['kind']='wall')=>{
    const plane=ax?fx:fz,o0=plane+(dc+dr)*out0,o1=plane+(dc+dr)*out1;
    return ax?add(o0,y0,a0,o1,y1,a1,kind,spec.wall,{type,side:s,seed:archHash(spec.id,4000+i*4+SIDES.indexOf(s))})
     :add(a0,y0,o0,a1,y1,o1,kind,spec.wall,{type,side:s,seed:archHash(spec.id,4000+i*4+SIDES.indexOf(s))});
   };
   const next=[1,-1].map(k=>at(c+along[0]*k,r+along[1]*k)==='#'&&exposed(c+along[0]*k,r+along[1]*k,s));
   const outside=[1,-1].map((k,j)=>!next[j]&&OPEN(at(c+along[0]*k,r+along[1]*k)));
   const inside=[1,-1].map((k,j)=>!next[j]&&at(c+along[0]*k,r+along[1]*k)==='#');
   // Joint pier to the +along neighbour; one corner pier per outside corner.
   if(next[0])box(u1-pw/2,u1+pw/2,0,pp,0,h,'pier');
   for(const [j,end] of [[0,u1],[1,u0]] as const){
    if(!outside[j])continue;
    const a0=j===0?end-pw:end-pp,a1=j===0?end+pp:end+pw,corner=(ax?[fx,end]:[end,fz]).map(v=>v.toFixed(3)).join();
    if(corners.has(corner))continue;corners.add(corner);box(a0,a1,-pw,pp,0,h,'corner');
   }
   // Cornice: the top band of this cell's face, above every reachable head height. Faces along x
   // carry the corner square at outside corners; faces along z step back at inside corners.
   const grow=(j:number)=>ax?(inside[j]?-cornice:0):(outside[j]?cornice:0);
   if(h>=4.8)box(u0-grow(1),u1+grow(0),0,cornice,h-band,h,'cornice');
  }
 }
 // Bridges join two tall buildings across one plain lane, high above any jump.
 let bridges=0;
 for(let i=0;i<tiles.length&&bridges<2;i++){
  if(tiles[i]!=='#')continue;const c=i%width,r=Math.floor(i/width);
  for(const [dc,dr] of [[2,0],[0,2]] as const){
   const j=(r+dr)*width+c+dc,mid=at(c+dc/2,r+dr/2);
   if(at(c+dc,r+dr)!=='#'||mid!=='.'||heights[component[i]]<6.4||heights[component[j]]<6.4)continue;
   if(archHash(spec.id,5000+i)%3!==0)continue;
   const x=cx(c+dc/2),z=cz(r+dr/2),half=cell/2,wide=Math.min(2.4,cell*.5),y=5.6;
   if(dc)add(x-half,y,z-wide/2,x+half,y+.42,z+wide/2,'wall','steel',{type:'bridge',side:'xp',seed:archHash(spec.id,5100+i)});
   else add(x-wide/2,y,z-half,x+wide/2,y+.42,z+half,'wall','steel',{type:'bridge',side:'zp',seed:archHash(spec.id,5100+i)});
   bridges++;break;
  }
 }
 // Composite cover in every + cell; the footprint stays within the plan's cover cell.
 let group=0;
 const place=(parts:Part[],x:number,z:number,rot:boolean,flip:boolean,kind:Obstacle['kind'],type:ArtPiece['type'],design:string,seed:number,side?:Side)=>{
  const g=group++;
  for(const [px,pz,w,d,y0,h,surface] of parts){
   const lx=(flip?-1:1)*px,lz=pz,ww=rot?d:w,dd=rot?w:d,ox=rot?lz:lx,oz=rot?lx:lz;
   add(x+ox-ww/2,y0,z+oz-dd/2,x+ox+ww/2,y0+h,z+oz+dd/2,kind,surface,{type,design,seed,group:g,...(side?{side}:{})});
  }
 };
 for(let i=0;i<tiles.length;i++){
  if(tiles[i]!=='+')continue;const c=i%width,r=Math.floor(i/width),h=archHash(spec.id,6000+i);
  const designs=COVERS[spec.style],name=pick(Object.keys(designs),h);
  // Turn the long side across the lane the cover faces most.
  const openX=Number(OPEN(at(c-1,r)))+Number(OPEN(at(c+1,r))),openZ=Number(OPEN(at(c,r-1)))+Number(OPEN(at(c,r+1)));
  place(designs[name],cx(c),cz(r),openX>openZ,(h>>>8)%2===1,'cover','cover',name,h);
 }
 // Wall-side props on plain floor off the route, against one building face.
 let props=0;const limit=Math.max(4,Math.round(tiles.length/14));
 const order=[...tiles].map((_,i)=>i).sort((a,b)=>archHash(spec.id,7000+a)-archHash(spec.id,7000+b));
 for(const i of order){
  if(props>=limit)break;
  if(tiles[i]!=='.'||routeCells.has(i))continue;
  const c=i%width,r=Math.floor(i/width);
  if([[1,0],[-1,0],[0,1],[0,-1]].some(([dc,dr])=>{const t=at(c+dc,r+dr);return t==='S'||t==='p'||t==='t'||(t!==undefined&&SECTOR.test(t));}))continue;
  const walls=SIDES.filter(s=>{const [dc,dr]=sideVector[s];return at(c+dc,r+dr)==='#'&&!carved.has((r+dr)*width+c+dc);});
  if(!walls.length)continue;
  const h=archHash(spec.id,7100+i),s=walls[h%walls.length],designs=PROPS[spec.style],name=pick(Object.keys(designs),h>>>4);
  const parts=designs[name],[dc,dr]=sideVector[s],depthOf=Math.max(...parts.map(p=>p[3]));
  const shift=((h>>>10)%2?1:-1)*cell*.22,inset=cell/2-pp-.03-depthOf/2;
  const x=cx(c)+dc*inset+(dc===0?shift:0),z=cz(r)+dr*inset+(dr===0?shift:0);
  place(parts,x,z,dc!==0,false,'cover','prop',name,h,s);props++;
 }
 const sites:CourseArchitecture['sites']=[];
 for(let i=0;i<tiles.length;i++)if(/^[A-G]$/.test(tiles[i]))sites.push({label:tiles[i],x:cx(i%width),y:0,z:cz(Math.floor(i/width))});
 void g;
 return {version:'architecture-2',style:spec.style,cell,alcoves,sites};
}
