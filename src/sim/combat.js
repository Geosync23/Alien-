// Combat root: owns the unit store and the air / ground / civilian simulations. See units.js, air.js, ground.js, civ.js, nav.js.
import { K, KIND_COUNT, IS_AIR, SHIP_STRIDE, MAX_SHIPS, SH, HALF, EV, MSG } from '../shared/const.js';
import { Units, HN } from './units.js'; import { Nav } from './nav.js'; import { Air } from './air.js'; import { Ground } from './ground.js'; import { Civ } from './civ.js'; import { Heavies } from './heavies.js';
export class Combat {
  constructor(world) { this.world = world; this.units = new Units(world); this.nav = new Nav(this); this.heavies = new Heavies(this); this.air = new Air(this); this.ground = new Ground(this); this.civ = new Civ(this); this.counts = this.units.counts; this.lost = this.units.lost; this.prof = { q: 0, air: 0, ground: 0, civ: 0, nav: 0 };
    this.units.onKill = (i, k, vx, vy, vz) => { if (k <= K.MISSILE) this.air.onKill(i, k, vx, vy, vz); else if (k >= K.CIV_PED) this.civ.onKill(i, k, vx, vy, vz); else this.ground.onKill(i, k, vx, vy, vz); }; this.stat(); }
  // commands (n optional): fighters gunships alienGround jets helis armor troops aa missiles{x,z}
  command(c) { const A = this.air, G = this.ground, n = c.n, say = m => this.world.emit(EV.CALLOUT, m);
    switch (c.cmd) { case 'fighters': A.cmdFighters(n); say(MSG.FIGHTERS); break; case 'gunships': A.cmdGunships(n); break; case 'alienGround': A.cmdDrop(n); say(MSG.ALIEN_GROUND); break; case 'jets': A.cmdJets(n); say(MSG.JETS); break; case 'helis': A.cmdHelis(n); say(MSG.HELIS); break; case 'armor': G.cmdArmor(n); say(MSG.ARMOR); break; case 'troops': G.cmdTroops(n); say(MSG.TROOPS); break; case 'aa': G.cmdAA(n); break;
      case 'missiles': { let x = c.x, z = c.z; if (x === undefined) { const d = this.densest(1); x = d ? d.x : 0; z = d ? d.z : 0; } A.cmdMissiles(x, z, n); break; } } }
  // helpers for Ships / Director
  wave(x, z, maxR, dur, strength = 1) { this.units.wave(x, z, maxR, dur, strength); }
  blast(x, y, z, r, dmg) { this.units.blast(x, y, z, r, dmg); this.units.addHeat(x, z, 3); }
  heat(x, z, a) { this.units.addHeat(x, z, a); }
  alive(kind) { return this.counts[kind]; } reserve(kind) { return this.units.nfree[kind]; } get launching() { return this.air.launching; }
  fieldDensity(team, x, z) { return this.ground.infl(team, x, z); } // ground strength around a point (1 = one human soldier)
  densest(team) { const f = this.ground.inf[team]; let b = -1, bs = 0; for (let i = 0; i < f.length; i++) { const s = f[i] * (.75 + .25 * ((i * 7919 + this.units.tick) % 97) / 97); if (s > bs) { bs = s; b = i; } } return b < 0 ? null : { x: (b % HN) * 64 - HALF + 32, z: ((b / HN) | 0) * 64 - HALF + 32, s: bs }; }
  front() { return this.ground.front(); } // a point where both armies are in contact, or null
  stat() { const s = this.world.stats, c = this.counts, l = this.lost; s.humans = c[K.H_JET] + c[K.H_HELI] + c[K.H_TROOP] + c[K.H_TANK] + c[K.H_APC] + c[K.H_AA]; s.aliens = c[K.A_FIGHTER] + c[K.A_GUNSHIP] + c[K.A_DROPSHIP] + c[K.A_TROOP] + c[K.A_WALKER] + c[K.A_HOVER]; s.air = c[0] + c[1] + c[2] + c[3] + c[4]; s.ground = s.humans + s.aliens - s.air; s.humanLost = l[3] + l[4] + l[9] + l[10] + l[11] + l[12]; s.alienLost = l[0] + l[1] + l[2] + l[6] + l[7] + l[8]; s.civ = c[13] + c[14]; const d = this.world.destruct.stats; if (d) { s.razed = d.razed; s.cellsDead = d.cellsDead; } }
  tick(dt) { const U = this.units, P = this.prof, t0 = performance.now(); U.begin(); this.heavies.refresh(); U.buildGround(); U.buildAir(); U.runQueue(); U.tickWaves(dt); const cr = this.world.destruct.crush; if (cr) for (let i = 0, m = Math.min(cr.length, 90); i + 2 < m; i += 3) U.blast(cr[i], this.world.destruct.walkHeight(cr[i], cr[i + 1]), cr[i + 1], Math.min(30, cr[i + 2]), 260); /* falling masonry */ const t1 = performance.now(); this.nav.tick(); this.nav.run(4500); const t2 = performance.now(); this.air.tick(dt); const t3 = performance.now(); this.ground.tick(dt); const t4 = performance.now(); this.civ.tick(dt); const t5 = performance.now();
    if (U.tick % 20 === 7) { const S = this.world.ships; for (let i = 0; i < MAX_SHIPS; i++) { const o = i * SHIP_STRIDE; if (S[o] < 1 || S[o] > 5) continue; const R = (S[o + SH.R] || 520) * 1.05; for (let z = -R; z <= R; z += 64) for (let x = -R; x <= R; x += 64) if (x * x + z * z < R * R) { const h = U.heatAt(S[o + SH.X] + x, S[o + SH.Z] + z); if (h < 1.6) U.addHeat(S[o + SH.X] + x, S[o + SH.Z] + z, 1.6 - h); } } }
    this.stat(); P.q = t1 - t0; P.nav = t2 - t1; P.air = t3 - t2; P.ground = t4 - t3; P.civ = t5 - t4; }
}
