/** Movement values from published VALORANT and Counter-Strike 2 data, as used
 * by the reference-v11 and braking-v12 rulesets. Sources and derivations are
 * in valoprac docs/VALORANT_REFERENCE_12.36.md. Changing a value changes the
 * simulation, so it needs a new ruleset. */
export const VALORANT_REFERENCE=Object.freeze({
  /** Patch 3.0 deadzone: at or below 27.5% of the weapon's run speed there is no movement penalty. */
  deadzone:.275,
  /** Riot stop timings (2020), dv/dt = -(friction*v + deceleration). Releasing the keys: */
  braking:Object.freeze({friction:5.7,deceleration:18.8}),
  /** Counter-strafing: */
  counterStrafe:Object.freeze({friction:4.1,deceleration:24.2}),
});
/** Counter-Strike 2 server defaults (1 game unit = 0.0254 m): sv_jump_impulse
 * 301.993 u/s, sv_air_max_wishspeed 30 u/s, sv_stopspeed 80 u/s, sv_stepsize 18 u. */
export const CS2_REFERENCE=Object.freeze({jumpImpulse:301.993378*.0254,airWishSpeedCap:30*.0254,groundStopSpeed:80*.0254,stepHeight:18*.0254});
/** braking-v12 crouch timing from the VALORANT 13.06 replay study: a full crouch
 * takes 0.275 s, an air crouch raises the feet 0.2 m and a crouched takeoff
 * jumps with 0.975 x the jump speed. */
export const CROUCH_REFERENCE=Object.freeze({crouchSeconds:.275,airCrouchTuck:.2,crouchedJumpScale:.975});
