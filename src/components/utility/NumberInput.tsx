import {useState,type InputHTMLAttributes} from 'react';

/** The number to store while a field is being typed in, or null to leave the stored one alone. A value outside the
 * range is on the way to another one: "1" of "1600" is not the DPI 1. */
export function typedNumber(text:string,min=-Infinity,max=Infinity):number|null{
 if(text.trim()==='')return null;
 const n=Number(text);return Number.isFinite(n)&&n>=min&&n<=max?n:null;
}
/** The number to store when the player leaves the field: the nearest one in range, or null for no number. */
export function finishedNumber(text:string,min=-Infinity,max=Infinity):number|null{
 if(text.trim()==='')return null;
 const n=Number(text);return Number.isFinite(n)?Math.min(max,Math.max(min,n)):null;
}

type Props=Omit<InputHTMLAttributes<HTMLInputElement>,'type'|'value'|'min'|'max'|'onChange'|'onBlur'|'onKeyDown'|'aria-label'>&{
 /** The accessible name. It reaches the DOM element as aria-label, where it is translated. */
 label?:string;value:number;min?:number;max?:number;onValue:(value:number)=>void};
/** A number field that shows what is typed until the player leaves it. Bound straight to a clamped setting, a field
 * rewrote each keystroke: typing 0.42 as the sensitivity stored 0.0142, and typing 1600 as the DPI stored 32000. */
export function NumberInput({label,value,min,max,step,disabled,onValue,...rest}:Props){
 const [draft,setDraft]=useState<string|null>(null);
 const finish=()=>{if(draft===null)return;const n=finishedNumber(draft,min,max);setDraft(null);if(n!==null&&n!==value)onValue(n);};
 return <input {...rest} aria-label={label} type="number" min={min} max={max} step={step} disabled={disabled} value={draft??value}
  onChange={event=>{setDraft(event.target.value);const n=typedNumber(event.target.value,min,max);if(n!==null)onValue(n);}}
  onBlur={finish} onKeyDown={event=>{if(event.key==='Enter')finish();}}/>;
}
