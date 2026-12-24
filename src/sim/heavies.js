// Combat's view of the set-piece units (world.heavy, owned by src/heavy): compact per-team target lists, aim points, damage forwarding.
import { doubles } from '../shared/shape.js';
import { HEAVY_STRIDE, K, SHOT, EXPL, EV } from '../shared/const.js';
import { HV, HT, HRAD, HLEN, CS, BS, WS, AS, slotType, slotTeam } from '../heavy/layout.js';
import { rnd, rr } from './units.js';
const SLOTS = 36, live = (t, s) => t === HT.COLOSSUS ? s >= CS.DROP && s <= CS.KNEEL : t === HT.BOMBER ? s === BS.FLY : t <= HT.DESTROYER ? s === WS.UNDERWAY || s === WS.STATION : s >= AS.DRIVE && s <= AS.FIRE;
export class Heavies {
  constructor(c) { this.w = c.world; this.U = c.units; this.n = new Int32Array(2); this.l = [new Int32Array(SLOTS), new Int32Array(SLOTS)]; this.ok = new Uint8Array(SLOTS); doubles(this, 'x', 'y', 'z', 'r'); }
  refresh() { const h = this.w.heavy; this.n[0] = this.n[1] = 0; if (!h) return; for (let i = 0; i < SLOTS; i++) { const a = live(slotType(i), h[i * HEAVY_STRIDE + HV.STATE] | 0) ? 1 : 0; this.ok[i] = a; if (a) { const t = slotTeam(i); this.l[t][this.n[t]++] = i; } } }
  // centre of slot i → this.x,y,z,r
  pos(i) { const h = this.w.heavy, o = i * HEAVY_STRIDE, t = slotType(i); this.x = h[o + HV.X]; this.y = h[o + HV.Y] + (t > HT.BOMBER ? t <= HT.DESTROYER ? 14 : 2 : 0); this.z = h[o + HV.Z]; this.r = HRAD[t]; }
  // a point on the hull near its axis → this.x,y,z
  aim(i) { this.pos(i); const t = slotType(i), yw = this.w.heavy[i * HEAVY_STRIDE + HV.YAW], l = (rnd() - .5) * HLEN[t] * .8, s = (rnd() - .5) * this.r * (t === HT.COLOSSUS ? .5 : .15); this.x += Math.sin(yw) * l + Math.cos(yw) * s; this.z += Math.cos(yw) * l - Math.sin(yw) * s; this.y += t === HT.COLOSSUS ? rr(-14, 12) : 0; }
  // nearest live target of `team` within R (what: 0 any, 1 ground/sea only) or -1; measured to the rim
  near(team, x, z, R, what = 0) { const L = this.l[team]; let b = -1, bd = R; for (let k = 0; k < this.n[team]; k++) { const i = L[k]; if (what && slotType(i) === HT.BOMBER) continue; this.pos(i); const d = Math.hypot(this.x - x, this.z - z) - this.r; if (d < bd) { bd = d; b = i; } } return b; }
  pick(team, x, z) { const L = this.l[team]; let b = -1, bs = 0; for (let k = 0; k < this.n[team]; k++) { const i = L[k]; this.pos(i); const s = (this.r + 20) / (500 + Math.hypot(this.x - x, this.z - z)) * (.4 + rnd()); if (s > bs) { bs = s; b = i; } } return b; }
  hit(i, dmg, x, y, z) { if (!this.ok[i]) return; if (dmg > 12) { if (this.U.boomN < 160) this.U.boom(x, y, z, 7, 0, EXPL.GENERIC, 0, 4 + Math.min(5, dmg * .03)); } else if (rnd() < .5) this.U.spark(x, y, z, 1.6, 1); this.w.heavyCtl?.damage?.(i, dmg, x, y, z); }
  // direct-fire weapon from a point: straight SHOT, damage on arrival; false when masked by buildings
  shoot(i, x, y, z, kind, spd, dmg, check) { this.aim(i); const ex = this.x, ey = this.y, ez = this.z; if (check && this.w.destruct.raycast(x, y, z, ex, ey, ez)) return false; const d = Math.hypot(ex - x, ey - y, ez - z); this.U.shot(x, y, z, ex, ey, ez, kind, spd, 1); this.U.later(d / spd, 4, i, ex, ey, ez, dmg); return true; }
}
