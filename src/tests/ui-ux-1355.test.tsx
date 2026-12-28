import {describe,expect,it,vi} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';

// The panel draws into document.body; on the server it is drawn in place.
vi.mock('react-dom',async original=>({...await original<typeof import('react-dom')>(),createPortal:(node:unknown)=>node}));
vi.stubGlobal('document',{body:{}});
const memory=new Map<string,string>();
vi.stubGlobal('localStorage',{getItem:(k:string)=>memory.get(k)??null,setItem:(k:string,v:string)=>{memory.set(k,v);},removeItem:(k:string)=>{memory.delete(k);}});
// A server render reads a store's first state, so the panel reads this one instead.
const shown=vi.hoisted(()=>({view:'chat' as 'chat'|'problems'}));
vi.mock('../ui/assistantStore',async original=>{
 const real=await original<typeof import('../ui/assistantStore')>();
 const fake=(select?:(s:object)=>unknown)=>{const state={...real.useAssistant.getState(),view:shown.view,greet:async()=>{}};return select?select(state):state;};
 return {...real,useAssistant:Object.assign(fake,real.useAssistant),real:real.useAssistant};
});

const store=(await import('../ui/assistantStore') as unknown as {real:typeof import('../ui/assistantStore').useAssistant}).real;
const {AssistantPanel}=await import('../ui/AssistantPanel');
const {ProblemCoach,ProblemTalk}=await import('../ui/ProblemCoach');

describe('13.55 one AI coach',()=>{
 it('opens on the part that was asked for and keeps it when only opened or closed',()=>{
  store.getState().toggle(true,'problems');expect(store.getState()).toMatchObject({open:true,view:'problems'});
  store.getState().toggle(false);store.getState().toggle(true);expect(store.getState().view).toBe('problems');
  store.getState().toggle(true,'chat');expect(store.getState().view).toBe('chat');
 });
 it('shows both parts as tabs of one window, with the chat box only on the chat part',()=>{
  shown.view='chat';let html=renderToStaticMarkup(<AssistantPanel onClose={()=>{}}/>);
  expect(html).toContain('role="tablist"');expect(html).toMatch(/id="assistant-tab-chat"[^>]*aria-selected="true"/);expect(html).toContain('AI 코치에게 보낼 말');
  shown.view='problems';html=renderToStaticMarkup(<AssistantPanel onClose={()=>{}}/>);
  expect(html).toMatch(/id="assistant-tab-problems"[^>]*aria-selected="true"/);expect(html).not.toContain('AI 코치에게 보낼 말');
 });
 it('lets the 훈련 tab page and the panel share one problem talk, each with its own field id',()=>{
  const page=renderToStaticMarkup(<ProblemCoach/>),panel=renderToStaticMarkup(<ProblemTalk compact/>);
  expect(page).toContain('AI 코치와 대화하기');expect(page).toContain('id="problem-input"');
  expect(panel).toContain('problem-layout-compact');expect(panel).toContain('id="problem-input-panel"');expect(panel).not.toContain('<h1');
 });
});
