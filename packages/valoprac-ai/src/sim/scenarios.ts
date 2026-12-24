import type { Anchor } from '../bot/types.ts';
import { vec3, type Vec3 } from '../shared/math.ts';
import type { SeededRandom } from '../shared/rng.ts';
import type { ArenaMap, Wall } from './arena.ts';

/**
 * Fight set-ups for comparing brains in the arena: a holder and an attacker
 * who comes to it. Widths, spots and routes vary with the seed, so a brain
 * cannot do well by fitting one picture.
 */
export interface Scenario {
  id: ScenarioId;
  map: ArenaMap;
  holder: { position: Vec3; anchors: Anchor[] };
  attacker: { position: Vec3; anchors: Anchor[] };
}

export type ScenarioId = 'corner' | 'long' | 'close' | 'two-way' | 'boxes' | 'door';
export const SCENARIOS: readonly ScenarioId[] = ['corner', 'long', 'close', 'two-way', 'boxes', 'door'];

const HEAD = 1.68;
const headAt = (p: Vec3): Vec3 => vec3(p.x, HEAD, p.z);
const bounds: Wall = { x0: -9, z0: -30, x1: 9, z1: 6 };

export function buildScenario(id: ScenarioId, rng: SeededRandom): Scenario {
  switch (id) {
    case 'corner': return corner(id, rng, 12);
    case 'long': return corner(id, rng, 22);
    case 'close': return corner(id, rng, 7);
    case 'two-way': {
      // A block in the middle: the attacker comes round its left or its right.
      const block: Wall = { x0: -2, z0: -1.4, x1: 2, z1: -0.8 }, side = rng.chance(0.5) ? 1 : -1;
      const hold = vec3(rng.range(-1, 1), 0, -13), start = vec3(side * 0.9, 0, 0);
      return {
        id, map: { bounds, walls: [block, { x0: -3.4, z0: -12, x1: -1.8, z1: -11.6 }, { x0: 1.8, z0: -12, x1: 3.4, z1: -11.6 }] },
        holder: { position: hold, anchors: [{ position: hold, watch: vec3((rng.chance(0.5) ? 1 : -1) * 2, HEAD, 0) }] },
        attacker: { position: start, anchors: [{ position: start, watch: headAt(hold), peekTo: vec3(side * (2 + rng.range(0.6, 2.4)), 0, 0) }] },
      };
    }
    case 'door': {
      // A doorway in a long wall: the attacker comes along the wall from either side and looks through.
      const from = rng.chance(0.5) ? 1 : -1, hold = vec3(rng.range(-2, 2), 0, -15), start = vec3(from * rng.range(2.5, 4), 0, -4);
      return {
        id, map: { bounds, walls: [{ x0: -8, z0: -5.2, x1: -1, z1: -4.8 }, { x0: 1, z0: -5.2, x1: 8, z1: -4.8 }, { x0: 2.6, z0: -14, x1: 4, z1: -13.6 }] },
        holder: { position: hold, anchors: [{ position: hold, watch: vec3(0, HEAD, -4) }] },
        attacker: { position: start, anchors: [{ position: start, watch: headAt(hold), peekTo: vec3(from * rng.range(-0.5, 0.5), 0, -4) }] },
      };
    }
    case 'boxes': {
      // Both start behind their own box and may use either side of it.
      const mine: Wall = { x0: -0.9, z0: -11.4, x1: 0.9, z1: -10.8 }, theirs: Wall = { x0: -0.9, z0: -1.2, x1: 0.9, z1: -0.6 };
      const side = rng.chance(0.5) ? 1 : -1, hold = vec3((rng.chance(0.5) ? 1 : -1) * 1.5, 0, -12), start = vec3(0, 0, 0);
      return {
        id, map: { bounds, walls: [mine, theirs] },
        holder: { position: hold, anchors: [{ position: hold, watch: vec3(side * 0.9, HEAD, 0) }, { position: vec3(-hold.x, 0, -12), watch: vec3(-side * 0.9, HEAD, 0) }] },
        attacker: { position: start, anchors: [{ position: start, watch: headAt(hold), peekTo: vec3(side * rng.range(1.5, 3), 0, 0) }] },
      };
    }
  }
}

function corner(id: ScenarioId, rng: SeededRandom, distance: number): Scenario {
  const hold = vec3(rng.range(0.5, 2.5), 0, -distance), start = vec3(-rng.range(1, 1.8), 0, 0);
  return {
    id,
    map: { bounds, walls: [{ x0: -6, z0: -1, x1: 0, z1: -0.5 }, { x0: 3.2, z0: -distance + 0.7, x1: 5, z1: -distance + 1.1 }] },
    holder: { position: hold, anchors: [{ position: hold, watch: vec3(0, HEAD, 0) }] },
    attacker: { position: start, anchors: [{ position: start, watch: headAt(hold), peekTo: vec3(rng.range(0.6, 2.6), 0, 0) }] },
  };
}
