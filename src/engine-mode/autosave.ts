import type {Scene} from '@vwe/physics';

export type SaveState='off'|'saving'|'saved'|'failed';
/** Writes the open map a moment after the last edit. What is already stored, or was just opened, is not written again. */
export class Autosave {
 private id='';private stored:Scene|null=null;private waiting:Scene|null=null;private timer:ReturnType<typeof setTimeout>|undefined;
 constructor(private write:(id:string,scene:Scene)=>Promise<unknown>,private report:(state:SaveState)=>void,private delay=700){}
 /** Another map is on the table; an edit of the last one that still waits is written first. One that came from outside is kept at once: it is stored nowhere yet. */
 open(id:string,scene:Scene,outside=false){this.flush();this.id=id;this.stored=outside?null:scene;this.report('off');if(outside)this.changed(scene);}
 /** Undoing back to an older version counts as an edit: the store holds the newer one. */
 changed(scene:Scene){
  if(!this.id||scene===(this.waiting??this.stored))return;
  clearTimeout(this.timer);this.waiting=scene;this.report('saving');this.timer=setTimeout(()=>this.flush(),this.delay);
 }
 flush(){
  clearTimeout(this.timer);const scene=this.waiting,id=this.id;if(!scene)return;
  this.waiting=null;this.stored=scene;const current=()=>this.id===id&&this.stored===scene&&!this.waiting;
  this.write(id,scene).then(()=>{if(current())this.report('saved');}).catch(()=>{if(!current())return;this.stored=null;this.report('failed');});
 }
}
