/** Ticks run per advance() by default. A long hitch (a tab switch, a GC pause,
 * a slow first frame) is spread over several frames instead of stalling one;
 * at 120 Hz eight ticks are 67 ms of simulation per frame. */
export const DEFAULT_MAX_TICKS_PER_FRAME=8;
export interface FixedStepperOptions {
 /** Debt above this many seconds is dropped and counted in droppedSeconds.
  * Infinity (the default) never drops time. */
 maxDebtSeconds?:number;
}
/**
 * Fixed-rate simulation clock. Elapsed wall time accrues as debt and is paid in
 * whole ticks of 1/rate seconds, so the simulation never depends on the frame
 * rate. At most maxTicksPerFrame ticks run per advance(); the rest of the debt
 * stays for the next frames, so by default no elapsed time is lost. Pass 120
 * to match valoprac's FixedClock, which pays a whole second in one frame.
 */
export class FixedStepper {
 readonly dt:number;readonly maxDebtSeconds:number;accumulator=0;ticks=0;deferredTicks=0;droppedSeconds=0;
 constructor(readonly rate=120,readonly maxTicksPerFrame=DEFAULT_MAX_TICKS_PER_FRAME,options:FixedStepperOptions={}){
  if(!(rate>0)||!Number.isFinite(rate))throw new RangeError('rate must be a positive number');
  if(!Number.isInteger(maxTicksPerFrame)||maxTicksPerFrame<1)throw new RangeError('maxTicksPerFrame must be a positive integer');
  const maxDebt=options.maxDebtSeconds??Infinity;
  if(!(maxDebt>0))throw new RangeError('maxDebtSeconds must be positive');
  this.dt=1/rate;this.maxDebtSeconds=maxDebt;
 }
 /** Adds elapsed seconds and runs due ticks. Returns the interpolation factor
  * (0..1) between the last two ticks for rendering. */
 advance(elapsed:number,step:(dt:number)=>void):number{
  const dt=this.dt;
  // A malformed timing sample must not poison the debt; earlier debt is kept.
  this.accumulator+=Number.isFinite(elapsed)?Math.max(0,elapsed):0;let count=0;
  if(this.accumulator>this.maxDebtSeconds){this.droppedSeconds+=this.accumulator-this.maxDebtSeconds;this.accumulator=this.maxDebtSeconds;}
  while(this.accumulator+1e-10>=dt&&count<this.maxTicksPerFrame){step(dt);this.accumulator-=dt;this.ticks++;count++;}
  if(this.accumulator<0)this.accumulator=0;
  this.deferredTicks=Math.floor(this.accumulator/dt);
  return Math.min(1,this.accumulator/dt);
 }
 reset(){this.accumulator=0;this.ticks=0;this.deferredTicks=0;this.droppedSeconds=0;}
}
