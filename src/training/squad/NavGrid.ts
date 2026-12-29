import {NavGrid} from '@vwe/physics';
import type {TacticalLevel} from '../../engine/tactical/levels';
// VWE 11.1: the walking grid, its paths and their smoothing are VWE's. The game keeps one grid per level.
export {NavGrid,PathSmoother,NAV_STEP,roomOn} from '@vwe/physics';
const grids=new WeakMap<TacticalLevel,NavGrid>();
/** The one grid of a level. */
export function navGridFor(level:TacticalLevel):NavGrid{
  let grid=grids.get(level);if(!grid)grids.set(level,grid=new NavGrid(level.obstacles,level.bounds,level.spawn));
  return grid;
}
