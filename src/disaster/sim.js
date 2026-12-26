// Disaster mode, simulation side: the city alone, and everything that can happen to it, freely combined. No THREE, no DOM.
// The hub owns the clock, the list of running disasters ("items"), the fires and the shared fields; each kind is a module. Full contract: docs/DISASTER.md.
//   class Module { constructor(hub); plan(it, c) read parameters into the item, before its run-up; begin(it) at t = 0; tick(it, dt) every tick, also during the run-up (it.t < 0);
//     pace(it) highest clock rate it tolerates in automatic time-lapse; state(it) small plain object for the page, every tick;
//     optional: sample(x, z, o) adds to the fields below; always(dt) once per tick; bulk(out) put typed arrays for the page into out (they are transferred, make new ones); lead: default run-up in seconds }
// Fields, hub.sample(x, z, o): o.wx, o.wy, o.wz wind m/s; o.wet water depth m; o.lv water level m; o.u, o.v water velocity m/s; o.shake ground acceleration in g; all 0 when calm.
import { HALF } from '../shared/const.js'; import { mulberry } from '../shared/rng.js'; import { Fire } from './fire.js'; import { NukeSim } from './nuke/sim.js'; import { TsunamiSim } from './tsunami/sim.js'; import { TornadoSim } from './tornado/sim.js'; import { QuakeSim } from './quake/sim.js'; import { Actors } from './actors.js';
const cl = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, WARPS = [0, 1, 4, 12, 30], KINDS = { nuke: NukeSim, tsunami: TsunamiSim, tornado: TornadoSim, quake: QuakeSim };
export class Disaster {
  constructor(w) { this.w = w; this.on = false; this.items = []; this.mods = {}; this.warp = 1; this.want = 0; this.now = 0; this.no = 0; this.rng = mulberry(4711); this.wet = false; this.rain = 0; }
  command(c) { if (c.cmd === 'disaster') { this.on = c.on !== false; if (this.on) { this.w.director.setAuto(false); this.fire ||= new Fire(this); this.actors ||= new Actors(this); } return true; } if (!this.on) return false;
    if (c.cmd === 'start') this.start(c); else if (c.cmd === 'detonate') this.start({ ...c, kind: 'nuke', lead: 0 }); else if (c.cmd === 'skip') { const m = Math.min(...this.items.filter(i => i.t < -4).map(i => -i.t)); if (m < 1e9) for (const i of this.items) if (i.t < 0) i.t = Math.min(-.05, i.t + m - 4); } else if (c.cmd === 'warp') this.want = WARPS.includes(c.v) ? c.v : 0; else return !/^(eye|setup)$/.test(c.cmd); /* no armies here */ return true; }
  /** c: {kind, x, z, lead: seconds of run-up (default: the module's), delay: seconds before the run-up starts, ...parameters of the kind} */
  start(c) { const K = KINDS[c.kind]; if (!K || this.items.filter(i => i.t < 600).length > 7) return null; const m = this.mods[c.kind] ||= new K(this), it = { id: ++this.no, kind: c.kind, x: cl(+c.x || 0, -HALF, HALF), z: cl(+c.z || 0, -HALF, HALF), lead: c.lead ?? m.lead ?? 0, begun: false }; it.t = -it.lead - (+c.delay || 0); m.plan?.(it, c); this.items.push(it); if (this.items.length > 12) this.items.shift(); return it; }
  /** from now on nobody new walks into the city */ quiet() { if (this.w.combat.civ) this.w.combat.civ.over = true; }
  sample(x, z, o) { o.wx = o.wy = o.wz = o.wet = o.lv = o.u = o.v = o.shake = 0; for (const k in this.mods) this.mods[k].sample?.(x, z, o); return o; }
  tick(dt) { if (!this.on) return; let to = Infinity; for (const it of this.items) to = Math.min(to, this.mods[it.kind].pace?.(it) ?? 1); if (to === Infinity) to = 1; else if (this.want) to = to === 1 ? 1 : this.want; this.warp += (to - this.warp) * Math.min(1, dt * (to < this.warp ? 6 : .9)); if (Math.abs(to - this.warp) < .02) this.warp = to; const d = dt * this.warp; this.now += d; this.rain = 0;
    for (const it of this.items) { it.t += d; const m = this.mods[it.kind]; if (!it.begun && it.t >= 0) { it.begun = true; m.begin?.(it); } m.tick?.(it, d); } for (const k in this.mods) this.mods[k].always?.(d); this.fire.rain = this.rain; this.fire.tick(d); this.actors.tick(d);
    const F = this.fire; this.w.stats.dis = { now: this.now, warp: this.warp, want: this.want, storm: F.storm, burning: F.burning, burnt: F.burnt, L: this.items.map(it => ({ id: it.id, kind: it.kind, x: it.x, z: it.z, t: it.t, lead: it.lead, ...this.mods[it.kind].state?.(it) })) }; }
  ops() { return this.on ? this.fire.bytes() : null; } // 4 times a second
  /** typed arrays for the page, transferred without copying: {name: {data, ...}} or null. Called after every step */
  bulk() { if (!this.on) return null; const o = {}; for (const k in this.mods) this.mods[k].bulk?.(o); this.actors.bulk?.(o); return Object.keys(o).length ? o : null; }
}
