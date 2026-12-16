/** A different shooting surface needs its own identity even when movement,
 * weapon and map calibration remain compatible. */
export const LEGACY_CHARACTER_GEOMETRY='classic-1';
export const PREVIOUS_FIELD_GEOMETRY='field-agent-1';
export const TAILORED_FIELD_GEOMETRY='field-agent-2';
/** field-agent-3 body with the clock-driven gait (replays up to 12.57). */
export const CLOCK_GAIT_FIELD_GEOMETRY='field-agent-3';
/** 12.58: same body, distance-driven directional gait in world axes (replays of 12.58). */
export const WORLD_GAIT_FIELD_GEOMETRY='field-agent-4';
/** 12.59: bots turn to face you (or their aim) and step relative to where they face (replays up to 13.05). */
export const FACING_FIELD_GEOMETRY='field-agent-5';
/** 13.06: defenders hold their weapon with both hands; the arm hit boxes follow the hold (replays up to 13.08). */
export const WEAPON_HOLD_FIELD_GEOMETRY='field-agent-6';
/** 13.09: same body; duel bots stop on the line where they last saw you and peek past the angle they hold. */
export const LINE_HOLD_FIELD_GEOMETRY='field-agent-7';
/** 13.09: same body; a duel bot that finds no one widens each peek until it clears the player's side (replays of 13.09). */
export const CLEARING_FIELD_GEOMETRY='field-agent-8';
/** 13.10: same body; a duel bot whose widest peek still finds no one moves its hold forward (replays of 13.10). */
export const PUSH_FIELD_GEOMETRY='field-agent-9';
/** 13.11: a headshot-precision target that falls comes back at a fresh spot in the lane; the left chest panel stands
 * off the undershirt (usesChestPanelRelief). */
export const FRESH_SPOTS_FIELD_GEOMETRY='field-agent-10';
/** 13.12: same body; a direction-change reaction is the head regained after losing it (usesTrackingReacquire). */
export const FIELD_CHARACTER_GEOMETRY='field-agent-11';
export type CharacterGeometryVersion=typeof LEGACY_CHARACTER_GEOMETRY|typeof PREVIOUS_FIELD_GEOMETRY|typeof TAILORED_FIELD_GEOMETRY|typeof CLOCK_GAIT_FIELD_GEOMETRY
 |typeof WORLD_GAIT_FIELD_GEOMETRY|typeof FACING_FIELD_GEOMETRY|typeof WEAPON_HOLD_FIELD_GEOMETRY|typeof LINE_HOLD_FIELD_GEOMETRY|typeof CLEARING_FIELD_GEOMETRY
 |typeof PUSH_FIELD_GEOMETRY|typeof FRESH_SPOTS_FIELD_GEOMETRY|typeof FIELD_CHARACTER_GEOMETRY;
/** Every version a replay header may name besides the legacy one. */
export const FIELD_GEOMETRY_VERSIONS:readonly CharacterGeometryVersion[]=[PREVIOUS_FIELD_GEOMETRY,TAILORED_FIELD_GEOMETRY,CLOCK_GAIT_FIELD_GEOMETRY,WORLD_GAIT_FIELD_GEOMETRY,FACING_FIELD_GEOMETRY,WEAPON_HOLD_FIELD_GEOMETRY,LINE_HOLD_FIELD_GEOMETRY,
 CLEARING_FIELD_GEOMETRY,PUSH_FIELD_GEOMETRY,FRESH_SPOTS_FIELD_GEOMETRY,FIELD_CHARACTER_GEOMETRY];
/** The field-agent-3 body (agent panels, proportions) is shared by 3 to 10. */
export function usesAgentBody(version:CharacterGeometryVersion){return version===CLOCK_GAIT_FIELD_GEOMETRY||usesDirectionalGait(version);}
export function usesDirectionalGait(version:CharacterGeometryVersion){return version===WORLD_GAIT_FIELD_GEOMETRY||usesBodyFacing(version);}
/** 12.59: the body turns (rate-limited) and the gait runs in its own axes. */
export function usesBodyFacing(version:CharacterGeometryVersion){return version===FACING_FIELD_GEOMETRY||usesWeaponHold(version);}
/** 13.06: defenders' arms reach their weapon (engine/targets/weaponHold.ts). */
export function usesWeaponHold(version:CharacterGeometryVersion){return version===WEAPON_HOLD_FIELD_GEOMETRY||usesLineHold(version);}
/** 13.09: a duel bot that lost sight of the player brakes to a stop on the line where it saw them,
 * and its first peek reaches past the angle it holds even from cover two metres away.
 * Up to field-agent-6 a narrow held angle was only crossed at speed and a short-peek style
 * could stop short of its own angle, so a duel could run without a round. */
export function usesLineHold(version:CharacterGeometryVersion){return version===LINE_HOLD_FIELD_GEOMETRY||usesClearingPeek(version);}
/** 13.09: in a duel, every peek that ends without sight or sound of the player reaches further out
 * (CLEAR_STEP, up to CLEAR_MAX) until the bot sees across the player's side. Up to field-agent-7 a
 * short-peek style never looked past its own cover, so a player who held still off its angle was
 * never found and the round never ended. */
export function usesClearingPeek(version:CharacterGeometryVersion){return version===CLEARING_FIELD_GEOMETRY||usesClearingPush(version);}
/** 13.10: in a duel, once peeks have reached CLEAR_MAX and a full peek still finds no one, the bot moves its hold
 * forward (CLEAR_PUSH_STEP, up to CLEAR_PUSH_MAX). In field-agent-8 a player who stood behind their own starting wall
 * was out of sight from every point of the bot's peek, and a 120 s duel ran without a round. */
export function usesClearingPush(version:CharacterGeometryVersion){return version===PUSH_FIELD_GEOMETRY||usesFreshPrecisionSpots(version);}
/** 13.11: in the headshot-precision mode a target that falls respawns at a fresh spot in the lane (PRECISION_RESPAWN in
 * Simulation), away from where it fell and from the other targets. Up to field-agent-9 each of the five targets came
 * back within 0.7 m of its own fixed spot (a median 1.1 degrees from where it fell), so the mode drilled five spots. */
export function usesFreshPrecisionSpots(version:CharacterGeometryVersion){return version===FRESH_SPOTS_FIELD_GEOMETRY||usesTrackingReacquire(version);}
/** 13.11 (audit M51): the agent torso's left chest panel lay in the undershirt panel's plane (z .471) while its mirror
 * stood .003 proud, so the undershirt's edge showed through it as a dashed line. From field-agent-10 both stand at .474.
 * Hit queries cast against these triangles, so earlier bodies keep the flush panel. */
export function usesChestPanelRelief(version:CharacterGeometryVersion){return version===FRESH_SPOTS_FIELD_GEOMETRY||usesTrackingReacquire(version);}
/** 13.11: releasing a short counter-strafe tap before the speed falls under the accuracy threshold continues the
 * braking episode (Braking.update). Up to field-agent-9 that release started a new 'neutral' episode, so taps of up
 * to ~85 ms failed the tap drills and the braking time was measured from the tap's release. */
export function usesTapReleaseBraking(version:CharacterGeometryVersion){return version===FRESH_SPOTS_FIELD_GEOMETRY||usesTrackingReacquire(version);}
/** 13.12 (C35): a target's direction change counts as a reaction only once the crosshair has left its head after the
 * change and comes back (or a shot hits it then). Up to field-agent-10 a head still under the crosshair at the change
 * counted at once, as a 0-8 ms 'reacquisition', and a crosshair that then slid off and back was not timed. */
export function usesTrackingReacquire(version:CharacterGeometryVersion){return version===FIELD_CHARACTER_GEOMETRY;}
/** 13.13 (C40): in a duel, a bot that has had to push its hold to find the player starts every later life with its peeks
 * at full width (CLEAR_PUSH_FROM), so the first fruitless peek already moves the hold, and a push walk that runs into a
 * wall hides where it stopped. Up to field-agent-10 every life widened from the style's peek again: a player behind
 * their own wall waited ~48 s per round in the 18 m arena. */
export function usesDuelPushMemory(version:CharacterGeometryVersion){return usesTrackingReacquire(version);}
/** 13.12 (C36): the key-release drill's success line names a release brake; up to field-agent-10 it read as a tap brake
 * ('톡브레이킹 헤드샷 성공') for every drill. The line is part of the replay checksum (TapDrill.last). */
export function usesReleaseBrakeWording(version:CharacterGeometryVersion){return usesTrackingReacquire(version);}
/** 13.11: the wide-swing drill needs a 1.5 m run and the repeat drill alternates sides (TapDrill). Up to field-agent-9
 * both scored exactly like any opposite-key brake. */
export function usesDistinctBrakingDrills(version:CharacterGeometryVersion){return version===FRESH_SPOTS_FIELD_GEOMETRY||usesTrackingReacquire(version);}

/** 13.06: a target outside its strafe span turns only while it heads away from its anchor.
 * Up to field-agent-5 the test was its velocity along its own direction, which stays true
 * after it turns back, so a target that overshot flipped every tick and stood still. */
export function usesSpanReturn(version:CharacterGeometryVersion){return usesWeaponHold(version);}
/** 13.06: 'long' and 'wide' moved identically (same span and timing) and 'strafe' nearly so.
 * From field-agent-6 a long strafe runs edge to edge and a wide swing goes farther out and holds
 * at the edge before swinging back; earlier replays keep the shared motion. */
export function usesDistinctStrafes(version:CharacterGeometryVersion){return usesWeaponHold(version);}

export function usesTailoredRig(version:CharacterGeometryVersion){
 return version===TAILORED_FIELD_GEOMETRY||usesAgentBody(version);
}
