/** A different shooting surface needs its own identity even when movement,
 * weapon and map calibration remain compatible. */
export const LEGACY_CHARACTER_GEOMETRY='classic-1';
export const PREVIOUS_FIELD_GEOMETRY='field-agent-1';
export const TAILORED_FIELD_GEOMETRY='field-agent-2';
/** field-agent-3 body with the clock-driven gait (replays up to 12.57). */
export const CLOCK_GAIT_FIELD_GEOMETRY='field-agent-3';
/** 12.58: same body, distance-driven directional gait in world axes (replays of 12.58). */
export const WORLD_GAIT_FIELD_GEOMETRY='field-agent-4';
/** 12.59: bots turn to face you (or their aim) and step relative to where they face. */
export const FIELD_CHARACTER_GEOMETRY='field-agent-5';
export type CharacterGeometryVersion=typeof LEGACY_CHARACTER_GEOMETRY|typeof PREVIOUS_FIELD_GEOMETRY|typeof TAILORED_FIELD_GEOMETRY|typeof CLOCK_GAIT_FIELD_GEOMETRY|typeof WORLD_GAIT_FIELD_GEOMETRY|typeof FIELD_CHARACTER_GEOMETRY;
/** Every version a replay header may name besides the legacy one. */
export const FIELD_GEOMETRY_VERSIONS:readonly CharacterGeometryVersion[]=[PREVIOUS_FIELD_GEOMETRY,TAILORED_FIELD_GEOMETRY,CLOCK_GAIT_FIELD_GEOMETRY,WORLD_GAIT_FIELD_GEOMETRY,FIELD_CHARACTER_GEOMETRY];
/** The field-agent-3 body (agent panels, proportions) is shared by 3, 4 and 5. */
export function usesAgentBody(version:CharacterGeometryVersion){return version===CLOCK_GAIT_FIELD_GEOMETRY||version===WORLD_GAIT_FIELD_GEOMETRY||version===FIELD_CHARACTER_GEOMETRY;}
export function usesDirectionalGait(version:CharacterGeometryVersion){return version===WORLD_GAIT_FIELD_GEOMETRY||version===FIELD_CHARACTER_GEOMETRY;}
/** 12.59: the body turns (rate-limited) and the gait runs in its own axes. */
export function usesBodyFacing(version:CharacterGeometryVersion){return version===FIELD_CHARACTER_GEOMETRY;}

export function usesTailoredRig(version:CharacterGeometryVersion){
 return version===TAILORED_FIELD_GEOMETRY||usesAgentBody(version);
}
