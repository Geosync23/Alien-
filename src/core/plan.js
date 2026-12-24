// "Prepare defenses": the player's planning phase before the invasion. Pick a unit, tap the ground, turn the last one placed by its handle. The simulation places each battalion at once;
// undoing or turning re-sends the whole list (clearPlace + place). Artillery and forward bases cannot be taken back there, so they are only marked, and sent when the invasion begins. Lives on top of Track (picking, markers).
import { PLACE_COST, START, RES } from '../shared/defense.js'; import { M, HALF, METRO } from '../shared/const.js'; import { maskAt } from '../shared/cityutil.js';
// what, label, icon key, cost, tray hint
export const PALETTE = [['infantry', 'Infantry', 'troops', 4], ['armor', 'Armor', 'armor', 6], ['mech', 'APCs', 'mech', 6], ['aa', 'Air defense', 'aa', 5], ['artillery', 'Artillery', 'artillery', 8], ['fob', 'Forward base', 'fob', 10]];
const MAXFOB = 6; // same limit as the simulation (theatre.js cmdFob)
const LATE = new Set(['artillery', 'fob']);
export class Plan {
  constructor(track, send, ui) { this.tr = track; this.send = send; this.ui = ui; this.list = []; this.what = 'infantry'; this.total = METRO ? 140 : 90; this.id = 1; this.on = false; this.cur = null; this.res = false; /* true: defense mode, pay with real resources */ }
  cost(what) { return this.res ? PLACE_COST[what] : [PALETTE.find(q => q[0] === what)[3], 0, 0]; }
  /** what is left to spend, one number per resource (the plain budget uses the first one only) */
  get left() { const l = this.res ? RES.map(r => START[r]) : [this.total, 0, 0]; for (const p of this.list) for (let i = 0; i < 3; i++) l[i] -= p.cost[i]; return l; }
  can(what, keep = 0) { const l = this.left; return this.cost(what).every((n, i) => !n || l[i] - n >= (this.res && i !== 1 ? keep : 0)); }
  start(res = false) { this.res = res; this.on = this.tr.planning = true; this.list = []; this.cur = null; const t = this.tr; t.arm = (p, x, y) => this.tap(p); const g = t.rig.g; t.goto(0, 0, res ? METRO ? 4600 : 2500 : METRO ? 2300 : 1500); t.rig.set({ pitch: .82, yaw: g.yaw }); this._sync(); }
  end() { for (const o of this.list) if (LATE.has(o.what)) this._send(o); this.on = this.tr.planning = false; this.tr.arm = null; this.tr.extra = []; this.cur = null; this.ui.aim(null); }
  free(x, z) { const C = this.tr.city, ok = (a, b) => { const m = maskAt(C, a, b); return m !== M.WATER && m !== M.OUT && m !== M.BUILDING && m !== M.DECK; }; if (ok(x, z)) return { x, z }; for (let r = 8; r < 90; r += 8) for (let a = 0; a < 6.28; a += .5) { const X = x + Math.cos(a) * r, Z = z + Math.sin(a) * r; if (ok(X, Z)) return { x: X, z: Z }; } return null; }
  tap(p) { const [what, label] = PALETTE.find(q => q[0] === this.what), cost = this.cost(what); if (what === 'fob' && this.list.filter(o => o.what === 'fob').length >= MAXFOB) return this.ui.say('Six forward bases is the limit. Undo one to move it'); if (!this.can(what)) { const l = this.left, k = cost.findIndex((n, i) => n > l[i]); return this.ui.say(this.res ? `Not enough ${RES[k]} for that. Undo something or begin` : 'The budget is spent. Undo something or begin the invasion'); } let q; if (what === 'fob') { const b = this.tr.building(p.x, p.z), B = this.tr.city.buildings; if (b < 0) return this.ui.say('Tap a building to turn it into a forward base'); q = { x: B.x[b], z: B.z[b] }; if (this.list.some(o => o.what === 'fob' && Math.hypot(o.x - q.x, o.z - q.z) < 60)) return; } else { q = this.free(p.x, p.z); if (!q) return this.ui.say('Units need dry, open ground'); }
    this._add({ what, label, cost, ...q, yaw: this.tr.rig.yaw + Math.PI }); }
  _add(o) { o.id = this.id++; o.icon = this.tr.ui.icons[PALETTE.find(q => q[0] === o.what)[2]]; o.act = () => { this.cur = o; this._sync(); }; this.list.push(o); this.cur = o; if (!LATE.has(o.what)) this._send(o); this._sync(); }
  _send(o) { this.send(o.what === 'fob' ? { cmd: 'fob', x: o.x, z: o.z } : { cmd: 'place', what: o.what, x: o.x, z: o.z, yaw: o.yaw }); }
  _redo() { this.send({ cmd: 'clearPlace' }); for (const o of this.list) if (!LATE.has(o.what)) this._send(o); this._sync(); }
  undo() { if (!this.list.length) return; const k = this.cur ? this.list.indexOf(this.cur) : this.list.length - 1; this.list.splice(k < 0 ? this.list.length - 1 : k, 1); this.cur = this.list[this.list.length - 1] || null; this._redo(); }
  clear() { this.list = []; this.cur = null; this._redo(); }
  _sync() { this.tr.extra = this.list; this.tr.t4 = 0; this.ui.plan(this); }
  /** a sound defence for the hurried: covers the main objectives in turn until the budget is gone */
  suggest() { const O = this.res && this.tr.sites.length ? [...this.tr.sites] : [...this.tr.city.objectives].sort((a, b) => (b.w || 0) - (a.w || 0)), kit = ['aa', 'infantry', 'armor', 'mech', 'infantry', 'artillery']; let n = 0; for (let r = 0; r < kit.length; r++) for (let j = 0; j < O.length; j++) { const o = O[j], what = kit[this.res ? (r + j + 1) % kit.length : r], c = PALETTE.find(q => q[0] === what); /* with real resources every site gets something before any gets a second unit */ if (!this.can(c[0], 130)) continue; const a = n++ * 2.4 + r, d = (what === 'artillery' ? 330 : 90 + r * 22) + (this.res ? Math.min(160, o.r || 0) : 0), q = this.free(o.x + Math.cos(a) * d, o.z + Math.sin(a) * d); if (!q || Math.abs(q.x) > HALF - 60 || Math.abs(q.z) > HALF - 60) continue; const l = Math.hypot(q.x, q.z); this._add({ what: c[0], label: c[1], cost: this.cost(c[0]), ...q, yaw: l > 200 ? Math.atan2(q.x, q.z) : a }); } }
  // the turning handle: 74 px from the unit on screen, in the direction it faces
  frame() { const o = this.cur; if (!this.on || !o || LATE.has(o.what)) return this.ui.aim(null); const m = this._m ||= { lift: 4 }, k = this._k ||= { lift: 4 }, R = this.tr.rig.dist * .09; m.wx = o.x; m.wz = o.z; k.wx = o.x + Math.sin(o.yaw) * R; k.wz = o.z + Math.cos(o.yaw) * R; m.gx = k.gx = undefined; this.tr._place(m); if (m.edge) return this.ui.aim(null); this.tr._place(k); const a = Math.atan2(k.y - m.y, k.x - m.x); this.ui.aim(m.x, m.y, k.edge ? this._a ?? a : this._a = a); }
  turn(sx, sy) { const p = this.tr.pick(sx, sy), o = this.cur; if (!p || !o) return; if (Math.hypot(p.x - o.x, p.z - o.z) > 2) o.yaw = Math.atan2(p.x - o.x, p.z - o.z); }
  /** the simulation refused a unit: take it off the list again */
  refused(what) { for (let i = this.list.length - 1; i >= 0; i--) if (this.list[i].what === what) { this.list.splice(i, 1); this.cur = null; return LATE.has(what) ? this._sync() : this._redo(); } }
  turned() { this._redo(); }
}
