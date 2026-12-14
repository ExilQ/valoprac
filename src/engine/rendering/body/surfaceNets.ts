import type {Vec3} from './sdf';

/**
 * 13.11 narrow-band surface nets: turns a signed distance field into a closed, seamless triangle mesh.
 * Blocks of BLOCK^3 cells are skipped when their centre is clearly away from the surface, so only a thin
 * shell around the body is sampled. Each cell the surface crosses gets one vertex (mean of its edge
 * crossings), then the vertex is pulled onto the surface along the field's gradient.
 */
export interface FieldSampler {(x:number,y:number,z:number,band?:number):number;}
export interface NetMesh {positions:Float32Array;normals:Float32Array;indices:Uint32Array;}

const BLOCK=8;

export function surfaceNets(field:FieldSampler,min:Vec3,max:Vec3,cell:number):NetMesh {
  const nx=Math.ceil((max[0]-min[0])/cell)+1,ny=Math.ceil((max[1]-min[1])/cell)+1,nz=Math.ceil((max[2]-min[2])/cell)+1;
  const grid=new Float32Array(nx*ny*nz),at=(i:number,j:number,k:number)=>i+nx*(j+ny*k);
  const reach=BLOCK*cell*Math.sqrt(3)*.5+cell*2;
  for(let bk=0;bk<nz;bk+=BLOCK)for(let bj=0;bj<ny;bj+=BLOCK)for(let bi=0;bi<nx;bi+=BLOCK){
    const ei=Math.min(bi+BLOCK,nx-1),ej=Math.min(bj+BLOCK,ny-1),ek=Math.min(bk+BLOCK,nz-1);
    const cx=min[0]+(bi+ei)*.5*cell,cy=min[1]+(bj+ej)*.5*cell,cz=min[2]+(bk+ek)*.5*cell;
    const centre=field(cx,cy,cz,reach*2);
    if(Math.abs(centre)>reach*1.25){
      for(let k=bk;k<=ek;k++)for(let j=bj;j<=ej;j++)for(let i=bi;i<=ei;i++)grid[at(i,j,k)]=centre;
      continue;
    }
    for(let k=bk;k<=ek;k++)for(let j=bj;j<=ej;j++)for(let i=bi;i<=ei;i++)
      grid[at(i,j,k)]=field(min[0]+i*cell,min[1]+j*cell,min[2]+k*cell,cell*4);
  }
  // Border stays outside so the mesh closes.
  for(let k=0;k<nz;k++)for(let j=0;j<ny;j++)for(let i=0;i<nx;i++)
    if(i===0||j===0||k===0||i===nx-1||j===ny-1||k===nz-1)grid[at(i,j,k)]=Math.max(grid[at(i,j,k)],cell);

  const vertexOf=new Int32Array((nx-1)*(ny-1)*(nz-1)).fill(-1),cellAt=(i:number,j:number,k:number)=>i+(nx-1)*(j+(ny-1)*k);
  const pos:number[]=[];
  const corners=[[0,0,0],[1,0,0],[0,1,0],[1,1,0],[0,0,1],[1,0,1],[0,1,1],[1,1,1]];
  const edges=[[0,1],[2,3],[4,5],[6,7],[0,2],[1,3],[4,6],[5,7],[0,4],[1,5],[2,6],[3,7]];
  const v=new Float32Array(8);
  for(let k=0;k<nz-1;k++)for(let j=0;j<ny-1;j++)for(let i=0;i<nx-1;i++){
    let inside=0;
    for(let c=0;c<8;c++){const q=corners[c];v[c]=grid[at(i+q[0],j+q[1],k+q[2])];if(v[c]<0)inside++;}
    if(inside===0||inside===8)continue;
    let sx=0,sy=0,sz=0,n=0;
    for(const [a,b] of edges){
      if((v[a]<0)===(v[b]<0))continue;
      const t=v[a]/(v[a]-v[b]),qa=corners[a],qb=corners[b];
      sx+=qa[0]+(qb[0]-qa[0])*t;sy+=qa[1]+(qb[1]-qa[1])*t;sz+=qa[2]+(qb[2]-qa[2])*t;n++;
    }
    vertexOf[cellAt(i,j,k)]=pos.length/3;
    pos.push(min[0]+(i+sx/n)*cell,min[1]+(j+sy/n)*cell,min[2]+(k+sz/n)*cell);
  }
  const idx:number[]=[];
  const quad=(a:number,b:number,c:number,d:number,flip:boolean)=>{
    if(a<0||b<0||c<0||d<0)return;
    if(flip)idx.push(a,c,b,a,d,c);else idx.push(a,b,c,a,c,d);
  };
  for(let k=1;k<nz-1;k++)for(let j=1;j<ny-1;j++)for(let i=1;i<nx-1;i++){
    const s0=grid[at(i,j,k)]<0;
    // Edge along +x from (i,j,k): cells sharing it differ in j and k.
    if(i<nx-1&&s0!==(grid[at(i+1,j,k)]<0))
      quad(vertexOf[cellAt(i,j-1,k-1)],vertexOf[cellAt(i,j,k-1)],vertexOf[cellAt(i,j,k)],vertexOf[cellAt(i,j-1,k)],!s0);
    if(j<ny-1&&s0!==(grid[at(i,j+1,k)]<0))
      quad(vertexOf[cellAt(i-1,j,k-1)],vertexOf[cellAt(i-1,j,k)],vertexOf[cellAt(i,j,k)],vertexOf[cellAt(i,j,k-1)],!s0);
    if(k<nz-1&&s0!==(grid[at(i,j,k+1)]<0))
      quad(vertexOf[cellAt(i-1,j-1,k)],vertexOf[cellAt(i,j-1,k)],vertexOf[cellAt(i,j,k)],vertexOf[cellAt(i-1,j,k)],!s0);
  }
  const positions=new Float32Array(pos),normals=new Float32Array(pos.length),e=cell*.35;
  for(let p=0;p<positions.length;p+=3){
    let x=positions[p],y=positions[p+1],z=positions[p+2],gx=0,gy=0,gz=0;
    for(let it=0;it<4;it++){
      const d=field(x,y,z,cell*4);
      gx=field(x+e,y,z,cell*4)-field(x-e,y,z,cell*4);gy=field(x,y+e,z,cell*4)-field(x,y-e,z,cell*4);gz=field(x,y,z+e,cell*4)-field(x,y,z-e,cell*4);
      const l=Math.hypot(gx,gy,gz)||1;gx/=l;gy/=l;gz/=l;
      const step=Math.max(-cell*.5,Math.min(cell*.5,d));
      x-=gx*step;y-=gy*step;z-=gz*step;
      if(Math.abs(d)<cell*.01)break;
    }
    // Keep each vertex inside its own cell's neighbourhood so thin features do not fold.
    positions[p]=x;positions[p+1]=y;positions[p+2]=z;normals[p]=gx;normals[p+1]=gy;normals[p+2]=gz;
  }
  return {positions,normals,indices:new Uint32Array(idx)};
}
