import {DEG} from '../engine/input/sensitivity';
export interface Projection {x:number;y:number;radius:number;visible:boolean;}
export function projectAngularTarget(out:Projection,heading:number,elevation:number,targetHeading:number,targetElevation:number,radius:number,fov:number,width:number,height:number){const h=heading*DEG,p=elevation*DEG,ty=targetHeading*DEG,tp=targetElevation*DEG,tx=Math.sin(ty)*Math.cos(tp),yy=Math.sin(tp),tz=-Math.cos(ty)*Math.cos(tp),depth=tx*Math.sin(h)*Math.cos(p)+yy*Math.sin(p)-tz*Math.cos(h)*Math.cos(p),right=tx*Math.cos(h)+tz*Math.sin(h),up=-tx*Math.sin(h)*Math.sin(p)+yy*Math.cos(p)+tz*Math.cos(h)*Math.sin(p),f=width/(2*Math.tan(fov*DEG/2));
  out.visible=depth>.05;
  out.x=width/2+f*right/depth;
  out.y=height/2-f*up/depth;
  out.radius=Math.max(1,Math.tan(radius*DEG)*f/depth);
  return out;}
