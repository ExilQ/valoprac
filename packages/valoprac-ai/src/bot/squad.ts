import type { Vec3 } from '../shared/math.ts';
import type { BotBrain, TeamLink } from './brain.ts';

export interface SquadOptions {
  /** Seconds between a bot seeing the player and teammates acting on it (spoken callout). */
  calloutDelay?: number;
  /** Minimum seconds between two callouts from the same bot. */
  calloutInterval?: number;
}

interface Pending { position: Vec3; deliverAt: number; from: BotBrain }

/**
 * Coordinates defenders that share one anchor list:
 * - spread: a bot relocating picks an anchor no teammate holds or is heading to;
 * - take turns: while one bot peeks, the others' peek utility drops to a quarter;
 * - callouts: what one bot sees (and where it went down) reaches the others
 *   after a human-like delay, as a remembered position plus an alert — never
 *   live tracking of the player.
 * Deterministic: no randomness of its own; members are processed in join order.
 */
const SIGHTING_WINDOW = 0.5; // s: members seeing the same appearance

export class Squad implements TeamLink {
  private readonly members: BotBrain[] = [];
  private readonly claims = new Map<BotBrain, number>();
  private readonly lastCallout = new Map<BotBrain, number>();
  private readonly lastReported = new Map<BotBrain, number>();
  private pending: Pending[] = [];
  private lastSighting = -Infinity;
  private readonly delay: number;
  private readonly interval: number;

  constructor(options: SquadOptions = {}) {
    this.delay = options.calloutDelay ?? 0.6;
    this.interval = options.calloutInterval ?? 0.5;
  }

  get size(): number {
    return this.members.length;
  }

  /** Join a bot. Its current anchor is claimed (hosts should start members on different anchors). */
  add(brain: BotBrain): void {
    if (this.members.includes(brain)) return;
    this.members.push(brain);
    brain.team = this;
    this.claims.set(brain, brain.targetAnchor);
  }

  /** First anchor index (of `count`) nobody holds yet, for placing a new member. */
  freeAnchor(count: number): number {
    for (let i = 0; i < count; i++) if (![...this.claims.values()].includes(i)) return i;
    return this.members.length % Math.max(1, count);
  }

  anchorFree(index: number, self: BotBrain): boolean {
    for (const [brain, claimed] of this.claims) if (brain !== self && claimed === index) return false;
    return true;
  }

  claimAnchor(index: number, self: BotBrain): void {
    if (this.members.includes(self)) this.claims.set(self, index);
  }

  /** One report per sighting when several members see the player appear together. */
  claimSighting(time: number, _self: BotBrain): boolean {
    if (time >= this.lastSighting && time - this.lastSighting < SIGHTING_WINDOW) return false;
    this.lastSighting = time;
    return true;
  }

  teammatesPeeking(self: BotBrain): number {
    return this.members.filter((m) => m !== self && (m.action === 'peek' || m.action === 'engage')).length;
  }

  /**
   * Call once per tick after stepping every member. Queues callouts from bots
   * that currently see the player and delivers the ones that are due.
   */
  update(time: number): void {
    for (const m of this.members) {
      const seen = m.perception.detected ? m.perception.lastSeen : null;
      if (!seen) continue;
      if (time - (this.lastCallout.get(m) ?? -Infinity) < this.interval) continue;
      this.lastCallout.set(m, time);
      this.pending.push({ position: { ...seen.position }, deliverAt: time + this.delay, from: m });
    }
    this.deliver(time);
  }

  /**
   * A member was eliminated: it leaves the squad, frees its anchor, and its
   * last sighting (or where it fell) is called out to the rest.
   */
  markDown(brain: BotBrain, time: number): void {
    const i = this.members.indexOf(brain);
    if (i < 0) return;
    const where = brain.perception.lastSeen?.position ?? brain.lastPosition;
    this.members.splice(i, 1);
    this.claims.delete(brain);
    brain.team = null;
    // Callouts it already made still arrive; the "I'm down" call is the last one.
    if (where) this.pending.push({ position: { ...where }, deliverAt: time + this.delay, from: brain });
  }

  private deliver(time: number): void {
    const due = this.pending.filter((p) => p.deliverAt <= time);
    if (!due.length) return;
    this.pending = this.pending.filter((p) => p.deliverAt > time);
    for (const p of due)
      for (const m of this.members) {
        if (m === p.from || m.perception.detected) continue; // it sees for itself
        if ((this.lastReported.get(m) ?? -Infinity) > p.deliverAt) continue;
        this.lastReported.set(m, p.deliverAt);
        m.inform(p.position, p.deliverAt);
      }
  }
}
