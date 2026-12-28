import {Vector3} from 'three';
import {describe,expect,it} from 'vitest';
import {PEEK_KINDS,readCoachSession,readFight,readSession,type HoldSample} from '@valoprac/ai';
import {DEFAULT_SETTINGS} from '../config/settings';
import {Simulation} from '../engine/simulation/Simulation';
import {emptyInput,type Mode,type SessionData} from '../engine/types';
import type {DuelContact,DuelRecord,DuelRound} from '../training/duel/duel';
import type {HoldRecord,HoldRound} from '../training/hold/holdTypes';
import {coachable} from '../training/coach/aiCoach';
import {fightsOf} from '../training/coach/coachBots';

// 13.50: the AI reads what this site hands it through its data contract 1, which names every field it had
// to leave out. These records come from the real simulation, and the fight records from this site's own
// types, so a change to either that the AI cannot read fails here rather than reaching the coach as a blank.

/** A session of `mode` where the player aims at a head and shoots, strafing and stopping in braking. */
function played(mode:Mode,seconds=30):SessionData{
  const sim=new Simulation(mode,'rifleA',{...structuredClone(DEFAULT_SETTINGS),behavior:'stationary',seed:11});sim.running=true;
  const head=new Vector3();
  for(let i=0;i<120*seconds;i++){
    const input=emptyInput(),t=sim.targets.find(x=>x.active);
    if(t){const m=sim.movement;t.headPosition(head);
      const d=head.clone().sub(new Vector3(m.position.x,m.position.y+m.eyeHeight,m.position.z));
      sim.yaw=Math.atan2(-d.x,-d.z);sim.pitch=Math.atan2(d.y,Math.hypot(d.x,d.z));}
    if(mode==='braking'){const phase=i%120;input.strafe=phase<60?(Math.floor(i/120)%2?1:-1):0;input.fire=phase===70;}
    else if(mode==='spray')input.fire=i%240<60;
    else if(mode==='tracking')input.fire=true;
    else input.fire=i%90===0;
    sim.step(1/120,input);
  }
  const s=sim.snapshot();s.id=`contract-${mode}`;return s;
}

describe('13.50 the AI reads this site\'s sessions through data contract 1',()=>{
  it.each(['precision','braking','spray','tracking','free'] as const)('reads a %s session with nothing left out',mode=>{
    const session=played(mode);
    const {value,issues}=readSession(session);
    expect(issues).toEqual([]);
    expect(value).toMatchObject({id:session.id,mode,weapon:'rifleA'});
    expect(value!.summary.shots).toBe(session.summary.shots);
    if(coachable(session)){const coach=readCoachSession(session);expect(coach.issues).toEqual([]);expect(coach.value?.id).toBe(session.id);}
  });
  it('reads the drill a coach session was started from',()=>{
    const session={...played('precision',5),sessionOptions:{coach:{drill:'headshot-static'}}} as unknown as SessionData;
    expect(readCoachSession(session).value?.drillId).toBe('headshot-static');
  });
});

describe('13.50 rounds against bots are fights of contract 1, against this site\'s own bot',()=>{
  const base=played('free',2);
  const contact:DuelContact={round:0,start:1,end:2,initiator:'player',playerSpeed:3.2,botSpeed:0,distance:12,errorYaw:2,errorPitch:-1,error:2.2,
    firstShotDelay:.31,firstShot:'body',firstShotMoving:true,botFirstShotDelay:.24,shots:7,hits:3,heads:0,movingShots:5,maxBurst:4,lateShots:1,lateHits:0,reloading:false};
  const round:DuelRound={index:0,start:0,end:3,result:'loss',damageTaken:150,shots:7,hits:3,heads:0,contacts:1,firstShooter:'bot',
    endSpeed:0,endReloading:false,endWithoutShooting:false,timeToKill:null,style:null};
  const duel:DuelRecord={version:1,weapon:'rifleA',rounds:[round,{...round,index:1,result:'win',shots:0,hits:0}],contacts:[contact],duration:6};
  const sample:HoldSample={outcome:'win',kind:PEEK_KINDS[0]!,held:{gap:.1,height:-.05},head:[[0,.1],[.1,.3]],shot:{after:.28,head:true,speed:.2},early:0,sweep:.4};
  const holdRound:HoldRound={index:0,start:0,end:2,result:'win',angle:'edge',side:1,wait:1,damageTaken:0,sample};
  const hold:HoldRecord={version:1,weapon:'rifleA',arena:'hold-mid',rounds:[holdRound,{...holdRound,index:1,result:'draw',sample:{...sample,outcome:'draw',shot:null,held:null}}]};
  const session:SessionData={...base,settings:{...base.settings,defenderSkill:'expert'},duel,hold};

  it('reads every round with nothing left out, naming the site\'s bot and its level',()=>{
    const fights=fightsOf(session);
    expect(fights).toHaveLength(4);
    for(const fight of fights){const {value,issues}=readFight(fight);expect(issues).toEqual([]);
      expect(value?.opponent).toEqual({engine:'site-defender',skill:'expert',difficulty:.9});}
  });
  it('counts the moving shots of a 1:1 round instead of making up their speeds',()=>{
    const loss=fightsOf(session).find(f=>f.outcome==='loss')!;
    expect(loss.detail).toMatchObject({playerShots:7,movingShots:5,playerFirstShotAt:.31,botFirstShotAt:.24,firstShot:'body'});
    expect(loss.detail).not.toHaveProperty('shotSpeeds');
  });
  it('reads no fight from a match against another person',()=>{
    expect(fightsOf({...session,versus:{} as SessionData['versus']})).toEqual([]);
  });
});
