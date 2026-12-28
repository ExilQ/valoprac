import {emptyScene,type Scene,type SceneObject,type SceneJoint,type SceneZone,type Triple} from '@vwe/physics';
import type {Piece} from './model';

/** Things the toolbar adds, standing on the point they are given, and the sample scenes. Original layouts. */
export const COLORS={wall:'#8f9aa5',floor:'#a7afb7',ramp:'#9aa9a0',crate:'#c08a4a',ball:'#d86f5a',capsule:'#7a8fd0',mover:'#3f8fb8',target:'#d64545',chain:'#6f7780',domino:'#e0c068'} as const;
const box=(id:string,position:Triple,size:Triple,extra:Partial<SceneObject>={}):SceneObject=>({id,type:'box',motion:'static',position,size,color:COLORS.wall,...extra});
const crate=(id:string,position:Triple,size:Triple=[.6,.6,.6],extra:Partial<SceneObject>={}):SceneObject=>
 ({id,type:'box',motion:'dynamic',position,size,color:COLORS.crate,surface:'thickWood',...extra});
const range=(n:number)=>Array.from({length:n},(_,i)=>i);

function tower(columns:number,rows:number,depth=1,size=.6):SceneObject[]{
 const list:SceneObject[]=[];
 for(const y of range(rows))for(const x of range(columns))for(const z of range(depth))list.push(crate(`crate-${list.length+1}`,
  [(x-(columns-1)/2)*(size+.01),size/2+y*size,(z-(depth-1)/2)*(size+.01)],[size,size,size]));
 return list;
}
function pyramid(rows:number,size=.6):SceneObject[]{
 const list:SceneObject[]=[];for(const y of range(rows))for(const x of range(rows-y))list.push(crate(`crate-${list.length+1}`,[(x-(rows-1-y)/2)*(size+.02),size/2+y*size,0],
  [size,size,size]));return list;
}
function dominoes(count:number,at:(i:number)=>[number,number,number]):SceneObject[]{
 return range(count).map(i=>{const [x,z,yaw]=at(i);
  return{id:`domino-${i+1}`,type:'box',motion:'dynamic',position:[x,.5,z],size:[.6,1,.12],rotation:[0,Math.sin(yaw/2),0,Math.cos(yaw/2)],color:COLORS.domino,density:500} as SceneObject;});
}
function stairs(steps:number,width=2,rise=.25,run=.35):SceneObject[]{return range(steps).map(i=>box(`step-${i+1}`,[0,(i+1)*rise/2,-(i-(steps-1)/2)*run],[width,(i+1)*rise,run]));}
/** A target hanging on a chain of capsules from a point in the air. */
function hangingTarget(height=4,links=5):Piece{
 const objects:SceneObject[]=[],joints:SceneJoint[]=[],length=.3;let above:string|null=null;
 for(const i of range(links)){const id=`link-${i+1}`,top=height-i*length;
  objects.push({id,type:'capsule',motion:'dynamic',position:[0,top-length/2,0],size:[.08,length,.08],color:COLORS.chain,density:3000});
  joints.push({id:`joint-${i+1}`,type:'ball',a:id,b:above,anchorA:[0,top,0]});above=id;}
 const y=height-links*length;
 objects.push({id:'target-1',type:'box',motion:'dynamic',position:[0,y-.35,0],size:[.7,.7,.12],color:COLORS.target,target:true,density:250,surface:'thinMetal'});
 joints.push({id:'joint-9',type:'ball',a:'target-1',b:above,anchorA:[0,y,0]});return{objects,joints};
}
function swingDoor():Piece{
 return{objects:[box('post-left',[-.6,1.1,0],[.16,2.2,.16]),box('post-right',[.72,1.1,0],[.16,2.2,.16]),crate('door',[.06,1.06,0],[1.08,2,.08],{color:'#a9784a',density:250})],
  joints:[{id:'joint',type:'hinge',a:'door',b:null,anchorA:[-.48,1.06,0],axis:[0,1,0]}]};
}

export type PieceId='wall'|'floor'|'ramp'|'stairs'|'crate'|'ball'|'capsule'|'target'|'tower'|'pyramid'|'dominoes'|'chain'|'door'|'mover'|'jump'|'speed'|'wind'|'gravity'|'teleport'|'goal';
const zone=(type:SceneZone['type'],size:Triple,extra:Partial<SceneZone>={}):Piece=>({zones:[{id:type,type,position:[0,size[1]/2,0],size,...extra}]});
export const PIECES:Record<PieceId,()=>Piece>={
 wall:()=>({objects:[box('wall',[0,1.5,0],[4,3,.3],{surface:'plasteredConcrete'})]}),
 floor:()=>({objects:[box('floor',[0,.25,0],[4,.5,4],{color:COLORS.floor,surface:'concrete'})]}),
 ramp:()=>({objects:[{id:'ramp',type:'ramp',motion:'static',position:[0,.75,0],size:[2.5,1.5,4],ramp:{axis:'z',ascending:-1},color:COLORS.ramp,surface:'concrete'}]}),
 stairs:()=>({objects:stairs(8)}),
 crate:()=>({objects:[crate('crate',[0,.5,0],[1,1,1])]}),
 ball:()=>({objects:[{id:'ball',type:'sphere',motion:'dynamic',position:[0,.4,0],size:[.8,.8,.8],color:COLORS.ball,density:120,restitution:.6}]}),
 capsule:()=>({objects:[{id:'capsule',type:'capsule',motion:'dynamic',position:[0,.7,0],size:[.5,1.4,.5],color:COLORS.capsule}]}),
 target:()=>({objects:[{id:'target',type:'box',motion:'dynamic',position:[0,.9,0],size:[.6,1.8,.25],color:COLORS.target,target:true,density:250,surface:'thinWood'}]}),
 tower:()=>({objects:tower(2,6,2)}),
 pyramid:()=>({objects:pyramid(7)}),
 dominoes:()=>({objects:dominoes(14,i=>[(i-6.5)*.5,0,Math.PI/2])}),
 chain:()=>hangingTarget(),
 door:swingDoor,
 mover:()=>({objects:[{id:'platform',type:'box',motion:'mover',position:[0,.15,0],size:[2.5,.3,2.5],color:COLORS.mover,path:{to:[0,3.15,0],seconds:3,wait:1}}]}),
 jump:()=>zone('jump',[1.6,.3,1.6],{strength:12}),
 speed:()=>zone('speed',[2.5,2.2,6],{strength:1.6}),
 wind:()=>zone('wind',[2.5,5,2.5],{strength:32,direction:[0,1,0]}),
 gravity:()=>zone('gravity',[6,5,6],{strength:.25}),
 teleport:()=>zone('teleport',[1.4,2.2,1.4],{target:[0,0,-6]}),
 goal:()=>zone('goal',[2,2.2,2]),
};

function build(name:string,spawn:Scene['spawn'],parts:[Piece,Triple][],settings:Partial<Scene['settings']>={}):Scene{
 const scene=emptyScene(name);scene.spawn=spawn;scene.settings={...scene.settings,...settings};let n=0;
 for(const [piece,[x,y,z]] of parts){const tag=`p${++n}`,id=(s:string)=>`${tag}-${s}`,at=(p:Triple):Triple=>[p[0]+x,p[1]+y,p[2]+z];
  for(const o of piece.objects??[])scene.objects.push({...o,id:id(o.id),position:at(o.position),...(o.path?{path:{...o.path,to:at(o.path.to)}}:{})});
  for(const q of piece.zones??[])scene.zones.push({...q,id:id(q.id),position:at(q.position),...(q.target?{target:at(q.target)}:{})});
  for(const j of piece.joints??[])scene.joints.push({...j,id:id(j.id),a:id(j.a),b:j.b===null?null:id(j.b),anchorA:at(j.anchorA),...(j.anchorB?{anchorB:at(j.anchorB)}:{})});}
 return scene;
}
const walls=(w:number,d:number,h=3):Piece=>({objects:[box('north',[0,h/2,-d/2],[w,h,.4]),box('south',[0,h/2,d/2],[w,h,.4]),box('west',[-w/2,h/2,0],[.4,h,d]),box('east',[w/2,h/2,0],[.4,h,d])]});
const only=(...objects:SceneObject[]):Piece=>({objects});
export type SampleId='playground'|'dominoes'|'jumps'|'targets'|'moon'|'empty';
export const SAMPLES:Record<SampleId,(name:string)=>Scene>={
 empty:name=>build(name,{position:[0,0,6],yaw:0},[]),
 playground:name=>build(name,{position:[0,0,9],yaw:0},[
  [walls(30,26),[0,0,0]],[PIECES.pyramid(),[0,0,-4]],[PIECES.tower(),[6,0,-3]],[PIECES.ramp(),[-7,0,1]],[only(box('deck',[0,.75,0],[2.5,1.5,3])),[-7,0,-2.5]],
  [PIECES.ball(),[-7,1.5,-2]],[PIECES.ball(),[-4,0,3]],[PIECES.capsule(),[3,0,2]],[PIECES.chain(),[-3,0,-8]],[PIECES.chain(),[3,0,-8]],[PIECES.door(),[10,0,4]],
  [PIECES.mover(),[11,0,-6]],[PIECES.jump(),[6,0,5]],[PIECES.crate(),[-2,0,4]]]),
 dominoes:name=>build(name,{position:[0,0,8],yaw:0},[
  [only(...dominoes(72,i=>{const t=i/72*Math.PI*5.2+1.2,r=2.2+t*.32,x=Math.cos(t)*r,z=Math.sin(t)*r;return[x,z,-t];})),[0,0,-3]],
  [only({id:'ball',type:'sphere',motion:'dynamic',position:[0,.45,0],size:[.9,.9,.9],color:COLORS.ball,density:400}),[0,0,5]]]),
 jumps:name=>build(name,{position:[0,0,6],yaw:0},[
  [only(box('a',[0,.4,0],[2,.8,2]),box('b',[0,.8,-3.6],[1.6,1.6,1.6]),box('c',[2.6,1.2,-6.6],[1.4,2.4,1.4])),[0,0,2]],
  [only({id:'lift',type:'box',motion:'mover',position:[5.6,2.2,-4.6],size:[1.8,.3,1.8],color:COLORS.mover,path:{to:[5.6,4.4,-10],seconds:3.2,wait:1}}),[0,0,0]],
  [only(box('d',[0,2.1,0],[3,4.2,2.4])),[5.6,0,-13]],[PIECES.jump(),[5.6,4.2,-13]],[only(box('e',[0,4,0],[3,8,3])),[0,0,-16]],
  [only(...range(4).map(i=>crate(`crate-${i+1}`,[(i%2-.5)*.7,.3+Math.floor(i/2)*.6,0]))),[0,8,-16.6]],[PIECES.speed(),[-7,0,-6]],[PIECES.goal(),[0,8,-15.4]]]),
 targets:name=>build(name,{position:[0,0,9],yaw:0},[
  [walls(20,22),[0,0,0]],...range(5).map(i=>[hangingTarget(3.4+(i%2)*.8,4+(i%3)),[(i-2)*3,0,-5-(i%2)*2]] as [Piece,Triple]),
  ...range(4).map(i=>[PIECES.target(),[(i-1.5)*3.4,0,-2]] as [Piece,Triple]),
  [only({id:'shield',type:'box',motion:'static',position:[0,.9,0],size:[3,1.8,.08],color:'#b99466',surface:'thinWood'}),[0,0,0]],
  [only({id:'cart',type:'box',motion:'mover',position:[-7,1.4,0],size:[1.2,.2,1.2],color:COLORS.mover,path:{to:[7,1.4,0],seconds:4,wait:.3}}),[0,0,-9]]]),
 moon:name=>build(name,{position:[0,0,10],yaw:0},[
  [PIECES.pyramid(),[0,0,-3]],[PIECES.ball(),[-4,0,2]],[PIECES.ball(),[4,0,2]],[only(box('mesa',[0,1.5,0],[6,3,6],{color:'#b6b2aa'})),[-10,0,-8]],
   [only(box('mesa',[0,2.5,0],[5,5,5],{color:'#b6b2aa'})),[9,0,-10]],
  [PIECES.wind(),[9,0,-5]],[PIECES.tower(),[-10,3,-8]]],{gravity:1.62,jumpSpeed:3.2}),
};
