import type {Settings} from '../../engine/types';

/** Difficulty of the four fixed skills, on the scale of the automatic one. */
export const SKILL_LEVEL:Readonly<Record<Settings['defenderSkill'],number>>={beginner:0,normal:1/3,advanced:2/3,expert:1};
