import type {ArsenalId} from '../config/arsenal';

/**
 * 13.01 original interface silhouettes for the arsenal, generated from a few
 * shape parameters per weapon (proportions, magazine kind, sight, stock).
 * These are trainer illustrations, not game assets.
 */
type Mag='box'|'curve'|'drum'|'tube'|'belt'|'none'|'grip';
interface Shape {pistol?:boolean;length:number;barrel:number;stock:'none'|'fixed'|'skeleton'|'heavy';mag:Mag;sight:'none'|'rail'|'ring'|'scope';pump?:boolean;bipod?:boolean;suppressor?:boolean;
  shroud?:boolean;
 /** Stacked twin barrels (break-open Shorty, Outlaw). */
 double?:boolean;
 /** Muzzle device drawn past the barrel, matching the 3D model. */
 muzzle?:'brake'|'hider'|'comp';
 hammer?:boolean;}
const SHAPES:Record<ArsenalId,Shape>={
 classic:{pistol:true,length:150,barrel:12,stock:'none',mag:'grip',sight:'none'},
 shorty:{pistol:true,length:180,barrel:70,stock:'none',mag:'none',sight:'none',double:true,hammer:true},
 frenzy:{pistol:true,length:160,barrel:10,stock:'none',mag:'box',sight:'none'},
 ghost:{pistol:true,length:150,barrel:0,stock:'none',mag:'grip',sight:'none',suppressor:true},
 bandit:{pistol:true,length:170,barrel:30,stock:'none',mag:'grip',sight:'rail',hammer:true,muzzle:'comp'},
 stinger:{length:250,barrel:40,stock:'skeleton',mag:'box',sight:'rail',muzzle:'hider'},
 spectre:{length:270,barrel:20,stock:'skeleton',mag:'curve',sight:'rail',suppressor:true},
 bucky:{length:330,barrel:110,stock:'fixed',mag:'tube',sight:'none',pump:true},
 judge:{length:300,barrel:70,stock:'fixed',mag:'drum',sight:'rail',shroud:true,muzzle:'brake'},
 bulldog:{length:310,barrel:60,stock:'fixed',mag:'box',sight:'rail',muzzle:'hider'},
 guardian:{length:340,barrel:100,stock:'skeleton',mag:'box',sight:'rail',muzzle:'brake'},
 warden:{length:330,barrel:80,stock:'fixed',mag:'curve',sight:'ring',muzzle:'comp'},
 marshal:{length:370,barrel:130,stock:'skeleton',mag:'none',sight:'scope',muzzle:'brake'},
 outlaw:{length:380,barrel:120,stock:'fixed',mag:'none',sight:'scope',double:true},
 ares:{length:350,barrel:90,stock:'heavy',mag:'drum',sight:'rail',bipod:true,shroud:true,muzzle:'hider'},
 odin:{length:380,barrel:110,stock:'heavy',mag:'belt',sight:'rail',bipod:true,shroud:true,muzzle:'brake'},
};

export function ArsenalSilhouette({id}:{id:ArsenalId}){
 const s=SHAPES[id],x0=Math.round((420-s.length)/2),right=x0+s.length;
 const parts:React.ReactNode[]=[];
 const metal='var(--weapon-metal,#58717a)',polymer='var(--weapon-polymer,#344e58)',dark='var(--weapon-dark-metal,#425a65)',edge='var(--weapon-edge,#82969e)';
 if(s.pistol){
  const slideEnd=right-s.barrel;
  parts.push(<path key="frame" d={`M${x0} 52h${slideEnd-x0}v20H${x0+34}l-6 6H${x0}z`} fill={metal}/>);
  parts.push(<path key="grip" d={`M${x0+6} 72h34l-8 46H${x0}z`} fill={polymer}/>);
  parts.push(<path key="guard" d={`M${x0+40} 74h24q2 16-12 18h-12`} fill="none" stroke={edge} strokeWidth="3"/>);
  if(s.barrel&&s.double)parts.push(<g key="barrel"><rect x={slideEnd} y={52} width={s.barrel} height={10} rx="2" fill={dark}/><rect x={slideEnd} y={62} width={s.barrel} height={10} rx="2"
    fill={dark}/></g>);
  else if(s.barrel)parts.push(<rect key="barrel" x={slideEnd} y={s.pump?54:57} width={s.barrel} height={s.pump?14:9} fill={dark}/>);
  if(s.hammer)parts.push(<path key="hammer" d={`M${x0+2} 52l-6-8h8l4 8z`} fill={dark}/>);
  if(s.pump)parts.push(<rect key="pump" x={slideEnd+10} y={68} width={s.barrel-20} height={9} fill={polymer}/>);
  if(s.suppressor)parts.push(<rect key="can" x={slideEnd} y={53} width={66} height={16} rx="4" fill={dark}/>);
  if(s.mag==='box')parts.push(<path key="mag" d={`M${x0+8} 116h26l-2 14h-24z`} fill={dark}/>);
  if(s.sight==='rail')parts.push(<rect key="rail" x={x0+30} y={46} width={slideEnd-x0-40} height={6} fill={dark}/>);
  parts.push(<path key="line" d={`M${x0+6} 60H${slideEnd-6}`} stroke={edge} strokeWidth="1.5"/>);
 }else{
  const receiver=x0+(s.stock==='none'?0:70),handEnd=right-s.barrel;
  if(s.stock==='fixed')parts.push(<path key="stock" d={`M${x0} 54l${receiver-x0} -6v26l-${receiver-x0} 6z`} fill={polymer}/>);
  if(s.stock==='skeleton')parts.push(<path key="stock" d={`M${x0} 52h${receiver-x0}v6H${x0+10}v14h${receiver-x0-10}v6H${x0}z`} fill={polymer}/>);
  if(s.stock==='heavy')parts.push(<path key="stock" d={`M${x0} 48h${receiver-x0}v34H${x0+6}l-6-8z`} fill={polymer}/>);
  parts.push(<path key="receiver" d={`M${receiver} 46h${handEnd-receiver-40}l10 6h30v20H${receiver}z`} fill={metal}/>);
  parts.push(<path key="grip" d={`M${receiver+18} 72h22l-8 38h-20z`} fill={polymer}/>);
  parts.push(<rect key="hand" x={handEnd-60} y={52} width={60} height={s.shroud?24:18} fill={s.shroud?dark:polymer}/>);
  if(s.double)parts.push(<g key="barrel"><rect x={handEnd} y={52} width={s.barrel} height={9} rx="2" fill={dark}/><rect x={handEnd} y={61} width={s.barrel} height={9} rx="2" fill={dark}/></g>);
  else parts.push(<rect key="barrel" x={handEnd} y={57} width={s.barrel} height={s.pump?10:7} fill={dark}/>);
  if(s.shroud)for(let x=handEnd-52;x<handEnd-6;x+=12)parts.push(<rect key={`v${x}`} x={x} y={58} width={7} height={10} fill={edge} opacity=".6"/>);
  if(s.suppressor)parts.push(<rect key="can" x={handEnd} y={53} width={Math.max(60,s.barrel+40)} height={15} rx="4" fill={dark}/>);
  if(s.pump)parts.push(<rect key="pump" x={handEnd+8} y={67} width={Math.max(30,s.barrel-30)} height={10} fill={polymer}/>);
  const magX=receiver+58;
  if(s.mag==='box')parts.push(<path key="mag" d={`M${magX} 72h22l-2 34h-22z`} fill={dark}/>);
  if(s.mag==='curve')parts.push(<path key="mag" d={`M${magX} 72h22q4 22 14 34l-20 6q-12-16-16-40z`} fill={dark}/>);
  if(s.mag==='drum')parts.push(<circle key="mag" cx={magX+14} cy={88} r={18} fill={dark}/>);
  if(s.mag==='tube')parts.push(<rect key="mag" x={receiver+70} y={70} width={handEnd-receiver-70} height={7} fill={dark}/>);
  if(s.mag==='belt')parts.push(<path key="mag" d={`M${magX-6} 72h40v26h-40z M${magX-2} 98h8v12h-8z`} fill={dark}/>);
  if(s.sight==='rail')parts.push(<rect key="rail" x={receiver+10} y={40} width={handEnd-receiver-60} height={6} fill={dark}/>);
  if(s.sight==='ring')parts.push(<g key="ring"><rect x={receiver+40} y={38} width={44} height={8} fill={dark}/><circle cx={receiver+60} cy={34} r={8} fill="none" stroke={edge} strokeWidth="4"/></g>);
  if(s.sight==='scope')parts.push(<g key="scope"><rect x={receiver+20} y={30} width={110} height={14} rx="5" fill={dark}/><rect x={receiver+10} y={28} width={22} height={18} rx="4"
    fill={metal}/><rect x={receiver+120} y={27} width={24} height={20} rx="4" fill={metal}/></g>);
  if(s.bipod)parts.push(<path key="bipod" d={`M${handEnd-8} 76l-14 36M${handEnd-8} 76l8 36`} stroke={dark} strokeWidth="5"/>);
  parts.push(<path key="line" d={`M${receiver+6} 54H${handEnd-46}`} stroke={edge} strokeWidth="1.5"/>);
 }
 if(s.muzzle&&!s.suppressor){
  const tip=right,h=s.muzzle==='brake'?13:s.muzzle==='comp'?11:10,w=s.muzzle==='brake'?18:14,y=61.5-h/2-(s.pistol?0:0);
  parts.push(<g key="muzzle"><rect x={tip} y={y} width={w} height={h} rx="2" fill={dark}/>{s.muzzle!=='hider'&&<rect x={tip+w*.35} y={y+2} width={3} height={h-4} fill={edge}
    opacity=".7"/>}{s.muzzle==='hider'&&<path d={`M${tip+4} ${y+h/2}h${w-4}`} stroke={edge} strokeWidth="1.5"/>}</g>);
 }
 return <svg className={`weapon-silhouette ${id}`} viewBox="0 0 420 140" aria-hidden="true"><g stroke="var(--weapon-outline,#233a43)" strokeWidth="1.2" strokeLinejoin="round">{parts}</g></svg>;
}
