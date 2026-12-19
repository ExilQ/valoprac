import type {GraphicsPreset} from '../types';
/**
 * VWE 1 phase 2: dynamic resolution for the Low to Ultra presets, driven by
 * measured GPU time (design doc section 8).
 *
 * Minimum keeps its frame-interval controller (12.49). The other presets only
 * react to GPU time from timer queries, because a frame interval cannot tell a
 * slow GPU from a 60 Hz display. The budget is a share of the display's frame
 * interval, so a GPU that keeps up with the player's monitor is never scaled
 * down, whatever the monitor's refresh rate. Browsers without timer queries
 * keep full resolution on these presets, except Low (LOW_INTERVAL_FLOOR).
 */
// VWE 7.6: Low now starts at 90% scale instead of 80%, so its floor keeps the same lowest scale (.8 x .6 = .48).
export const GPU_RESOLUTION_FLOORS:Partial<Record<GraphicsPreset,number>>={low:.48/.9,medium:.7,high:.8,ultra:.85};
/**
 * VWE 7.6: Low on a browser without timer queries (it used to stay at a fixed
 * 80%) uses Minimum's frame-interval controller against a 60 fps budget, so
 * only a device that falls below about 50 fps scales down, and never below the
 * old 80% (a factor of .8/.9 on Low's 90%).
 */
export const LOW_INTERVAL_FLOOR=.8/.9;
/** Share of the frame interval the GPU may use before the resolution drops. */
export const GPU_BUDGET_SHARE=.85;

/**
 * The display's frame interval, estimated as the fastest one-second median of
 * animation-frame intervals seen so far. While the GPU is the bottleneck the
 * intervals grow, but the best median from before keeps the real refresh rate.
 */
export class RefreshEstimate {
  private readonly window=new Float64Array(256);private count=0;private elapsed=0;private best=Infinity;
  sample(intervalMs:number){
    if(!(intervalMs>0)||intervalMs>250)return;
    if(this.count<this.window.length)this.window[this.count++]=intervalMs;
    this.elapsed+=intervalMs;if(this.elapsed<1000)return;
    const sorted=this.window.subarray(0,this.count).sort();this.best=Math.min(this.best,sorted[sorted.length>>1]);
    this.count=0;this.elapsed=0;
  }
  /** Milliseconds per display frame; 60 Hz until the first second has been measured. */
  get ms(){return Number.isFinite(this.best)?this.best:1000/60;}
  reset(){this.count=0;this.elapsed=0;this.best=Infinity;}
}

/** GPU milliseconds a frame may take: a share of the display interval, or of the frame limit when that is slower. */
export function gpuBudgetMs(refreshMs:number,frameLimit:number){
  return Math.max(refreshMs,frameLimit>0?1000/frameLimit:0)*GPU_BUDGET_SHARE;
}
