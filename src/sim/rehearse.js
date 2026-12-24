// A throwaway battle, fought while the page is still loading, so that the browser has compiled the simulation before the real one gets busy. Without it every first use of a branch in the big hot functions
// (fighter brains, ground units, traffic) throws the optimised code away again: about 400 times in the first 100 s of a battle, which was the cause of nearly all long ticks.
// It never touches the real battle: own World, own copies of the two city arrays a battle changes, and the shared random generator is swapped around every step.
import { World } from './world.js'; import { seedState, setSeedState } from './units.js';
const SCRIPT = [[1, 'mothership'], [2, 'aa'], [3, 'jets'], [5, 'troops'], [8, 'armor'], [12, 'fighters'], [20, 'helis'], [30, 'fleet'], [40, 'artillery'], [60, 'fighters'], [90, 'jets'], [230, 'alienGround'], [240, 'gunships'], [250, 'pods'], [260, 'colossus'], [280, 'bombers'], [300, 'fighters'], [330, 'missiles'], [420, 'laser'], [470, 'nuke'], [520, 'jets'], [540, 'helis'], [560, 'troops'], [600, 'alienGround'], [640, 'orbital'], [700, 'moveShip'], [760, 'artillery'], [800, 'orbital'], [820, 'fighters'], [830, 'gunships'], [900, 'orbital'], [940, 'mothership'], [980, 'jets'], [990, 'troops'], [1000, 'pods']];
export function* rehearse(city, ticks = 1200, units = .15) {
  let own = seedState(); const swap = f => { const real = seedState(); setSeedState(own); try { f(); } finally { own = seedState(); setSeedState(real); } };
  let w = null; swap(() => { w = new World({ seed: 3, units, city: { ...city, terrain: { ...city.terrain, h: city.terrain.h.slice() }, mask: { ...city.mask, kind: city.mask.kind.slice() } } }); }); yield;
  let q = 0; for (let i = 0; i < ticks; i++) { swap(() => { while (q < SCRIPT.length && SCRIPT[q][0] <= i) { const cmd = SCRIPT[q++][1], b = w.ops?.battles?.[0]; w.command(b && /laser|orbital|nuke|moveShip|missiles/.test(cmd) ? { cmd, x: b.x, z: b.z } : { cmd }); } w.step(); }); yield; }
}
