/**
 * 12.61 portable math: the same bits on every JavaScript engine.
 *
 * ECMAScript only *approximates* sin, cos, tan, asin, acos, atan, atan2,
 * exp, log, hypot and pow: V8 (Chrome, Edge), SpiderMonkey (Firefox) and
 * JavaScriptCore (Safari) may disagree in the last bit. A replay recorded in
 * one browser and verified in another could then drift. These functions are
 * ports of Sun's fdlibm 5.3 (the reference the specification recommends) and
 * use only operations ECMAScript defines exactly: + − × ÷, Math.sqrt
 * (correctly rounded), Math.abs/floor/trunc and IEEE-754 bit access through a
 * DataView with explicit byte order. Results are therefore identical
 * everywhere and within ~1 ulp of the true value.
 *
 * Copyright (C) 1993 by Sun Microsystems, Inc. All rights reserved.
 * Developed at SunSoft, a Sun Microsystems, Inc. business. Permission to use,
 * copy, modify, and distribute this software is freely granted, provided that
 * this notice is preserved.
 */

import {remPio2Large} from './remPio2Large';

const bits=new DataView(new ArrayBuffer(8));
const hiWord=(x:number)=>{bits.setFloat64(0,x,false);return bits.getInt32(0,false);};
const loWord=(x:number)=>{bits.setFloat64(0,x,false);return bits.getUint32(4,false);};
const fromWords=(hi:number,lo:number)=>{bits.setInt32(0,hi|0,false);bits.setUint32(4,lo>>>0,false);return bits.getFloat64(0,false);};
const withLowZero=(x:number)=>{bits.setFloat64(0,x,false);bits.setUint32(4,0,false);return bits.getFloat64(0,false);};
const withHigh=(x:number,hi:number)=>{bits.setFloat64(0,x,false);bits.setInt32(0,hi|0,false);return bits.getFloat64(0,false);};

// ---- k_sin.c / k_cos.c --------------------------------------------------
const S1=-1.66666666666666324348e-01,S2=8.33333333332248946124e-03,S3=-1.98412698298579493134e-04,S4=2.75573137070700676789e-06,S5=-2.50507602534068634195e-08,S6=1.58969099521155010221e-10;
function kernelSin(x:number,y:number,iy:number){
  const ix=hiWord(x)&0x7fffffff;
  if(ix<0x3e400000&&Math.trunc(x)===0)return x;
  const z=x*x,v=z*x,r=S2+z*(S3+z*(S4+z*(S5+z*S6)));
  return iy===0?x+v*(S1+z*r):x-((z*(0.5*y-v*r)-y)-v*S1);
}
const C1=4.16666666666666019037e-02,C2=-1.38888888888741095749e-03,C3=2.48015872894767294178e-05,C4=-2.75573143513906633035e-07,C5=2.08757232129817482790e-09,C6=-1.13596475577881948265e-11;
function kernelCos(x:number,y:number){
  const ix=hiWord(x)&0x7fffffff;
  if(ix<0x3e400000&&Math.trunc(x)===0)return 1;
  const z=x*x,r=z*(C1+z*(C2+z*(C3+z*(C4+z*(C5+z*C6)))));
  if(ix<0x3fd33333)return 1-(0.5*z-(z*r-x*y));
  const qx=ix>0x3fe90000?0.28125:fromWords(ix-0x00200000,0),hz=0.5*z-qx,a=1-qx;
  return a-(hz-(z*r-x*y));
}

// ---- e_rem_pio2.c (small and medium arguments) -----------------------------
const INV_PIO2=6.36619772367581382433e-01,PIO2_1=1.57079632673412561417e+00,PIO2_1T=6.07710050650619224932e-11,PIO2_2=6.07710050630396597660e-11;
const PIO2_2T=2.02226624879595063154e-21,PIO2_3=2.02226624871116645580e-21,PIO2_3T=8.47842766036889956997e-32;
const reduced=[0,0];
/** x = n·π/2 + reduced[0] + reduced[1]. The medium path covers |x| ≤ 2^19·π/2; larger finite arguments use fdlibm's full reduction (remPio2Large.ts). */
function remPio2(x:number){
  const hx=hiWord(x),ix=hx&0x7fffffff;
  if(ix<=0x3fe921fb){reduced[0]=x;reduced[1]=0;return 0;}
  if(ix>0x413921fb)return remPio2Large(x,reduced);
  if(ix<0x4002d97c){
    if(hx>0){let z=x-PIO2_1;if(ix!==0x3ff921fb){reduced[0]=z-PIO2_1T;reduced[1]=(z-reduced[0])-PIO2_1T;}else{z-=PIO2_2;reduced[0]=z-PIO2_2T;reduced[1]=(z-reduced[0])-PIO2_2T;}return 1;}
    let z=x+PIO2_1;if(ix!==0x3ff921fb){reduced[0]=z+PIO2_1T;reduced[1]=(z-reduced[0])+PIO2_1T;}else{z+=PIO2_2;reduced[0]=z+PIO2_2T;reduced[1]=(z-reduced[0])+PIO2_2T;}return -1;
  }
  let t=Math.abs(x);const n=Math.floor(t*INV_PIO2+0.5),fn=n;
  let r=t-fn*PIO2_1,w=fn*PIO2_1T;const j=ix>>20;
  reduced[0]=r-w;let i=j-((hiWord(reduced[0])>>20)&0x7ff);
  if(i>16){t=r;w=fn*PIO2_2;r=t-w;w=fn*PIO2_2T-((t-r)-w);reduced[0]=r-w;i=j-((hiWord(reduced[0])>>20)&0x7ff);
    if(i>49){t=r;w=fn*PIO2_3;r=t-w;w=fn*PIO2_3T-((t-r)-w);reduced[0]=r-w;}}
  reduced[1]=(r-reduced[0])-w;
  if(hx<0){reduced[0]=-reduced[0];reduced[1]=-reduced[1];return -n;}
  return n;
}
/** n mod 4 in 0..3 for any (possibly huge) integer-valued n. */
const quadrant=(n:number)=>((n%4)+4)%4;

export function sin(x:number){
  const ix=hiWord(x)&0x7fffffff;
  if(ix<=0x3fe921fb)return kernelSin(x,0,0);
  if(ix>=0x7ff00000)return NaN;
  const n=quadrant(remPio2(x)),a=reduced[0],b=reduced[1];
  return n===0?kernelSin(a,b,1):n===1?kernelCos(a,b):n===2?-kernelSin(a,b,1):-kernelCos(a,b);
}
export function cos(x:number){
  const ix=hiWord(x)&0x7fffffff;
  if(ix<=0x3fe921fb)return kernelCos(x,0);
  if(ix>=0x7ff00000)return NaN;
  const n=quadrant(remPio2(x)),a=reduced[0],b=reduced[1];
  return n===0?kernelCos(a,b):n===1?-kernelSin(a,b,1):n===2?-kernelCos(a,b):kernelSin(a,b,1);
}

// ---- k_tan.c / s_tan.c ------------------------------------------------------
const T=[
  3.33333333333334091986e-01,1.33333333333201242699e-01,5.39682539762260521377e-02,2.18694882948595424599e-02,
  8.86323982359930005737e-03,3.59207910759131235356e-03,1.45620945432529025516e-03,5.88041240820264096874e-04,
  2.46463134818469906812e-04,7.81794442939557092300e-05,7.14072491382608190305e-05,-1.85586374855275456654e-05,
  2.59073051863633712884e-05
];
const PIO4=7.85398163397448278999e-01,PIO4LO=3.06161699786838301793e-17;
function kernelTan(x:number,y:number,iy:number){
  const hx=hiWord(x),ix=hx&0x7fffffff;
  if(ix<0x3e300000&&Math.trunc(x)===0){
    if(((ix|loWord(x))|(iy+1))===0)return 1/Math.abs(x);
    if(iy===1)return x;
    // -1/(x+y), computed carefully.
    const w=x+y,z=withLowZero(w),v=y-(z-x),a=-1/w,t=withLowZero(a),s=1+t*z;
    return t+a*(s+t*v);
  }
  if(ix>=0x3fe59428){if(hx<0){x=-x;y=-y;}const z=PIO4-x,w=PIO4LO-y;x=z+w;y=0;}
  let z=x*x,w=z*z;
  let r=T[1]+w*(T[3]+w*(T[5]+w*(T[7]+w*(T[9]+w*T[11]))));
  let v=z*(T[2]+w*(T[4]+w*(T[6]+w*(T[8]+w*(T[10]+w*T[12])))));
  let s=z*x;r=y+z*(s*(r+v)+y);r+=T[0]*s;w=x+r;
  if(ix>=0x3fe59428){v=iy;return (1-((hx>>30)&2))*(v-2*(x-(w*w/(w+v)-r)));}
  if(iy===1)return w;
  z=withLowZero(w);v=r-(z-x);const a=-1/w;let t=withLowZero(a);s=1+t*z;
  return t+a*(s+t*v);
}
export function tan(x:number){
  const ix=hiWord(x)&0x7fffffff;
  if(ix<=0x3fe921fb)return kernelTan(x,0,1);
  if(ix>=0x7ff00000)return NaN;
  const n=remPio2(x);
  return kernelTan(reduced[0],reduced[1],1-((quadrant(n)&1)<<1));
}

// ---- s_atan.c / e_atan2.c -----------------------------------------------------
const ATANHI=[4.63647609000806093515e-01,7.85398163397448278999e-01,9.82793723247329054082e-01,1.57079632679489655800e+00];
const ATANLO=[2.26987774529616870924e-17,3.06161699786838301793e-17,1.39033110312309984516e-17,6.12323399573676603587e-17];
const AT=[
  3.33333333333329318027e-01,-1.99999999998764832476e-01,1.42857142725034663711e-01,-1.11111104054623557880e-01,
  9.09088713343650656196e-02,-7.69187620504482999495e-02,6.66107313738753120669e-02,-5.83357013379057348645e-02,
  4.97687799461593236017e-02,-3.65315727442169155270e-02,1.62858201153657823623e-02
];
export function atan(x:number){
  const hx=hiWord(x),ix=hx&0x7fffffff;let id:number;
  if(ix>=0x44100000){
    if(Number.isNaN(x))return x+x;
    return hx>0?ATANHI[3]+ATANLO[3]:-ATANHI[3]-ATANLO[3];
  }
  if(ix<0x3fdc0000){if(ix<0x3e200000)return x;id=-1;}
  else{x=Math.abs(x);
    if(ix<0x3ff30000){if(ix<0x3fe60000){id=0;x=(2*x-1)/(2+x);}else{id=1;x=(x-1)/(x+1);}}
    else if(ix<0x40038000){id=2;x=(x-1.5)/(1+1.5*x);}else{id=3;x=-1/x;}}
  const z=x*x,w=z*z;
  const s1=z*(AT[0]+w*(AT[2]+w*(AT[4]+w*(AT[6]+w*(AT[8]+w*AT[10]))))),s2=w*(AT[1]+w*(AT[3]+w*(AT[5]+w*(AT[7]+w*AT[9]))));
  if(id<0)return x-x*(s1+s2);
  const r=ATANHI[id]-((x*(s1+s2)-ATANLO[id])-x);
  return hx<0?-r:r;
}
const PI=3.1415926535897931160e+00,PI_O_2=1.5707963267948965580e+00,PI_O_4=7.8539816339744827900e-01,PI_LO=1.2246467991473531772e-16;
export function atan2(y:number,x:number){
  if(Number.isNaN(x)||Number.isNaN(y))return x+y;
  const hx=hiWord(x),ix=hx&0x7fffffff,lx=loWord(x),hy=hiWord(y),iy=hy&0x7fffffff,ly=loWord(y);
  if(((hx-0x3ff00000)|lx)===0)return atan(y);
  const m=((hy>>31)&1)|((hx>>30)&2);
  if((iy|ly)===0)return m<=1?y:m===2?PI:-PI;
  if((ix|lx)===0)return hy<0?-PI_O_2:PI_O_2;
  if(ix===0x7ff00000){
    if(iy===0x7ff00000)return m===0?PI_O_4:m===1?-PI_O_4:m===2?3*PI_O_4:-3*PI_O_4;
    return m===0?0:m===1?-0:m===2?PI:-PI;
  }
  if(iy===0x7ff00000)return hy<0?-PI_O_2:PI_O_2;
  const k=(iy-ix)>>20;
  // |y/x| > 2^60: the answer is ±π/2 whatever the sign of x (FreeBSD msun, as shipped in V8).
  if(k>60){const z=PI_O_2+0.5*PI_LO;return (m&1)===0?z:-z;}
  const z=hx<0&&k<-60?0:atan(Math.abs(y/x));
  return m===0?z:m===1?-z:m===2?PI-(z-PI_LO):(z-PI_LO)-PI;
}

// ---- e_asin.c / e_acos.c ------------------------------------------------------------
const PIO2_HI=1.57079632679489655800e+00,PIO2_LO=6.12323399573676603587e-17,PIO4_HI=7.85398163397448278999e-01;
const PS0=1.66666666666666657415e-01,PS1=-3.25565818622400915405e-01,PS2=2.01212532134862925881e-01,PS3=-4.00555345006794114027e-02,PS4=7.91534994289814532176e-04,PS5=3.47933107596021167570e-05;
const QS1=-2.40339491173441421878e+00,QS2=2.02094576023350569471e+00,QS3=-6.88283971605453293030e-01,QS4=7.70381505559019352791e-02;
const pS=(t:number)=>t*(PS0+t*(PS1+t*(PS2+t*(PS3+t*(PS4+t*PS5)))));
const qS=(t:number)=>1+t*(QS1+t*(QS2+t*(QS3+t*QS4)));
export function asin(x:number){
  const hx=hiWord(x),ix=hx&0x7fffffff;
  if(ix>=0x3ff00000){
    if(((ix-0x3ff00000)|loWord(x))===0)return x*PIO2_HI+x*PIO2_LO;
    return NaN;
  }
  if(ix<0x3fe00000){
    if(ix<0x3e400000)return x;
    const t=x*x;return x+x*(pS(t)/qS(t));
  }
  const w=1-Math.abs(x),t=w*0.5,p=pS(t),q=qS(t),s=Math.sqrt(t);let r:number;
  if(ix>=0x3fef3333){r=PIO2_HI-(2*(s+s*(p/q))-PIO2_LO);}
  else{const ws=withLowZero(s),c=(t-ws*ws)/(s+ws),rr=p/q,pp=2*s*rr-(PIO2_LO-2*c),qq=PIO4_HI-2*ws;r=PIO4_HI-(pp-qq);}
  return hx>0?r:-r;
}
export function acos(x:number){
  const hx=hiWord(x),ix=hx&0x7fffffff;
  if(ix>=0x3ff00000){
    if(((ix-0x3ff00000)|loWord(x))===0)return hx>0?0:PI+2*PIO2_LO;
    return NaN;
  }
  if(ix<0x3fe00000){
    if(ix<=0x3c600000)return PIO2_HI+PIO2_LO;
    const z=x*x,r=pS(z)/qS(z);return PIO2_HI-(x-(PIO2_LO-x*r));
  }
  if(hx<0){const z=(1+x)*0.5,s=Math.sqrt(z),r=pS(z)/qS(z),w=r*s-PIO2_LO;return PI-2*(s+w);}
  const z=(1-x)*0.5,s=Math.sqrt(z),df=withLowZero(s),c=(z-df*df)/(s+df),r=pS(z)/qS(z),w=r*s+c;
  return 2*(df+w);
}

// ---- e_exp.c ------------------------------------------------------------------------
const O_THRESHOLD=7.09782712893383973096e+02,U_THRESHOLD=-7.45133219101941108420e+02;
const LN2HI=[6.93147180369123816490e-01,-6.93147180369123816490e-01],LN2LO=[1.90821492927058770002e-10,-1.90821492927058770002e-10];
const INVLN2=1.44269504088896338700e+00,P1=1.66666666666666019037e-01,P2=-2.77777777770155933842e-03,P3=6.61375632143793436117e-05,P4=-1.65339022054652515390e-06,P5=4.13813679705723846039e-08;
const TWOM1000=9.33263618503218878990e-302;
export function exp(x:number){
  let hx=hiWord(x);const xsb=(hx>>31)&1;hx&=0x7fffffff;
  let hi=0,lo=0,k=0;
  if(hx>=0x40862e42){
    if(hx>=0x7ff00000){if(((hx&0xfffff)|loWord(x))!==0)return x+x;return xsb===0?x:0;}
    if(x>O_THRESHOLD)return Infinity;
    if(x<U_THRESHOLD)return 0;
  }
  if(hx>0x3fd62e42){
    // FreeBSD msun (which V8 ships) returns the correctly rounded e for exp(1).
    if(hx<0x3ff0a2b2){if(x===1)return 2.718281828459045;hi=x-LN2HI[xsb];lo=LN2LO[xsb];k=1-xsb-xsb;}
    else{k=Math.trunc(INVLN2*x+(xsb?-0.5:0.5));hi=x-k*LN2HI[0];lo=k*LN2LO[0];}
    x=hi-lo;
  }else if(hx<0x3e300000){return 1+x;}
  const t=x*x,c=x-t*(P1+t*(P2+t*(P3+t*(P4+t*P5))));
  if(k===0)return 1-((x*c)/(c-2)-x);
  const y=1-((lo-(x*c)/(2-c))-hi);
  if(k>=-1021)return withHigh(y,hiWord(y)+(k<<20));
  return withHigh(y,hiWord(y)+((k+1000)<<20))*TWOM1000;
}

// ---- e_log.c ------------------------------------------------------------------------
const LN2_HI=6.93147180369123816490e-01,LN2_LO=1.90821492927058770002e-10,TWO54=1.80143985094819840000e+16;
const LG1=6.666666666666735130e-01,LG2=3.999999999940941908e-01,LG3=2.857142874366239149e-01,LG4=2.222219843214978396e-01;
const LG5=1.818357216161805012e-01,LG6=1.531383769920937332e-01,LG7=1.479819860511658591e-01;
export function log(x:number){
  let hx=hiWord(x);const lx=loWord(x);let k=0;
  if(hx<0x00100000){
    if(((hx&0x7fffffff)|lx)===0)return -Infinity;
    if(hx<0)return NaN;
    k-=54;x*=TWO54;hx=hiWord(x);
  }
  if(hx>=0x7ff00000)return x+x;
  k+=(hx>>20)-1023;hx&=0x000fffff;
  const i0=(hx+0x95f64)&0x100000;
  x=withHigh(x,hx|(i0^0x3ff00000));k+=i0>>20;
  const f=x-1;
  if((0x000fffff&(2+hx))<3){
    if(f===0)return k===0?0:k*LN2_HI+k*LN2_LO;
    const R=f*f*(0.5-0.33333333333333333*f);
    return k===0?f-R:k*LN2_HI-((R-k*LN2_LO)-f);
  }
  const s=f/(2+f),dk=k,z=s*s,w=z*z;let i=hx-0x6147a;const j=0x6b851-hx;
  const t1=w*(LG2+w*(LG4+w*LG6)),t2=z*(LG1+w*(LG3+w*(LG5+w*LG7)));i|=j;const R=t2+t1;
  if(i>0){const hfsq=0.5*f*f;return k===0?f-(hfsq-s*(hfsq+R)):dk*LN2_HI-((hfsq-(s*(hfsq+R)+dk*LN2_LO))-f);}
  return k===0?f-s*(f-R):dk*LN2_HI-((s*(f-R)-dk*LN2_LO)-f);
}

// ---- e_pow.c ------------------------------------------------------------------------
const BP=[1,1.5],DP_H=[0,5.84962487220764160156e-01],DP_L=[0,1.35003920212974897128e-08];
const TWO53=9007199254740992,HUGE=1e300,TINY=1e-300;
const L1=5.99999999999994648725e-01,L2=4.28571428578550184252e-01,L3=3.33333329818377432918e-01,L4=2.72728123808534006489e-01,L5=2.30660745775561754067e-01,L6=2.06975017800338417784e-01;
const LOG2E_INV=6.93147180559945286227e-01,LG2_H=6.93147182464599609375e-01,LG2_L=-1.90465429995776804525e-09,OVT=8.0085662595372944372e-17;
const CP=9.61796693925975554329e-01,CP_H=9.61796700954437255859e-01,CP_L=-7.02846165095275826516e-09;
const IVLN2=1.44269504088896338700e+00,IVLN2_H=1.44269502162933349609e+00,IVLN2_L=1.92596299112661746887e-08;
const TWOM54=5.55111512312578270212e-17,TWO54S=1.80143985094819840000e+16;
/** fdlibm s_scalbn.c: x·2^n with a single rounding. */
function scalbn(x:number,n:number){
  let hx=hiWord(x);let k=(hx&0x7ff00000)>>20;
  if(k===0){if(((hx&0x7fffffff)|loWord(x))===0)return x;x*=TWO54S;hx=hiWord(x);k=((hx&0x7ff00000)>>20)-54;if(n< -50000)return TINY*x;}
  if(k===0x7ff)return x+x;
  k=k+n;
  if(k>0x7fe)return HUGE*(x<0?-HUGE:HUGE);
  if(k>0)return withHigh(x,(hx&0x800fffff)|(k<<20));
  if(k<=-54){if(n>50000)return HUGE*(x<0?-HUGE:HUGE);return TINY*(x<0?-TINY:TINY);}
  k+=54;return withHigh(x,(hx&0x800fffff)|(k<<20))*TWOM54;
}
/** fdlibm e_pow.c. V8's own pow differs from it by ≤ 1 ulp, so simulation code only reaches this through `simPow` in portable mode. */
export function pow(x:number,y:number){
  const hx=hiWord(x),lx=loWord(x),hy=hiWord(y),ly=loWord(y);
  let ix=hx&0x7fffffff;const iy=hy&0x7fffffff;
  if((iy|ly)===0)return 1;
  if(ix>0x7ff00000||(ix===0x7ff00000&&lx!==0)||iy>0x7ff00000||(iy===0x7ff00000&&ly!==0))return x+y;
  let yisint=0,k:number,j:number;
  if(hx<0){
    if(iy>=0x43400000)yisint=2;
    else if(iy>=0x3ff00000){k=(iy>>20)-0x3ff;
      if(k>20){j=ly>>>(52-k);if(((j<<(52-k))>>>0)===ly)yisint=2-(j&1);}
      else if(ly===0){j=iy>>(20-k);if((j<<(20-k))===iy)yisint=2-(j&1);}}
  }
  if(ly===0){
    if(iy===0x7ff00000){
      if(((ix-0x3ff00000)|lx)===0)return NaN;
      if(ix>=0x3ff00000)return hy>=0?y:0;
      return hy<0?-y:0;
    }
    if(iy===0x3ff00000)return hy<0?1/x:x;
    if(hy===0x40000000)return x*x;
    if(hy===0x3fe00000&&hx>=0)return Math.sqrt(x);
  }
  let ax=Math.abs(x);
  if(lx===0&&(ix===0x7ff00000||ix===0||ix===0x3ff00000)){
    let z=ax;if(hy<0)z=1/z;
    if(hx<0){if(((ix-0x3ff00000)|yisint)===0)z=NaN;else if(yisint===1)z=-z;}
    return z;
  }
  let n=(hx>>31)+1;
  if((n|yisint)===0)return NaN;
  let s=1;if((n|(yisint-1))===0)s=-1;
  let t1:number,t2:number;
  if(iy>0x41e00000){
    if(iy>0x43f00000){if(ix<=0x3fefffff)return hy<0?HUGE*HUGE:TINY*TINY;if(ix>=0x3ff00000)return hy>0?HUGE*HUGE:TINY*TINY;}
    if(ix<0x3fefffff)return hy<0?s*HUGE*HUGE:s*TINY*TINY;
    if(ix>0x3ff00000)return hy>0?s*HUGE*HUGE:s*TINY*TINY;
    const t=ax-1,w=(t*t)*(0.5-t*(0.3333333333333333333333-t*0.25)),u=IVLN2_H*t,v=t*IVLN2_L-w*IVLN2;
    t1=withLowZero(u+v);t2=v-(t1-u);
  }else{
    n=0;
    if(ix<0x00100000){ax*=TWO53;n-=53;ix=hiWord(ax);}
    n+=(ix>>20)-0x3ff;j=ix&0x000fffff;ix=j|0x3ff00000;
    if(j<=0x3988e)k=0;else if(j<0xbb67a)k=1;else{k=0;n+=1;ix-=0x00100000;}
    ax=withHigh(ax,ix);
    const u0=ax-BP[k],v0=1/(ax+BP[k]),ss=u0*v0,sH=withLowZero(ss);
    let tH=fromWords(((ix>>1)|0x20000000)+0x00080000+(k<<18),0);
    let tL=ax-(tH-BP[k]);const sL=v0*((u0-sH*tH)-sH*tL);
    let s2=ss*ss;let r=s2*s2*(L1+s2*(L2+s2*(L3+s2*(L4+s2*(L5+s2*L6)))));
    r+=sL*(sH+ss);s2=sH*sH;tH=withLowZero(3+s2+r);tL=r-((tH-3)-s2);
    const u=sH*tH,v=sL*tH+tL*ss,pH=withLowZero(u+v),pL=v-(pH-u);
    const zH=CP_H*pH,zL=CP_L*pH+pL*CP+DP_L[k],t=n;
    t1=withLowZero(((zH+zL)+DP_H[k])+t);t2=zL-(((t1-t)-DP_H[k])-zH);
  }
  const y1=withLowZero(y);let pL=(y-y1)*t1+y*t2;let pH=y1*t1;let z=pL+pH;
  j=hiWord(z);let i=loWord(z);
  if(j>=0x40900000){if(((j-0x40900000)|i)!==0)return s*HUGE*HUGE;if(pL+OVT>z-pH)return s*HUGE*HUGE;}
  else if((j&0x7fffffff)>=0x4090cc00){if(((j-0xc090cc00)|i)!==0)return s*TINY*TINY;if(pL<=z-pH)return s*TINY*TINY;}
  i=j&0x7fffffff;k=(i>>20)-0x3ff;n=0;
  if(i>0x3fe00000){
    n=j+(0x00100000>>(k+1));k=((n&0x7fffffff)>>20)-0x3ff;
    const t=fromWords(n&~(0x000fffff>>k),0);
    n=((n&0x000fffff)|0x00100000)>>(20-k);if(j<0)n=-n;pH-=t;
  }
  let t=withLowZero(pL+pH);const u=t*LG2_H,v=(pL-(t-pH))*LOG2E_INV+t*LG2_L;z=u+v;const w=v-(z-u);
  t=z*z;const tt=z-t*(P1+t*(P2+t*(P3+t*(P4+t*P5))));const r=(z*tt)/(tt-2)-(w+z*w);z=1-(r-z);
  j=hiWord(z)+(n<<20);
  z=(j>>20)<=0?scalbn(z,n):withHigh(z,j);
  return s*z;
}
/** V8's algorithm (scale by the largest magnitude, Kahan-summed squares, √·max): pure arithmetic, so the same everywhere.
 * VWE 3: reads `arguments` by index instead of a rest array, so a call no longer allocates one (about 48 bytes each). */
export function hypot(...values:number[]):number;
export function hypot():number{
  const count=arguments.length;let max=0,nan=false;
  for(let i=0;i<count;i++){const a=Math.abs(arguments[i]);if(a===Infinity)return Infinity;if(Number.isNaN(a))nan=true;else if(a>max)max=a;}
  if(nan)return NaN;
  if(max===0)return 0;
  let sum=0,compensation=0;
  for(let i=0;i<count;i++){const n=Math.abs(arguments[i])/max,summand=n*n-compensation,preliminary=sum+summand;compensation=(preliminary-sum)-summand;sum=preliminary;}
  return Math.sqrt(sum)*max;
}

/** Everything `Math` approximates that the simulation (or three.js inside it) uses. */
export const PORTABLE_MATH={sin,cos,tan,asin,acos,atan,atan2,exp,log,pow,hypot} as const;
export type PortableMathName=keyof typeof PORTABLE_MATH;
