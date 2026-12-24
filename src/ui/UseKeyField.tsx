import {useApp} from '../app/store';
import {loadUseKey,resolveUseKey,storeUseKey,useKeyProblem} from '../config/useKey';
import {bindingLabel} from './OperatorScopeControls';
import {useStored} from './useStored';

/** 13.46: the key held to switch the beacon off, saved apart from Settings like the aim and inspect keys. */
export function UseKeyField({onProblem}:{onProblem:(message:string)=>void}){
 const s=useApp(x=>x.settings),[choice,setChoice]=useStored(loadUseKey);
 const key=resolveUseKey(choice,s);
 const assign=(code:string)=>{const problem=useKeyProblem(code,s);if(problem){onProblem(problem);return;}
  storeUseKey(code);setChoice(code);onProblem('');};
 return <label>신호기 해제<input aria-label="신호기 해제 키" readOnly value={key?bindingLabel(key):''} onKeyDown={e=>{if(e.key==='Tab')return;
   if(e.key==='Escape'){e.currentTarget.blur();return;}
   e.preventDefault();
   if(e.code!==key)assign(e.code);}}/></label>;
}
