import {BoxGeometry,BufferGeometry,Float32BufferAttribute,Vector3,type Color} from 'three';

export interface BoxFinish {
 below:number;
 color:Color;
}

function splitAtHeight(vertices:Vector3[],height:number):[Vector3[],Vector3[]] {
 if(vertices.every(vertex=>vertex.y<=height))return [vertices,[]];
 if(vertices.every(vertex=>vertex.y>=height))return [[],vertices];
 const lower:Vector3[]=[],upper:Vector3[]=[];
 let previous=vertices[vertices.length-1];
 for(const vertex of vertices){
  if((previous.y<height&&vertex.y>height)||(previous.y>height&&vertex.y<height)){
   const edge=previous.clone().lerp(vertex,(height-previous.y)/(vertex.y-previous.y));
   edge.y=height;
   lower.push(edge);
   upper.push(edge);
  }
  if(vertex.y<=height)lower.push(vertex);
  if(vertex.y>=height)upper.push(vertex);
  previous=vertex;
 }
 return [lower,upper];
}

/** Original 44-triangle chamfered solid. Six planar faces, twelve bevel strips
 * and eight corner caps retain the authored dimensions and restrained edge
 * highlights without tessellating every flat wall into a rounded-box grid. */
export function architecturalBox(width:number,height:number,depth:number,bevel=.035,finishes?:readonly BoxFinish[]):BufferGeometry {
 const dimensions=[width,height,depth],half=dimensions.map(n=>n/2),r=Math.max(0,Math.min(bevel,Math.min(...dimensions)*.49));
 if(r<1e-7)return new BoxGeometry(width,height,depth);
 const positions:number[]=[],normals:number[]=[],uv:number[]=[],colors:number[]=[],indices:number[]=[];
 const polygon=(input:number[][])=>{
  const vertices=input.map(p=>new Vector3(...p as [number,number,number])),center=vertices.reduce((c,p)=>c.add(p),new Vector3()).multiplyScalar(1/vertices.length);
  let normal=vertices[1].clone().sub(vertices[0]).cross(vertices[2].clone().sub(vertices[0])).normalize();
  if(normal.dot(center)<0){vertices.reverse();normal=normal.negate();}
  const dominant=Math.abs(normal.x)>=Math.abs(normal.y)&&Math.abs(normal.x)>=Math.abs(normal.z)?0:Math.abs(normal.y)>=Math.abs(normal.z)?1:2;
  const triangulate=(face:Vector3[],color?:Color)=>{
   if(face.length<3)return;
   const first=positions.length/3;
   for(const p of face){
    positions.push(p.x,p.y,p.z);normals.push(normal.x,normal.y,normal.z);
    if(dominant===0)uv.push(p.z/depth+.5,p.y/height+.5);else if(dominant===1)uv.push(p.x/width+.5,p.z/depth+.5);else uv.push(p.x/width+.5,p.y/height+.5);
    if(color)colors.push(color.r,color.g,color.b);
   }
   for(let i=1;i<face.length-1;i++)indices.push(first,first+i,first+i+1);
  };
  if(!finishes){triangulate(vertices);return;}
  // Split the existing face at each finish boundary so each color owns its area.
  let remaining=vertices;
  for(const finish of finishes){
   const [face,rest]=splitAtHeight(remaining,finish.below);
   triangulate(face,finish.color);
   if(rest.length===0)break;
   remaining=rest;
  }
 };
 for(let axis=0;axis<3;axis++)for(const sign of [-1,1]){
  const a=(axis+1)%3,b=(axis+2)%3;
  polygon([[-1,-1],[1,-1],[1,1],[-1,1]].map(([sa,sb])=>{const p=[0,0,0];p[axis]=sign*half[axis];p[a]=sa*(half[a]-r);p[b]=sb*(half[b]-r);return p;}));
 }
 for(const [a,b,c] of [[0,1,2],[0,2,1],[1,2,0]])for(const sa of [-1,1])for(const sb of [-1,1]){
  polygon([[-1,0],[-1,1],[1,1],[1,0]].map(([sc,edge])=>{const p=[0,0,0];p[a]=sa*(half[a]-(edge?r:0));p[b]=sb*(half[b]-(edge?0:r));p[c]=sc*(half[c]-r);return p;}));
 }
 for(const sx of [-1,1])for(const sy of [-1,1])for(const sz of [-1,1])polygon([
  [sx*half[0],sy*(half[1]-r),sz*(half[2]-r)],
  [sx*(half[0]-r),sy*half[1],sz*(half[2]-r)],
  [sx*(half[0]-r),sy*(half[1]-r),sz*half[2]]
 ]);
 const geometry=new BufferGeometry();
 geometry.setAttribute('position',new Float32BufferAttribute(positions,3));
 geometry.setAttribute('normal',new Float32BufferAttribute(normals,3));
 geometry.setAttribute('uv',new Float32BufferAttribute(uv,2));
 geometry.setIndex(indices);
 if(finishes)geometry.setAttribute('color',new Float32BufferAttribute(colors,3));
 return geometry;
}

/**
 * VWE 8.1: a slab that stands out of a wall: local z runs from 0 (the wall, left open
 * since it is never seen) to `depth` (the front). Only the front edges are chamfered,
 * so a sill or a cornice catches light on its edge for 34 triangles instead of 44.
 */
export function wallRelief(width:number,height:number,depth:number,bevel=.02):BufferGeometry {
 const w=width/2,h=height/2,r=Math.max(0,Math.min(bevel,width*.49,height*.49,depth*.49)),d=depth,f=d-r;
 const positions:number[]=[],normals:number[]=[],indices:number[]=[];
 const quad=(pts:number[][])=>{
  const [a,b,c]=pts.map(p=>new Vector3(...p as [number,number,number]));
  const n=b.clone().sub(a).cross(c.clone().sub(a)).normalize(),first=positions.length/3;
  for(const p of pts){positions.push(p[0],p[1],p[2]);normals.push(n.x,n.y,n.z);}
  for(let i=1;i<pts.length-1;i++)indices.push(first,first+i,first+i+1);
 };
 quad([[-w+r,-h+r,d],[w-r,-h+r,d],[w-r,h-r,d],[-w+r,h-r,d]]);
 // Chamfers on the four front edges, and the triangles that close each front corner.
 quad([[-w+r,h-r,d],[w-r,h-r,d],[w-r,h,f],[-w+r,h,f]]);
 quad([[w-r,-h+r,d],[-w+r,-h+r,d],[-w+r,-h,f],[w-r,-h,f]]);
 quad([[w-r,h-r,d],[w-r,-h+r,d],[w,-h+r,f],[w,h-r,f]]);
 quad([[-w+r,-h+r,d],[-w+r,h-r,d],[-w,h-r,f],[-w,-h+r,f]]);
 for(const sx of [-1,1])for(const sy of [-1,1]){
  const tri=[[sx*(w-r),sy*(h-r),d],[sx*w,sy*(h-r),f],[sx*(w-r),sy*h,f]];
  quad(sx*sy>0?tri:[tri[0],tri[2],tri[1]]);
  // The corner left between the two sides and the chamfer, facing front.
  const gap=[[sx*(w-r),sy*h,f],[sx*w,sy*(h-r),f],[sx*w,sy*h,f]];
  quad(sx*sy>0?gap:[gap[0],gap[2],gap[1]]);
 }
 // Sides, from the wall to the start of the chamfer. Their front edge carries the chamfer's
 // corners too, so every edge is shared and the slab is closed but for its back.
 quad([[-w,h,0],[-w,h,f],[-w+r,h,f],[w-r,h,f],[w,h,f],[w,h,0]]);
 quad([[w,-h,0],[w,-h,f],[w-r,-h,f],[-w+r,-h,f],[-w,-h,f],[-w,-h,0]]);
 quad([[w,h,0],[w,h,f],[w,h-r,f],[w,-h+r,f],[w,-h,f],[w,-h,0]]);
 quad([[-w,-h,0],[-w,-h,f],[-w,-h+r,f],[-w,h-r,f],[-w,h,f],[-w,h,0]]);
 const geometry=new BufferGeometry();
 geometry.setAttribute('position',new Float32BufferAttribute(positions,3));
 geometry.setAttribute('normal',new Float32BufferAttribute(normals,3));
 geometry.setAttribute('uv',new Float32BufferAttribute(new Array(positions.length/3*2).fill(0),2));
 geometry.setIndex(indices);
 return geometry;
}
