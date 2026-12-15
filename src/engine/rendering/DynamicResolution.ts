/**
 * 12.49 dynamic resolution for the Minimum preset. Presentation only: it
 * scales the drawing buffer, never the simulation, input or hit tests.
 *
 * Frame intervals are averaged over half-second windows. A window slower than
 * the frame budget by 20% lowers the factor by 15% (to the floor); two windows
 * in a row inside the budget raise it by 8% (back to 1). Changes are at least
 * one second apart so the buffer is not reallocated every frame.
 * See docs/GRAPHICS_MINIMUM_12.49.md.
 */
export interface DynamicResolutionOptions {
 /** Lowest factor applied to the user's render scale. */
 floor:number;
 /** Frame budget in milliseconds (1000 / target frame rate). */
 budgetMs:number;
}
export const DYNAMIC_RESOLUTION={floor:.6,window:.5,cooldown:1,slow:1.2,fast:1.05,down:.85,up:1.08,ignoreAboveMs:250} as const;

export class DynamicResolution {
 factor=1;
 private sum=0;private count=0;private elapsed=0;private sinceChange=Infinity;private fastWindows=0;
 constructor(private options:DynamicResolutionOptions){}
 configure(options:DynamicResolutionOptions){this.options=options;this.factor=Math.max(this.factor,options.floor);}
 /** VWE 1 phase 2: the GPU budget follows the display's measured refresh, so it can change while running. */
 setBudget(budgetMs:number){if(budgetMs>0)this.options={...this.options,budgetMs};}
 reset(){this.factor=1;this.sum=0;this.count=0;this.elapsed=0;this.sinceChange=Infinity;this.fastWindows=0;}
 /** Record one presented frame. Returns true when the factor changed. */
 sample(intervalMs:number):boolean{
  // Pauses, tab switches and still-screen gaps are not render cost.
  if(!(intervalMs>0)||intervalMs>DYNAMIC_RESOLUTION.ignoreAboveMs)return false;
  const D=DYNAMIC_RESOLUTION;this.sum+=intervalMs;this.count++;this.elapsed+=intervalMs/1000;this.sinceChange+=intervalMs/1000;
  if(this.elapsed<D.window)return false;
  const average=this.sum/this.count;this.sum=0;this.count=0;this.elapsed=0;
  if(this.sinceChange<D.cooldown)return false;
  const before=this.factor,budget=this.options.budgetMs;
  if(average>budget*D.slow){this.fastWindows=0;this.factor=Math.max(this.options.floor,this.factor*D.down);}
  else if(average<=budget*D.fast){if(++this.fastWindows>=2&&this.factor<1){this.fastWindows=0;this.factor=Math.min(1,this.factor*D.up);}}
  else this.fastWindows=0;
  if(Math.abs(this.factor-before)<1e-9)return false;
  this.sinceChange=0;return true;
 }
}
