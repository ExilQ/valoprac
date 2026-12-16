const DEG=Math.PI/180;
/** VWE 6.3, moved from valoprac. Spread values are half-cone angles in degrees, sampled
 * uniformly on the tangent disc. Keeps the camera/recoil center exact at every pitch,
 * rather than adding Euler offsets. `out` is any vector with set() and normalize(),
 * such as a three.js Vector3. */
export function spreadDirection<R>(yaw:number,pitch:number,xDegrees:number,yDegrees:number,out:{set(x:number,y:number,z:number):{normalize():R}}):R{
 const sy=Math.sin(yaw),cy=Math.cos(yaw),sp=Math.sin(pitch),cp=Math.cos(pitch),x=Math.tan(xDegrees*DEG),y=Math.tan(yDegrees*DEG);
 return out.set(-sy*cp+cy*x+sy*sp*y,sp+cp*y,-cy*cp-sy*x+cy*sp*y).normalize();
}
