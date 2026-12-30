import { FLAG } from './protocol.js';

// Players simulate their own car; the server checks the result is possible.
// Distance is a budget that refills at the car's top speed, so network jitter is tolerated but speeding is not.
const WORLD = { x0: -6500, x1: 10200, z0: -6200, z1: 13200, y0: -300, y1: 2600 };
const MARGIN = 1.15, SPARE = 8, BURST = 1.2;    // headroom for downhill runs, collisions and late packets

export const limitFor = mph => mph * 0.44704 * MARGIN + SPARE;

export class MoveGuard {
  constructor(mph, now) { this.car = this.limit = limitFor(mph); this.budget = this.limit; this.last = now; this.jumps = 5; this.placed = false; }

  // a slower car keeps the old speed for a while, because the car coasts down
  setCar(mph) { this.car = limitFor(mph); this.limit = Math.max(this.limit, this.car); }

  // time away still counts as driving time, so a dropped player can carry on from where they are
  returned(now) { this.budget = Math.max(this.budget, this.limit * (now - this.last) / 1000 + 50); }

  allows(p, m, now) {
    const dt = Math.max(0, now - this.last) / 1000; this.last = now;
    this.limit = Math.max(this.car, this.limit - 0.6 * dt);
    this.budget = Math.max(this.budget, Math.min(this.limit * BURST, this.budget + this.limit * dt));
    this.jumps = Math.min(5, this.jumps + dt);
    if (m.x < WORLD.x0 || m.x > WORLD.x1 || m.z < WORLD.z0 || m.z > WORLD.z1 || m.y < WORLD.y0 || m.y > WORLD.y1) return false;
    if (!this.placed) { this.placed = true; return true; }
    if (m.flags & FLAG.teleport) {               // "Go to the city", reset: allowed, but not many in a row
      if (this.jumps < 1) return false;
      this.jumps--; return true;
    }
    const d = Math.hypot(m.x - p.x, m.z - p.z);
    if (d > this.budget) return false;
    this.budget = Math.min(this.budget - d, this.limit * BURST);
    return true;
  }
}
