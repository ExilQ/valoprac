/**
 * 13.25: the Warden's 2x combat optic (original drawing). Unlike a sniper scope it keeps the surroundings visible: only
 * the tube around the lens is solid. The reticle sits at the centre of the view, where every aimed bullet goes, and the
 * view climbs with the recoil, so the reticle follows it. The ticks below are for reading the climb.
 */
export function OpticOverlay({amount,name,zoom}:{amount:number;name:string;zoom:number}){
 if(!Number.isFinite(amount)||amount<.02)return null;
 const shown=Math.min(1,Math.max(0,(amount-.3)/.5));
 return <div className="combat-optic" style={{opacity:shown,transform:`scale(${(1.18-.18*Math.min(1,amount)).toFixed(4)})`}} role="img" aria-label={`${name} 조준경 ${zoom.toFixed(1)}배`}>
  <svg viewBox="-160 -160 320 420" preserveAspectRatio="xMidYMid meet">
   <defs>
    <linearGradient id="optic-tube" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#4a5257"/><stop offset=".35" stopColor="#23292d"/><stop offset="1" stopColor="#0e1214"/></linearGradient>
    <linearGradient id="optic-mount" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1f2529"/><stop offset="1" stopColor="#0c0f11"/></linearGradient>
    <radialGradient id="optic-lens" cx="0" cy="0" r="118" gradientUnits="userSpaceOnUse">
     <stop offset=".8" stopColor="#0b1418" stopOpacity="0"/><stop offset=".94" stopColor="#0b1418" stopOpacity=".38"/>
     <stop offset="1" stopColor="#05090b" stopOpacity=".9"/></radialGradient>
   </defs>
   <path d="M-62 104 L-84 260 H84 L62 104 Z" fill="url(#optic-mount)"/>
   <path d="M-30 -146 h60 v18 h-60 Z M132 -26 h20 v52 h-20 Z" fill="#1b2023" stroke="#394247" strokeWidth="1"/>
   {[-22,-13,-4,5,14].map(x=><rect key={x} x={x} y="-146" width="4" height="14" fill="#333b40"/>)}
   <path d="M0 -138 A138 138 0 1 0 0 138 A138 138 0 1 0 0 -138 Z M0 -118 A118 118 0 1 1 0 118 A118 118 0 1 1 0 -118 Z" fill="url(#optic-tube)" fillRule="evenodd"/>
   <circle r="118" fill="url(#optic-lens)"/><circle r="118" fill="none" stroke="#05080a" strokeWidth="2.5"/><circle r="131" fill="none" stroke="#5b666c" strokeOpacity=".35" strokeWidth="1"/>
   <g className="optic-reticle" fill="none" strokeLinecap="round">
    <path d="M-86 0 H-26 M26 0 H86 M0 34 V92"/><path d="M-19 9 A21 21 0 0 1 -14 -15.6 M19 9 A21 21 0 0 0 14 -15.6"/>
    <path d="M-7 46 H7 M-5 60 H5 M-3.5 74 H3.5"/>
   </g>
   <circle r="1.7" className="optic-dot"/>
  </svg>
 </div>;
}
