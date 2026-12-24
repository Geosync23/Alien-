// Sim root. Runs in a worker (or inline as fallback). No THREE / DOM anywhere under src/sim, src/structures/destruct.js, src/city/gen.js.
import { STRIDE, TICK, MAX_SHIPS, SHIP_STRIDE, MAX_HEAVY, HEAVY_STRIDE, EV, EV_STRIDE, scaledCaps, slotRanges, KIND_COUNT } from '../shared/const.js';
import { EventBuffer } from '../shared/emit.js'; import { applyCrater } from '../shared/cityutil.js'; import { mulberry } from '../shared/rng.js';
import { generateCity } from '../city/gen.js'; import { Destruct } from '../structures/destruct.js'; import { Combat } from './combat.js'; import { Ships } from './ships.js'; import { Heavy } from '../heavy/sim.js'; import { Director } from './director.js';
export class World {
  constructor(o) { this.opt = o; this.q = o.units ?? 1; this.rng = mulberry((o.seed ?? 7) * 7919 + 13); this.city = o.city || generateCity(o.seed ?? 7);
    this.caps = scaledCaps(this.q); this.off = slotRanges(this.caps); this.total = this.off[KIND_COUNT]; this.U = new Float32Array(this.total * STRIDE); this.ships = new Float32Array(MAX_SHIPS * SHIP_STRIDE);
    this.cq = []; this.heavy = new Float32Array(MAX_HEAVY * HEAVY_STRIDE); this.events = new EventBuffer(); this.emit = this.events.emit.bind(this.events); this.time = 0; this.tickNo = 0; this.stats = { humans: 0, aliens: 0, air: 0, ground: 0, humanLost: 0, alienLost: 0, civ: 0, razed: 0, cellsDead: 0, ms: 0 };
    this.destruct = new Destruct(this); this.combat = new Combat(this); this.shipCtl = new Ships(this); this.heavyCtl = new Heavy(this); this.director = new Director(this); }
  command(c) { this.cq.push(c); } // applied inside step(), so the events it emits reach the snapshot
  _command(c) { if (c.cmd === 'auto') this.director.setAuto(c.on); else if (c.cmd === 'mothership' || c.cmd === 'laser' || c.cmd === 'orbital') this.shipCtl.command(c); else if (c.cmd === 'colossus' || c.cmd === 'bombers' || c.cmd === 'fleet' || c.cmd === 'artillery') this.heavyCtl.command(c); else this.combat.command(c); }
  craters() { const D = this.events.data; for (let i = 0; i < this.events.n; i++) { const o = i * EV_STRIDE; if (D[o] === EV.CRATER) applyCrater(this.city, D[o + 1], D[o + 3], D[o + 4], D[o + 5]); } } // sim-side copy of the terrain; CityRenderer applies its own
  damageShip(i, dmg, x, y, z) { this.shipCtl.damage(i, dmg, x, y, z); }
  step() { const t0 = performance.now(); this.events.reset(); this.time += TICK; this.tickNo++; this.director.tick(TICK); for (const c of this.cq.splice(0)) this._command(c); this.shipCtl.tick(TICK); const t1 = performance.now(); this.combat.tick(TICK); this.heavyCtl.tick(TICK); const t2 = performance.now(); this.destruct.tick(TICK); this.craters(); const t3 = performance.now(); const s = this.stats; s.ms = t3 - t0; s.msCombat = t2 - t1; s.msDestruct = t3 - t2; const d = this.destruct.stats; if (d) { s.cellsDead = d.cellsDead; s.razed = d.razed; s.deadFrac = d.cellsDead / Math.max(1, d.cells); } }
}
