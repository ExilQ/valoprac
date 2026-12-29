import {lazy,Suspense,useRef} from 'react';
import {Sparkles} from 'lucide-react';
import {useLocale} from '../i18n/locale';
import {useAssistant} from './assistantStore';
import './assistant.css';

const AssistantPanel=lazy(()=>import('./AssistantPanel').then(m=>({default:m.AssistantPanel})));

/** 13.49: opens the chat with the AI coach. The coach writes Korean only, so the button shows in Korean. */
export function AssistantButton(){
  const locale=useLocale(),open=useAssistant(x=>x.open),toggle=useAssistant(x=>x.toggle),button=useRef<HTMLButtonElement>(null);
  if(locale!=='ko')return null;
  const close=()=>{toggle(false);button.current?.focus();};
  return <>
    <button type="button" ref={button} className="assistant-button" aria-haspopup="dialog" aria-expanded={open} title="AI 코치 · 대화와 고민 상담"
      onClick={()=>open?close():toggle(true)} data-sound={open?'back':'nav'}>
      <Sparkles size={16} aria-hidden="true"/><span>AI 코치</span>
    </button>
    {open&&<Suspense fallback={null}><AssistantPanel onClose={close}/></Suspense>}
  </>;
}
