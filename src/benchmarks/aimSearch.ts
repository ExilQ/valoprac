import {gpPredict,proposeSensitivity,type Observation} from '../aim/optimizer';
import {random,mean,sd,ci} from '../aim/math';
export function benchmarkAimSearch(seeds=24,budget=12){const methods=['grid','random','coarse','local','bayesian'] as const,cases=['single-peak','flat','two-peaks','task-tradeoff'] as const,result:Record<string,{regret:number[];heldout:number[];ms:number[];observations:number[]}>={};
 const truth=(x:number,kind:number)=>kind===0?.5+.35*Math.exp(-1*((Math.log(x)-Math.log(1.07))/.095)**2):kind===1?.7:kind===2?.5+.26*Math.exp(-1*((x-.91)/.04)**2)+.33*Math.exp(-1*((x-1.12)/.035)**2):.5+.2*Math.exp(-1*((x-.94)/.085)**2)+.2*Math.exp(-1*((x-1.08)/.095)**2);
 for(let kind=0;kind<cases.length;kind++)for(let seed=1;seed<=seeds;seed++)for(const method of methods){const start=performance.now(),rng=random(seed*1009+kind*7),observations:Observation[]=[];
   for(let i=0;i<budget;i++){let x=i<3?[.8,1,1.2][i]:method==='grid'?.8+.4*(i-3)/(budget-4):method==='random'?.8+.4*rng():method==='local'?Math.max(.8,Math.min(1.2,observations.reduce((b,o)=>o.y>b.y?o:b).x+(i%2?1:-1)*.04/(1+Math.floor((i-3)/2)))):proposeSensitivity(observations,1,.2,method==='bayesian'?'bayesian':'coarse')??(.8+.4*rng());
   const noise=(rng()+rng()+rng()-1.5)*.045;
   observations.push({x,y:truth(x,kind)+noise,variance:.002});}
  const selected=observations.reduce((b,o)=>o.y>b.y?o:b).x,optimum=Math.max(...Array.from({length:401},(_,i)=>truth(.8+i*.001,kind))),key=method,r=result[key]??{regret:[],heldout:[],ms:[],observations:[]};
  r.regret.push(Math.max(0,optimum-truth(selected,kind)));
  r.heldout.push((truth(selected,kind)+truth(Math.max(.8,Math.min(1.2,selected+.025)),kind))/2);
  r.ms.push(performance.now()-start);
  r.observations.push(observations.length);
  result[key]=r;}
 return {schema:1,benchmark:'synthetic-sensitivity-search',humanParticipants:0,humanEffectivenessVerified:false,seeds,cases,budget,runs:seeds*cases.length,defaultMethod:'coarse',methods:methods.map(method=>({method,meanRegret:mean(result[method].regret),regretSD:sd(result[method].regret),regretInterval:ci(result[method].regret),heldoutMean:mean(result[method].heldout),meanComputeMs:mean(result[method].ms),observationsPerRun:[...new Set(result[method].observations)]})),gpPriorExample:gpPredict([],1)};
}
