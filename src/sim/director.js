// Auto mode: an opening act, then keeps both sides supplied and escalates. Only talks through world.command().
import { doubles } from '../shared/shape.js';
import { MSG, EV, SH, SHIP_STRIDE, SHIP_STATE as S, MAX_SHIPS, K } from '../shared/const.js';
export class Director {
  constructor(w) { this.w = w; this.auto = false; this.t = 0; this.q = []; this.next = 0; this.laserT = 0; this.orbT = 60; this.won = 0; doubles(this, 't', 'next', 'laserT', 'orbT', 'heavyT', 'ship2'); }
  setAuto(on) { if (on && !this.auto) { this.t = 0; this.next = 0; this.won = 0; const has = this.w.shipCtl.active() > 0; const o = has ? 0 : 1; this.q = [[o * 2, 'mothership'], [o * 9, 'aa'], [o * 10, 'jets'], [o * 15, 'jets'], [o * 20 + 1, 'fighters'], [o * 24 + 2, 'fighters'], [o * 43 + 1, 'troops'], [o * 26 + 4, 'laser'], [o * 28 + 4, 'fighters'], [o * 33 + 5, 'armor'], [o * 50 + 5, 'troops'], [o * 42 + 3, 'alienGround'], [o * 47 + 6, 'pods'], [o * 36 + 8, 'helis'], [o * 40 + 9, 'gunships'], [o * 44 + 11, 'artillery'], [o * 46 + 12, 'jets'], [o * 50 + 14, 'fleet'], [o * 64 + 16, 'colossus'], [o * 78 + 30, 'bombers']].sort((a, b) => a[0] - b[0]); this.heavyT = 60; this.laserT = 125; this.orbT = 75; this.ship2 = 110; } this.auto = !!on; }
  tick(dt) { if (!this.auto || this.w.combat.theatre?.setup) return; const w = this.w, s = w.stats, q = w.q; this.t += dt; while (this.q.length && this.q[0][0] <= this.t) w.command({ cmd: this.q.shift()[1] }); if (this.q.length) return;
    this.laserT -= dt; this.orbT -= dt; this.ship2 -= dt; const n = w.shipCtl.active(); let ready = false; for (let i = 0; i < MAX_SHIPS; i++) if (w.ships[i * SHIP_STRIDE + SH.STATE] === S.HOVER) ready = true;
    if (this.laserT <= 0 && ready) { w.command({ cmd: 'laser' }); this.laserT = 85 + w.rng() * 45; }
    if (this.orbT <= 0) { w.command({ cmd: 'orbital' }); if (w.rng() < .4) w.command({ cmd: 'orbital' }); this.orbT = 38 + w.rng() * 30; }
    this.heavyT -= dt; if (this.heavyT <= 0) { const r = w.rng(); w.command({ cmd: r < .34 && n ? 'colossus' : r < .62 ? 'bombers' : r < .82 ? 'artillery' : 'fleet' }); this.heavyT = 28 + w.rng() * 24; }
    if (this.ship2 <= 0 && n < MAX_SHIPS) { w.command({ cmd: 'mothership' }); this.ship2 = 130; }
    if (this.t < this.next) return; this.next = this.t + 5; const c = w.combat.counts; if (!c) return; const cap = w.caps, f = k => c[k] / cap[k];
    if (ready && f(K.A_FIGHTER) < .55) w.command({ cmd: 'fighters' }); else if (f(K.H_JET) < .55) w.command({ cmd: 'jets' });
    if (f(K.A_TROOP) < .55 && n) w.command({ cmd: 'alienGround' }); if (f(K.H_TROOP) < .55) w.command({ cmd: 'troops' }); if (f(K.H_TANK) < .5) w.command({ cmd: 'armor' }); if (f(K.H_HELI) < .4) w.command({ cmd: 'helis' }); if (f(K.A_GUNSHIP) < .4 && n) w.command({ cmd: 'gunships' }); if (f(K.H_AA) < .3) w.command({ cmd: 'aa' });
    if (n === 0) { this.ship2 = Math.min(this.ship2, 45); if (!this.won) { this.won = 1; w.emit(EV.CALLOUT, MSG.HUMANS_WIN); } } else this.won = 0; }
}
