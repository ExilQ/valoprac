import {useEffect,useRef} from 'react';
import type {Runtime} from '../engine/Runtime';
import {damageDirection,splitVitals,LOW_HEALTH,type DamageEvent} from '../engine/combat/vitals';
import './damageOverlay.css';

/** Seconds each effect stays on screen. */
export const DAMAGE_EFFECT={indicator:1.4,flash:.45,shieldBreak:.5} as const;
/** Edge-flash strength for one hit (0–1): bigger hits and head hits flash harder. */
export function flashStrength(e:Pick<DamageEvent,'damage'|'head'|'lethal'>){return e.lethal?1:Math.min(1,.28+e.damage/70+(e.head?.25:0));}

type Active={event:DamageEvent;at:number;node:HTMLSpanElement};

/**
 * 12.56 damage taken, VALORANT style: a red arc around the crosshair points
 * at the shooter and follows your turning, the screen edge flashes red (harder
 * for head and large hits), a shield break flashes pale blue, and low health
 * keeps a slow red pulse at the edges. Purely visual: nothing moves the camera.
 */
export function DamageOverlay({runtime,health}:{runtime:Pick<Runtime,'damage'|'simulation'>|null;health:number|undefined}){
  const ring=useRef<HTMLDivElement>(null),flash=useRef<HTMLDivElement>(null),shield=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if(!runtime)return;
    const active:Active[]=[];let frame=0,flashAt=-1e9,flashLevel=0,shieldAt=-1e9;
    const reduced=typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches;
    const draw=()=>{
      frame=0;const now=performance.now()/1000,s=runtime.simulation,m=s.movement,eye={x:m.position.x,y:m.position.y+m.eyeHeight,z:m.position.z};
      for(let i=active.length-1;i>=0;i--){const a=active[i],age=now-a.at;
        if(age>=DAMAGE_EFFECT.indicator){a.node.remove();active.splice(i,1);continue;}
        const fade=age<.08?1:1-(age-.08)/(DAMAGE_EFFECT.indicator-.08);
        a.node.style.transform=`rotate(${damageDirection(a.event.origin,eye,s.viewYaw)}rad)`;a.node.style.opacity=String(Math.max(0,fade));}
      const f=Math.max(0,1-(now-flashAt)/DAMAGE_EFFECT.flash)*flashLevel*(reduced?.5:1);
      if(flash.current)flash.current.style.opacity=f.toFixed(3);
      const b=Math.max(0,1-(now-shieldAt)/DAMAGE_EFFECT.shieldBreak)*(reduced?.5:1);
      if(shield.current)shield.current.style.opacity=b.toFixed(3);
      if(active.length||f>0||b>0)frame=requestAnimationFrame(draw);
    };
    const off=runtime.damage.subscribe(event=>{
      const host=ring.current;if(!host)return;const now=performance.now()/1000;
      // Repeated hits from the same direction refresh one arc instead of stacking.
      const same=active.find(a=>Math.hypot(a.event.origin.x-event.origin.x,a.event.origin.z-event.origin.z)<1.5);
      if(same){same.event=event;same.at=now;same.node.dataset.head=String(event.head);}
      else{const node=document.createElement('span');
        node.className='damage-indicator';
        node.dataset.head=String(event.head);
        node.setAttribute('aria-hidden','true');
        host.append(node);
        active.push({event,at:now,node});}
      flashLevel=Math.max(flashStrength(event),now-flashAt<DAMAGE_EFFECT.flash?flashLevel*(1-(now-flashAt)/DAMAGE_EFFECT.flash):0);flashAt=now;
      if(event.shieldBroken)shieldAt=now;
      if(!frame)frame=requestAnimationFrame(draw);
    });
    return()=>{off();if(frame)cancelAnimationFrame(frame);for(const a of active)a.node.remove();};
  },[runtime]);
  const low=typeof health==='number'&&health>0&&splitVitals(health).health<=LOW_HEALTH;
  return <div className="damage-overlay" aria-hidden="true">
    <div ref={flash} className="damage-flash"/>
    <div ref={shield} className="shield-break-flash"/>
    {low&&<div className="low-health-vignette"/>}
    <div ref={ring} className="damage-ring"/>
  </div>;
}
