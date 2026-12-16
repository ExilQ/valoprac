import {afterEach,describe,expect,it} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import {analyzeDuel,DUEL_MIN_GROUP,type DuelContact,type DuelRecord,type DuelRound} from '../training/duel/duel';
import {DuelHud,DuelReport} from '../ui/DuelReport';
import {setLocale,missingTranslations,clearMissingTranslations} from '../i18n/locale';

// C38: the duel analysis compared the win rate of peeked and held fights with one fight on a side, and in the
// English interface it was translated fragment by fragment into mixed text ("기Legs는 수비형", "3 no. 죽었습니다").
const contact=(round:number,o:Partial<DuelContact>):DuelContact=>({round,start:0,end:1,initiator:'bot',playerSpeed:0,botSpeed:0,distance:22,
  errorYaw:9,errorPitch:3.5,error:10,firstShotDelay:.6,firstShot:'miss',firstShotMoving:false,botFirstShotDelay:.4,shots:12,hits:2,heads:0,
  movingShots:5,maxBurst:9,lateShots:7,lateHits:0,reloading:false,...o});
const round=(index:number,o:Partial<DuelRound>):DuelRound=>({index,start:0,end:2,result:'loss',damageTaken:100,shots:12,hits:2,heads:0,contacts:1,
  firstShooter:'player',endSpeed:3,endReloading:true,endWithoutShooting:true,timeToKill:null,style:null,...o});
/** Six rounds, the listed ones peeked by the player; the rest held. Wins as given. */
const record=(peeked:number[],wins:number[]):DuelRecord=>{
  const rounds=[0,1,2,3,4,5].map(i=>round(i,{result:wins.includes(i)?'win':'loss'}));
  return {version:1,weapon:'rifleA',rounds,contacts:rounds.map(x=>contact(x.index,{initiator:peeked.includes(x.index)?'player':'bot'})),duration:60};
};
const clean=():DuelRecord=>{
  const rounds=[0,1,2,3,4,5,6].map(i=>round(i,{result:'win',endSpeed:0,endReloading:false,endWithoutShooting:false,timeToKill:.5}));
  return {version:1,weapon:'rifleA',rounds,duration:60,contacts:rounds.map((x,i)=>contact(x.index,{initiator:i%2?'player':'bot',error:2,errorYaw:1,
    errorPitch:.5,firstShotDelay:.25,firstShot:'head',shots:6,hits:5,heads:3,movingShots:0,maxBurst:2,lateShots:8,lateHits:4}))};
};
const hangul=/[가-힣]/;

afterEach(async()=>{await setLocale('ko');clearMissingTranslations();});
describe('duel analysis (C38)',()=>{
  it('compares peeking and holding only with enough fights on each side',()=>{
    // One lost peek against five holds, three of them won: 0 % against 60 % from a single peek.
    const one=analyzeDuel(record([0],[1,2,3]));
    expect(one.metrics.peeks).toBe(1);expect(one.metrics.holds).toBe(5);
    expect(one.problems.find(p=>p.id==='peek'||p.id==='hold')).toBeUndefined();
    // Two lost peeks against four holds, three won: the comparison stands and shows both counts.
    const two=analyzeDuel(record([0,4],[1,2,3]));
    expect(two.metrics.peeks).toBe(DUEL_MIN_GROUP);
    const peek=two.problems.find(p=>p.id==='peek')!;
    expect(peek.title).toBe('먼저 피킹할 때 자주 짐');expect(peek.evidence).toContain('(2회)');expect(peek.evidence).toContain('(4회)');
  });
  it('counts the rounds shot first before calling the follow-up a problem',()=>{
    // The player shot first in one round and lost it; the other rounds had no first shot.
    const r=record([0,4],[]);r.rounds=r.rounds.map((x,i)=>({...x,firstShooter:i===0?'player':null}));
    const a=analyzeDuel(r);
    expect(a.metrics.firstShooterRounds).toBe(1);expect(a.metrics.firstShooterShare).toBe(1);
    expect(a.problems.find(p=>p.id==='followup')).toBeUndefined();
  });
  it('keeps the Korean analysis by default',()=>{
    const a=analyzeDuel(record([0,4],[1,2,3]));
    expect([...a.traits,...a.problems.flatMap(p=>[p.title,p.evidence,p.advice,p.drill?.label??''])].join(' ')).toMatch(hangul);
    expect(a.problems.find(p=>p.id==='reload')!.evidence).toBe('장전하다 3번 죽었습니다.');
  });
  it('writes every line in English and leaves no Korean in the English report',async()=>{
    await setLocale('en');clearMissingTranslations();
    const records=[record([0,4],[1,2,3]),clean(),{...record([0],[1]),rounds:record([0],[1]).rounds.slice(0,2)}];
    for(const r of records){
      const a=analyzeDuel(r,'en');
      for(const line of [...a.traits,...a.strengths,...a.problems].flatMap(i=>typeof i==='string'?[i]:[i.title,i.evidence,i.advice,i.drill?.label??'']))
        expect(line).not.toMatch(hangul);
    }
    const reload=analyzeDuel(records[0],'en').problems.find(p=>p.id==='reload')!;
    expect(reload.evidence).toBe('You died while reloading 3 times.');
    const html=[...records.map(r=>renderToStaticMarkup(<DuelReport record={r}/>)),
      renderToStaticMarkup(<DuelHud live={{round:3,wins:1,losses:1,between:true,lastResult:'win',resumeIn:1.2}}/>),
      renderToStaticMarkup(<DuelHud live={{round:3,wins:1,losses:1,between:false,lastResult:null,resumeIn:0}}/>)].join('\n');
    expect(missingTranslations()).toEqual([]);
    expect(html).not.toMatch(hangul);
    expect(html).toContain('3 W 3 L · 50% win rate');expect(html).toContain('Only 2 rounds recorded');
    expect(html).toContain('Round won · next round in 1.2 s');expect(html).toContain('Round 3');expect(html).toContain('aria-label="Duel score"');
  });
});
