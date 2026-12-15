/**
 * VWE 1 phase 2: frame pacing with a GPU fence (design doc section 6).
 *
 * A browser may queue two or three frames of GPU work. When the GPU falls
 * behind, every queued frame adds a frame of delay between the mouse and the
 * screen. After each drawn frame the pacer places a fence. If that fence has
 * not passed by the next animation frame, the GPU is still busy with the
 * previous frame, so this frame only runs the simulation and does not draw.
 * The frame that is drawn next is then built from the newest input.
 *
 * At most `maxSkips` frames in a row are skipped, so a browser that reports
 * fences late can never stop the picture. Skipped frames submit nothing, so
 * shot registration keeps using the last frame that reached the screen.
 */
type FenceContext=Pick<WebGL2RenderingContext,'fenceSync'|'clientWaitSync'|'deleteSync'|'flush'|'SYNC_GPU_COMMANDS_COMPLETE'
  |'ALREADY_SIGNALED'|'CONDITION_SATISFIED'|'WAIT_FAILED'>;

export class FramePacer {
  /** Frames skipped since the last reset. */
  skipped=0;
  private fence:WebGLSync|null=null;private consecutive=0;
  constructor(private readonly gl:FenceContext|null,private readonly maxSkips=1){}
  get supported(){return !!this.gl;}
  /** True when the GPU is still working on the previous frame and this frame should not draw. */
  blocked():boolean{
    const gl=this.gl,fence=this.fence;if(!gl||!fence)return false;
    const status=gl.clientWaitSync(fence,0,0);
    if(status===gl.ALREADY_SIGNALED||status===gl.CONDITION_SATISFIED||status===gl.WAIT_FAILED||this.consecutive>=this.maxSkips){
      this.release();this.consecutive=0;return false;}
    this.consecutive++;this.skipped++;return true;
  }
  /** Call right after a frame's draw calls were issued. */
  submitted(){const gl=this.gl;if(!gl)return;this.release();
    this.fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);gl.flush();}
  reset(){this.release();this.consecutive=0;this.skipped=0;}
  dispose(){this.release();}
  private release(){if(this.fence&&this.gl)this.gl.deleteSync(this.fence);this.fence=null;}
}
