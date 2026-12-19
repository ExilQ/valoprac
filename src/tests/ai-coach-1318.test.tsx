import {afterEach,beforeEach,describe,expect,it} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import {walk} from '@valoprac/ai-genui';
import {DEFAULT_SETTINGS} from '../config/settings';
import {Simulation} from '../engine/simulation/Simulation';
import {emptyInput,type SessionData} from '../engine/types';
import {coachSession,resetCoachForTests,type CoachCard as CoachCardData} from '../training/coach/aiCoach';
import {CoachCard} from '../ui/CoachCard';

// 13.18: the AI coach card is laid out as an OpenUI card (thesysdev/openui format) by the
// vendored valoprac-ai (resultsCardUI), read back with its OpenUI Lang reader and drawn by CoachCard.

const base=(()=>{const s=new Simulation('precision','rifleA',DEFAULT_SETTINGS);s.running=true;for(let i=0;i<60;i++)s.step(1/120,{...emptyInput(),fire:true});return s.snapshot();})();
function session(id:string,createdAt:number,heads:number,shots=80):SessionData{
  const s=structuredClone(base);s.id=id;s.createdAt=createdAt;s.shots=[];
  s.summary={...s.summary,shots,heads,headshotAccuracy:heads/shots*100,eliminations:20,firstShotHeadshot:40};return s;
}
const store=new Map<string,string>();
beforeEach(()=>{store.clear();resetCoachForTests();
  const value={getItem:(k:string)=>store.get(k)??null,setItem:(k:string,v:string)=>{store.set(k,v);},removeItem:(k:string)=>{store.delete(k);}};
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value});});
afterEach(()=>{Reflect.deleteProperty(globalThis,'localStorage');resetCoachForTests();});

const MODES=['precision','braking','spray','tracking','free'];

describe('13.18 AI coach OpenUI card',()=>{
  const history=[0,1,2,3,4].map(i=>session(`old-${i}`,1_000+i,24+i));

  it('builds a card from the same answer as the plain fields',()=>{
    const view=coachSession(session('new',2_000,52),history)!;
    const card=view.card!;
    expect(card.root.typeName).toBe('Report');
    expect(card.root.props.title).toBe(view.headline);
    const nodes=[...walk(card.root)];
    const stats=nodes.filter(n=>n.typeName==='Stat');
    expect(stats.map(n=>n.props.label)).toEqual(view.metrics.slice(0,4).map(m=>m.label));
    expect(nodes.some(n=>n.typeName==='CommandButton'||n.typeName==='AskButton')).toBe(false);
    for(const d of Object.values(card.drills))expect(MODES).toContain(d.mode);
  });

  it('turns a plateau into a bar and a drill that opens its training mode',()=>{
    const flat=Array.from({length:14},(_,i)=>session(`p-${i}`,1_000+i,20,80));
    const view=coachSession(session('p-new',2_000,20,80),flat)!;
    expect(view.outlook[0]?.state).toBe('plateau');
    const nodes=[...walk(view.card!.root)];
    expect(nodes.some(n=>n.typeName==='Bar'&&n.props.tone==='warn')).toBe(true);
    const drills=nodes.filter(n=>n.typeName==='Drill').map(n=>String(n.props.drillId));
    expect(drills.length).toBeGreaterThan(0);
    for(const id of drills)expect(view.card!.drills[id]).toBeDefined();
    const html=renderToStaticMarkup(<CoachCard card={view.card!} onDrill={()=>{}}/>);
    expect(html).toContain('이 모드로 연습');
    expect(html).toContain(view.card!.drills[drills[0]!]!.title);
    expect(html).toMatch(/class="coach-card-fill" style="width:\d+%"/);
    expect(html).toContain(view.headline.replace(/'/g,'&#x27;'));
  });

  it('draws text as text and leaves out what the results screen cannot act on',()=>{
    const el=(typeName:string,props:Record<string,unknown>)=>({type:'element' as const,typeName,props,partial:false});
    const card:CoachCardData={drills:{},root:el('Report',{title:'<b>제목</b>',children:[
      el('Text',{body:'<img src=x onerror=alert(1)>'}),
      el('Buttons',{items:[el('AskButton',{label:'물어보기',question:'왜?'})]}),
      el('Drill',{drillId:'not-a-drill',minutes:5,reason:'없는 드릴'}),
      el('Bar',{label:'막대',value:250,max:100,display:'넘침'}),
    ]})};
    const html=renderToStaticMarkup(<CoachCard card={card} onDrill={()=>{}}/>);
    expect(html).not.toContain('<img');expect(html).not.toContain('<b>');
    expect(html).toContain('&lt;img');
    expect(html).not.toContain('물어보기');expect(html).not.toContain('없는 드릴');
    expect(html).toContain('width:100%');
  });
});
