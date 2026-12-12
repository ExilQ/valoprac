import {readFileSync,readdirSync} from 'node:fs';
import {describe,expect,it} from 'vitest';
import {SITE_INTRO_ID,revealTargetedIntro} from '../ui/SearchIntroduction';

const read=(path:string)=>readFileSync(new URL('../../'+path,import.meta.url),'utf8');

describe('links to the home introduction',()=>{
 it('open the collapsed guide and scroll to the heading only for its hash',()=>{
  const details={open:false},scrolls:unknown[]=[];
  const heading={closest:()=>details,scrollIntoView:(o?:unknown)=>{scrolls.push(o);}};
  expect(revealTargetedIntro(heading,'')).toBe(false);
  expect(revealTargetedIntro(heading,'#other')).toBe(false);
  expect(details.open).toBe(false);
  expect(revealTargetedIntro(heading,'#'+SITE_INTRO_ID)).toBe(true);
  expect(details.open).toBe(true);expect(scrolls).toHaveLength(1);
 });
});

describe('fragment links in the static guides',()=>{
 // SPA pages route by hash; these are the fragments each one actually handles.
 const aimTabs=read('src/aim/ui/AimDashboard.tsx').match(/const TABS=\{([^}]*)\}/)![1].match(/(\w+):/g)!.map(k=>k.slice(0,-1));
 const toolTabs=[...read('src/ui/TrainingPlatform.tsx').matchAll(/location\.hash==='#(\w+)'/g)].map(m=>m[1]);
 const handled:Record<string,string[]>={'/':[SITE_INTRO_ID],'/aim.html':aimTabs,'/tools.html':toolTabs};
 it('point at a fragment the target page renders or routes',()=>{
  expect(aimTabs).toContain('explore');expect(toolTabs).toContain('drills');
  const broken:string[]=[];
  for(const name of readdirSync(new URL('../../public',import.meta.url)).filter(f=>f.endsWith('.html'))){
   const html=read('public/'+name);
   for(const [,page,fragment] of html.matchAll(/href="(\/[^"#?]*)#([^"]+)"/g)){
    if(handled[page]){if(!handled[page].includes(fragment))broken.push(`${name} → ${page}#${fragment}`);continue;}
    const target=page.endsWith('.html')?read('public'+page):'';
    if(!target.includes(`id="${fragment}"`))broken.push(`${name} → ${page}#${fragment}`);
   }
  }
  expect(broken).toEqual([]);
 });
});
