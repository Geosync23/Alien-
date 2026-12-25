// Both threads describe a burst the same way: burstOf() derives everything from place, energy and height, and registers its shock front for blastRadius().
import { FRONTS, HALF } from '../../shared/const.js'; import { makeFront, rangeOf, tMax, fireballMax, heatRange, ignition, crater, dirty, cloudTop, cloudRadius } from './physics.js';
export const YIELD = { min: .1, max: 5000, def: 100 }; // kilotons
export function burstOf(id, x, y, z, W, hob, g) { const reach = HALF * 3, f = makeFront(W, hob, Math.max(20000, reach)), R = Math.min(reach, rangeOf(1.3, W, hob)), P = Math.min(reach, rangeOf(3, W, hob)); let far = 0; for (const a of [-HALF, HALF]) for (const b of [-HALF, HALF]) far = Math.max(far, Math.hypot(a - x, b - z));
  const dur = Math.fround(f.arrival(R)), durP = Math.fround(f.arrival(P)); FRONTS.set(dur, f.front); FRONTS.set(durP, f.front);
  return { id, x, y, z, W, hob, g, t: 0, R, dur, P, durP, front: f.front, arrival: f.arrival, far, edge: Math.min(45, f.arrival(Math.min(far, HALF * 2.4))), fireball: fireballMax(W, hob), tMax: tMax(W), dirt: dirty(W, hob), crater: crater(W, hob), top: cloudTop(W), radius: cloudRadius(W), burnR: heatRange(ignition(W) * 1.6, W, hob) }; }
/** page side: from an EV.DET event at offset o */
export const burstFromEvent = (ev, o) => burstOf(ev[o + 6], ev[o + 1], ev[o + 2], ev[o + 3], ev[o + 4], ev[o + 5], ev[o + 7]);
export const FIRE_N = 128; // cells across the map in the fire grid
export const PHASE = { READY: 0, FLASH: 1, SHOCK: 2, RISE: 3, FIRES: 4, STORM: 5, RAIN: 6, ASHES: 7 };
