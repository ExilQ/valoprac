import {useApp} from '../app/store';
import {aimKeyProblem,loadAimKey,resolveAimKey,storeAimKey} from '../config/aimKey';
import {bindingLabel} from './OperatorScopeControls';
import {useStored} from './useStored';

/** 13.25: the keyboard twin of right-click, saved apart from Settings like the inspect key. */
export function AimKeyField({onProblem}:{onProblem:(message:string)=>void}){
 const s=useApp(x=>x.settings),[choice,setChoice]=useStored(loadAimKey);
 const key=resolveAimKey(choice,s);
 const assign=(code:string)=>{const problem=aimKeyProblem(code,s);if(problem){onProblem(problem);return;}
  storeAimKey(code);setChoice(code);onProblem('');};
 return <label>조준·보조 발사<input aria-label="조준·보조 발사 키" readOnly value={key?bindingLabel(key):''} onKeyDown={e=>{if(e.key==='Tab')return;
   if(e.key==='Escape'){e.currentTarget.blur();return;}
   e.preventDefault();
   if(e.code!==key)assign(e.code);}}/></label>;
}
