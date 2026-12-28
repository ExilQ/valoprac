import {useEffect,useId,useRef,useState,type ReactNode} from 'react';

const show=(n:number)=>String(Math.round(n*1000)/1000);
interface NumberFieldProps {label:string;value:number|null;onChange:(value:number,settled:boolean)=>void;min?:number;max?:number;step?:number;unit?:string;
 /** Short axis letter instead of a full label. */axis?:boolean;}
/** A number that is applied on Enter, on leaving the field and on each arrow step. Null shows as mixed values. */
export function NumberField({label,value,onChange,min=-Infinity,max=Infinity,step=.1,unit,axis}:NumberFieldProps){
 const id=useId(),[draft,setDraft]=useState<string|null>(null),dropped=useRef(false);
 const apply=(text:string,settled:boolean)=>{const n=Number(text);if(text.trim()===''||!Number.isFinite(n))return;const v=Math.max(min,Math.min(max,n));if(v!==value)onChange(v,settled);};
 return <div className={axis?'em-number em-axis':'em-number'}><label htmlFor={id}>{label}</label>
  <input id={id} inputMode="decimal" value={draft??(value===null?'':show(value))} placeholder={value===null?'···':undefined}
   onFocus={e=>e.currentTarget.select()} onChange={e=>setDraft(e.target.value)} onBlur={()=>{if(draft!==null&&!dropped.current)apply(draft,true);dropped.current=false;setDraft(null);}}
   onKeyDown={e=>{if(e.key==='Enter'){apply(e.currentTarget.value,true);setDraft(null);e.currentTarget.select();}
    else if(e.key==='Escape'){dropped.current=true;e.currentTarget.blur();}
    else if((e.key==='ArrowUp'||e.key==='ArrowDown')&&value!==null){
     e.preventDefault();setDraft(null);onChange(Math.max(min,Math.min(max,Math.round((value+(e.key==='ArrowUp'?step:-step)*(e.shiftKey?10:1))*1e4)/1e4)),false);}}}/>
  {unit&&<span aria-hidden="true">{unit}</span>}</div>;
}
interface SliderFieldProps {label:string;value:number|null;min:number;max:number;step:number;onChange:(value:number,settled:boolean)=>void;text?:string;}
export function SliderField({label,value,min,max,step,onChange,text}:SliderFieldProps){
 const id=useId();return <div className="em-slider"><label htmlFor={id}>{label}</label><output htmlFor={id}>{value===null?'···':text??show(value)}</output>
  <input id={id} type="range" min={min} max={max} step={step} value={value??min} onChange={e=>onChange(Number(e.target.value),false)} onPointerUp={()=>{if(value!==null)onChange(value,true);}}/></div>;
}
export function VectorField({label,value,onChange,min,max,step,names=['X','Y','Z']}:
 {label:string;value:readonly [number,number,number]|null;onChange:(axis:0|1|2,value:number)=>void;min?:number;max?:number;step?:number;names?:readonly string[]}){
 return <fieldset className="em-vector"><legend>{label}</legend>
  {([0,1,2] as const).map(k=><NumberField key={k} axis label={names[k]} value={value?value[k]:null} min={min} max={max} step={step} onChange={v=>onChange(k,v)}/>)}</fieldset>;
}
export function Choice<T extends string>({label,value,options,onChange}:{label:string;value:T|null;options:readonly {id:T;label:string}[];onChange:(value:T)=>void}){
 return <div className="em-choice" role="group" aria-label={label}><span>{label}</span>
  <div>{options.map(o=><button key={o.id} type="button" aria-pressed={value===o.id} onClick={()=>onChange(o.id)}>{o.label}</button>)}</div></div>;
}
export function Section({title,children,open=true}:{title:string;children:ReactNode;open?:boolean}){
 return <details className="em-section" open={open}><summary>{title}</summary><div>{children}</div></details>;}
export function TextField({label,value,onChange,placeholder}:{label:string;value:string;onChange:(value:string)=>void;placeholder?:string}){
 const id=useId(),[draft,setDraft]=useState(value);useEffect(()=>setDraft(value),[value]);
 return <div className="em-text"><label htmlFor={id}>{label}</label>
  <input id={id} value={draft} maxLength={60} placeholder={placeholder} onChange={e=>setDraft(e.target.value)} onBlur={()=>{if(draft!==value)onChange(draft);}}
  onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();}}/></div>;
}
