import { vec3, type Vec3 } from '../shared/math.ts';
import type { SeededRandom } from '../shared/rng.ts';
import type { ArenaMap, Wall } from './arena.ts';

/** Angles for practising the hold: the player waits, a bot comes out of cover at the far end. */
export type HoldLayoutId = 'edge' | 'both' | 'door';
export const HOLD_LAYOUTS: readonly HoldLayoutId[] = ['edge', 'both', 'door'];
export const HOLD_DISTANCES = [8, 12, 18] as const;

export interface HoldLayout {
  id: HoldLayoutId;
  map: ArenaMap;
  /** m from the player to the near face of the cover. */
  distance: number;
  player: Vec3;
  bot: Vec3;
  peekTo: Vec3;
  /** The edge the bot comes round: its x, and which way (+1 = toward +x) it steps out into the open. */
  edge: { x: number; side: 1 | -1 };
}

const HEIGHT = 3, THICK = 0.5, BEHIND = 1.1, REACH = 9;

/** The player stands near the origin and looks toward −z. */
export function buildHold(id: HoldLayoutId, distance: number, rng: SeededRandom): HoldLayout {
  const side: 1 | -1 = rng.chance(0.5) ? 1 : -1, near = -distance, far = near - THICK, z = far - BEHIND + THICK / 2;
  const wall = (x0: number, x1: number): Wall => ({ x0, x1, z0: far, z1: near, height: HEIGHT });
  const bounds: Wall = { x0: -REACH, x1: REACH, z0: far - 7, z1: 3 };
  const player = vec3(rng.range(-1.2, 1.2), 0, 0);
  // How far back in cover the bot waits varies, so steps do not give the moment away.
  const back = rng.range(1.3, 3.2), out = rng.range(1.1, 2.4);
  const make = (walls: Wall[], x: number, from = x - side * back, to = x + side * out): HoldLayout =>
    ({ id, distance, player, map: { bounds, walls }, bot: vec3(from, 0, z), peekTo: vec3(to, 0, z), edge: { x, side } });
  switch (id) {
    case 'edge': {
      const x = rng.range(-1, 1);
      return make([side === 1 ? wall(-REACH, x) : wall(x, REACH)], x);
    }
    case 'both': {
      const half = rng.range(1.7, 2.3);
      return make([wall(-half, half)], side * half, side * rng.range(-0.4, 0.5));
    }
    case 'door': {
      // Coming out of cover on one side of a doorway: the edge is the near door post.
      const half = 1, x = -side * half;
      return make([wall(-REACH, -half), wall(half, REACH)], x, x - side * back, x + side * rng.range(0.9, 1.4));
    }
  }
}
