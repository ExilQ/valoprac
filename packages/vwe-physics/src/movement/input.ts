/** One tick of movement intent. forward/strafe are in [-1, 1] (fractions are
 * allowed for keys held part of a tick); yaw is passed to step() separately. */
export interface MoveInput {
 forward:number;strafe:number;walk:boolean;crouch:boolean;jump:boolean;
 /** Jump key presses since the previous tick (several presses in one tick count as spam). */
 jumpPresses?:number;
 /** Simulation time of the newest jump press; defaults to the tick time. */
 jumpRequestedAt?:number;
}
