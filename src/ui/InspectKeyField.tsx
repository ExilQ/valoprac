import {useApp} from '../app/store';
import {inspectKeyProblem,loadInspectKey,resolveInspectKey,storeInspectKey} from '../config/inspectKey';
import {bindingLabel} from './OperatorScopeControls';
import {useStored} from './useStored';

/** 13.11: the inspect key sits with the other keys but is saved apart from Settings. */
export function InspectKeyField({onProblem}:{onProblem:(message:string)=>void}){
 const s=useApp(x=>x.settings),[choice,setChoice]=useStored(loadInspectKey);
 const key=resolveInspectKey(choice,s);
 const assign=(code:string)=>{const problem=inspectKeyProblem(code,s);if(problem){onProblem(problem);return;}
  storeInspectKey(code);setChoice(code);onProblem('');};
 return <label>총 살펴보기<input aria-label="총 살펴보기 키" readOnly value={bindingLabel(key)} onKeyDown={e=>{if(e.key==='Tab')return;
   if(e.key==='Escape'){e.currentTarget.blur();
   return;}
   e.preventDefault();
   if(e.code===key)return;
   assign(e.code);}}/></label>;
}
