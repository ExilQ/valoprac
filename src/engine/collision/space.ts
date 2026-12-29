import {visibleBetween as engineVisibleBetween,type Obstacle} from '@vwe/physics';
import type {Vec3} from '../types';
import {LEGACY_SIMULATION_RULES,worldRulesFor,type SimulationRulesId} from '../simulation/rules';
export {standingSpace} from '@vwe/physics';
/** Sight between two points under valoprac's rule names. */
export const visibleBetween=(obstacles:readonly Obstacle[],a:Vec3,b:Vec3,rules:SimulationRulesId=LEGACY_SIMULATION_RULES)=>engineVisibleBetween(obstacles,a,b,worldRulesFor(rules));
