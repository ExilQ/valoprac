/**
 * VWE 6.6: the order of one game tick.
 *
 * A fixed tick runs the same phases in the same order every time:
 * round gate, aim, movement, settling, targets, combat, weapons, then the
 * edge-triggered inputs are cleared and the run checks whether it is over.
 * Game modes, scenarios and bots stay in the host; VWE owns the order.
 *
 * The host keeps `ticks` and `time` as its own fields, so replays that
 * serialize the host see exactly the same state as before.
 */
export interface TickHost<I>{
 running:boolean;completed:boolean;ticks:number;time:number;
 /** Round and match gates. Returns the input the rest of the tick uses. */
 tickGate(input:I):I;
 tickAim(dt:number,input:I):void;
 tickMovement(dt:number,input:I):void;
 /** Work that settles after movement, before targets move. */
 tickSettle(dt:number):void;
 tickTargets(dt:number):void;
 /** Returns true when combat ended this tick early (for example a round ended). */
 tickCombat(dt:number):boolean;
 tickWeapons(dt:number,input:I):void;
 /** Runs after edge inputs are cleared. */
 tickAfter(dt:number):void;
 /** True once the run has reached its end condition. */
 tickFinished():boolean;
 tickFinish():void;
}

/** Inputs that count presses within one tick and must not carry into the next. */
export interface EdgeInput{jump?:boolean;jumpPresses?:number;reload?:boolean;firePresses?:number;scopePresses?:number;zoomPresses?:number;}

/** Clears the presses a tick has consumed. */
export function clearEdgeInput(input:EdgeInput){
 input.jump=false;input.jumpPresses=0;input.reload=false;input.firePresses=0;input.scopePresses=0;input.zoomPresses=0;
}

/** Runs one fixed tick on the host. Time is ticks*dt, never a running sum. */
export function stepTick<I extends EdgeInput>(host:TickHost<I>,dt:number,input:I){
 if(!host.running||host.completed)return;
 host.ticks++;host.time=host.ticks*dt;
 input=host.tickGate(input);
 host.tickAim(dt,input);
 host.tickMovement(dt,input);
 host.tickSettle(dt);
 host.tickTargets(dt);
 if(host.tickCombat(dt))return;
 host.tickWeapons(dt,input);
 clearEdgeInput(input);
 host.tickAfter(dt);
 if(host.tickFinished()){host.completed=true;host.running=false;host.tickFinish();}
}
