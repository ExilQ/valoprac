/**
 * Large-argument π/2 reduction for portable sin/cos/tan (fdlibm 5.3
 * e_rem_pio2.c "all other (large) arguments" and k_rem_pio2.c, prec = 2).
 *
 * The 24-bit tables of 2/π and π/2 that fdlibm ships as literals are derived
 * here once, on first use, with exact BigInt arithmetic, so their bits do not
 * depend on hand-copied constants. Everything else uses only operations
 * ECMAScript defines exactly, so results are identical on every engine.
 *
 * Copyright (C) 1993 by Sun Microsystems, Inc. All rights reserved.
 * Developed at SunSoft, a Sun Microsystems, Inc. business. Permission to use,
 * copy, modify, and distribute this software is freely granted, provided that
 * this notice is preserved.
 */

const TWO24=16777216,TWON24=5.9604644775390625e-8;
/** fdlibm's two_over_pi has 66 chunks; π/2 needs 8 (prec 2 reads PIo2[0..4]). */
const TWO_OVER_PI_CHUNKS=66,PIO2_CHUNKS=8;

const bits=new DataView(new ArrayBuffer(8));
const hiWord=(x:number)=>{bits.setFloat64(0,x,false);return bits.getInt32(0,false);};
const loWord=(x:number)=>{bits.setFloat64(0,x,false);return bits.getUint32(4,false);};
const fromWords=(hi:number,lo:number)=>{bits.setInt32(0,hi|0,false);bits.setUint32(4,lo>>>0,false);return bits.getFloat64(0,false);};
/** Exactly 2^e for -1022 ≤ e ≤ 1023, built from its bits rather than `**`. */
const pow2=(e:number)=>fromWords((e+1023)<<20,0);
/** fdlibm scalbn for the exponent range this reduction produces (always exact). */
function scalbn(x:number,e:number){
  if(e>1023)return x*pow2(1023)*pow2(e-1023);
  if(e<-1022)return x*pow2(-1022)*pow2(e+1022);
  return x*pow2(e);
}

/** floor(atan(1/x)·2^scale) − error of a few units, by the alternating series. */
function arctanInverse(x:bigint,scale:bigint){
  const x2=x*x;let power=(1n<<scale)/x,sum=power,k=1n,sign=-1n;
  while(power!==0n){power/=x2;const term=power/(2n*k+1n);sum+=sign*term;sign=-sign;k++;}
  return sum;
}
let tables:{twoOverPi:Int32Array;pio2:Float64Array}|null=null;
/** Machin: π = 16·atan(1/5) − 4·atan(1/239), carried with 128 guard bits. */
export function remPio2Tables(){
  if(tables)return tables;
  const guard=128n,fraction=BigInt(TWO_OVER_PI_CHUNKS*24),scale=fraction+guard+8n;
  const pi=16n*arctanInverse(5n,scale)-4n*arctanInverse(239n,scale);
  // 2/π = 0.a2f983…: the first 24·66 fraction bits, as 24-bit chunks.
  const twoOverPiBits=(1n<<(scale+fraction+1n))/pi;
  const twoOverPi=new Int32Array(TWO_OVER_PI_CHUNKS);
  for(let i=0;i<TWO_OVER_PI_CHUNKS;i++)twoOverPi[i]=Number((twoOverPiBits>>BigInt((TWO_OVER_PI_CHUNKS-1-i)*24))&0xffffffn);
  // π/2 = 1.921fb5…: chunk k holds bits 2^(−24k) … 2^(−24k−23).
  const halfPiBits=pi>>(scale-BigInt(PIO2_CHUNKS*24-1)+1n);
  const pio2=new Float64Array(PIO2_CHUNKS);
  for(let k=0;k<PIO2_CHUNKS;k++)pio2[k]=Number((halfPiBits>>BigInt((PIO2_CHUNKS-1-k)*24))&0xffffffn)*pow2(-24*k-23);
  return tables={twoOverPi,pio2};
}

const iq=new Int32Array(20),f=new Float64Array(20),fq=new Float64Array(20),q=new Float64Array(20);
/** k_rem_pio2.c with prec = 2 (jk = jp = 4); writes y[0] + y[1] and returns n mod 8. */
function kernelRemPio2(x:number[],y:number[],e0:number,nx:number){
  const {twoOverPi,pio2}=remPio2Tables(),jk=4,jp=4,jx=nx-1;
  const jv=Math.max(0,Math.trunc((e0-3)/24));let q0=e0-24*(jv+1);
  for(let i=0,j=jv-jx;i<=jx+jk;i++,j++)f[i]=j<0?0:twoOverPi[j];
  for(let i=0;i<=jk;i++){let fw=0;for(let j=0;j<=jx;j++)fw+=x[j]*f[jx+i-j];q[i]=fw;}
  let jz=jk,z:number,n:number,ih:number;
  for(;;){
    let i=0;z=q[jz];
    for(let j=jz;j>0;i++,j--){const fw=Math.trunc(TWON24*z);iq[i]=Math.trunc(z-TWO24*fw);z=q[j-1]+fw;}
    z=scalbn(z,q0);z-=8*Math.floor(z*.125);n=Math.trunc(z);z-=n;ih=0;
    if(q0>0){const top=iq[jz-1]>>(24-q0);n+=top;iq[jz-1]-=top<<(24-q0);ih=iq[jz-1]>>(23-q0);}
    else if(q0===0)ih=iq[jz-1]>>23;
    else if(z>=.5)ih=2;
    if(ih>0){
      n+=1;let carry=0;
      for(let k=0;k<jz;k++){const v=iq[k];if(carry===0){if(v!==0){carry=1;iq[k]=0x1000000-v;}}else iq[k]=0xffffff-v;}
      if(q0===1)iq[jz-1]&=0x7fffff;else if(q0===2)iq[jz-1]&=0x3fffff;
      if(ih===2){z=1-z;if(carry!==0)z-=scalbn(1,q0);}
    }
    if(z!==0)break;
    let any=0;for(let k=jz-1;k>=jk;k--)any|=iq[k];
    if(any!==0)break;
    let terms=1;while(iq[jk-terms]===0)terms++;
    for(let k=jz+1;k<=jz+terms;k++){f[jx+k]=twoOverPi[jv+k];let fw=0;for(let j=0;j<=jx;j++)fw+=x[j]*f[jx+k-j];q[k]=fw;}
    jz+=terms;
  }
  if(z===0){jz-=1;q0-=24;while(iq[jz]===0){jz--;q0-=24;}}
  else{
    z=scalbn(z,-q0);
    if(z>=TWO24){const fw=Math.trunc(TWON24*z);iq[jz]=Math.trunc(z-TWO24*fw);jz+=1;q0+=24;iq[jz]=fw;}
    else iq[jz]=Math.trunc(z);
  }
  let fw=scalbn(1,q0);
  for(let i=jz;i>=0;i--){q[i]=fw*iq[i];fw*=TWON24;}
  for(let i=jz;i>=0;i--){let sum=0;for(let k=0;k<=jp&&k<=jz-i;k++)sum+=pio2[k]*q[i+k];fq[jz-i]=sum;}
  fw=0;for(let i=jz;i>=0;i--)fw+=fq[i];
  y[0]=ih===0?fw:-fw;
  fw=fq[0]-fw;for(let i=1;i<=jz;i++)fw+=fq[i];
  y[1]=ih===0?fw:-fw;
  return n&7;
}

const tx=[0,0,0];
/** |x| > 2^19·π/2 and finite: x = n·π/2 + out[0] + out[1]; returns n (sign of x). */
export function remPio2Large(x:number,out:number[]){
  const hx=hiWord(x),ix=hx&0x7fffffff,e0=(ix>>20)-1046;
  let z=fromWords(ix-(e0<<20),loWord(x));
  for(let i=0;i<2;i++){tx[i]=Math.trunc(z);z=(z-tx[i])*TWO24;}
  tx[2]=z;let nx=3;while(tx[nx-1]===0)nx--;
  const n=kernelRemPio2(tx,out,e0,nx);
  if(hx<0){out[0]=-out[0];out[1]=-out[1];return -n;}
  return n;
}
