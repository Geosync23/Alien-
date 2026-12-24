// Unit store shared by all combat modules: SoA arrays over the whole snapshot slot space, allocation, spatial hashes,
// delayed damage queue, area damage, danger heat. No per-tick allocation.
import { doubles } from '../shared/shape.js';
import { K, KIND_COUNT, TEAM, IS_AIR, EV, EXPL, CAUSE, SHOT, STRIDE, FL, HALF, WORLD, M, TICK, blastRadius } from '../shared/const.js';
import { maskAt, groundHeight } from '../shared/cityutil.js';
let seed = 123456789 | 0;
export function srnd(s) { seed = (s | 0) || 1; }
export const seedState = () => seed, setSeedState = s => { seed = s; };
export function rnd() { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) * 2.3283064365386963e-10; }
export const rr = (a, b) => a + (b - a) * rnd();
//                         AF   GUN   DROP  JET  HELI  MSL ATRP WALK HOV  HTRP TANK APC  AA   PED CAR  TRNS CARGO TRUCK POD
export const HP =         [150, 1500, 1800, 95,  420,  1,  120, 3400, 520, 40,  520, 300, 240, 10, 45,  620, 1000, 130, 700];
export const RADIUS =     [6,   14,   16,   6,   7,    1,  .6,  5,    3,   .5,  3.4, 3,   3,   .4, 2.2,  9,  16,  3,  3];
export const ST_FREE = 0, ST_ALIVE = 1, ST_DYING = 2;
// The spatial hashes wrap around every 4096 m (& mask), so their size does not depend on the map; users always check real distances.
export const GN = 512, GM1 = GN - 1, GC = 8;       // ground hash: 8 m cells
export const AN = 64, AC = 64, AY = 18; // air hash: 64 m cubes
export const HC = 64, HN = WORLD / HC;  // heat / influence raster: 64 m cells (64 | 144)
const QN = 16384, QB = 128;
export class Units {
  constructor(world) {
    this.world = world; this.city = world.city; this.D = world.destruct; this.off = world.off; this.caps = world.caps; const N = this.N = world.total; this.emit = world.emit;
    srnd((world.opt.seed ?? 7) * 7717 + 99);
    const F = () => new Float32Array(N);
    this.st = new Uint8Array(N); this.kind = new Uint8Array(N); this.gen = new Uint16Array(N); this.fresh = new Uint8Array(N); this.mode = new Uint8Array(N); this.sub = new Uint8Array(N);
    this.x = F(); this.y = F(); this.z = F(); this.vx = F(); this.vy = F(); this.vz = F(); this.hp = F(); this.yaw = F(); this.aim = F(); this.pitch = F(); this.tmr = F(); this.cd = F(); this.t2 = F(); this.ph = F(); this.fire = F(); this.hurtT = F(); this.stun = F(); /* soldiers: s knocked down */ this.run = F(); /* s sprinting away from an impact, along rx,rz */ this.rx = F(); this.rz = F();
    this.tgt = new Int32Array(N).fill(-1); this.tgen = new Uint16Array(N); this.grp = new Int16Array(N).fill(-1); this.dep = new Int16Array(N).fill(-1); /* deployment record, craft only */ this.tm = new Uint8Array(N); /* 1 = alien */ this.gi = new Uint8Array(N); this.ammo = new Uint8Array(N); this.hero = new Uint8Array(N);
    this.pend = new Int32Array(KIND_COUNT); /* promised to craft and queues that have not unloaded yet */ this.counts = new Int32Array(KIND_COUNT); this.lost = new Int32Array(KIND_COUNT); this.free = []; this.nfree = new Int32Array(KIND_COUNT);
    for (let k = 0; k < KIND_COUNT; k++) { const o = this.off[k], c = this.caps[k], f = new Int32Array(c); for (let i = 0; i < c; i++) { f[i] = o + c - 1 - i; this.kind[o + i] = k; this.tm[o + i] = TEAM[k] === 1 ? 1 : 0; } this.free.push(f); this.nfree[k] = c; }
    this.gHead = new Int32Array(GN * GN).fill(-1); this.next = new Int32Array(N); this.aHead = new Int32Array(AN * AN * AY).fill(-1);
    // delayed effects
    this.qh = new Int32Array(QB).fill(-1); this.qn = new Int32Array(QN); this.qf = 0; for (let i = 0; i < QN; i++) this.qn[i] = i + 1 < QN ? i + 1 : -1;
    this.qt = new Int32Array(QN); this.qg = new Uint16Array(QN); this.qk = new Uint8Array(QN); this.qx = new Float32Array(QN); this.qy = new Float32Array(QN); this.qz = new Float32Array(QN); this.qd = new Float32Array(QN); this.qr = new Float32Array(QN); this.qa = new Float32Array(QN); this.qb = new Float32Array(QN); this.qc = new Float32Array(QN);
    this.tick = 0; this.heat = new Float32Array(HN * HN); this.waves = []; this.shotN = 0; this.boomN = 0; this.chipN = 0; this.deathN = 0; this.craterN = 0; this.sparkN = 0; this.missN = 0; this.shieldN = 0;
    this.onKill = null; doubles(this, 'chipN', 'craterN'); // onKill: set by Combat
  }
  begin() { this.tick++; this.shotN = this.boomN = this.deathN = this.sparkN = this.missN = this.shieldN = 0; this.chipN = Math.max(0, this.chipN - 1.3); if (this.craterN > 0) this.craterN -= .05;
    if (this.tick % 10 === 0) { const h = this.heat; for (let i = 0; i < h.length; i++) h[i] = h[i] < .02 ? 0 : h[i] * .955; } }
  alloc(k) { const n = this.nfree[k]; if (!n) return -1; const i = this.free[k][n - 1]; this.nfree[k] = n - 1; this.st[i] = ST_ALIVE; this.fresh[i] = 1; this.gen[i]++; this.hp[i] = HP[k]; this.vx[i] = this.vy[i] = this.vz[i] = 0; this.yaw[i] = this.aim[i] = this.pitch[i] = 0; this.mode[i] = this.sub[i] = 0; this.tmr[i] = this.cd[i] = this.t2[i] = this.fire[i] = this.hurtT[i] = this.stun[i] = this.run[i] = 0; this.ph[i] = rnd() * 6.283; this.tgt[i] = -1; this.grp[i] = -1; this.dep[i] = -1; this.ammo[i] = 0; this.hero[i] = 0; this.counts[k]++; return i; }
  release(i) { if (!this.st[i]) return; const k = this.kind[i]; if (this.st[i] === ST_ALIVE) this.counts[k]--; this.st[i] = ST_FREE; this.gen[i]++; this.grp[i] = -1; this.free[k][this.nfree[k]++] = i; const o = i * STRIDE; this.world.U[o + 7] = 0; }
  // ---------- hashes ----------
  buildGround() { const h = this.gHead, nx = this.next, X = this.x, Z = this.z, st = this.st; h.fill(-1); for (let p = 0; p < 2; p++) for (let i = this.off[p ? K.H_TRUCK : K.A_TROOP], e = p ? this.N : this.off[K.CIV_CAR + 1]; i < e; i++) if (st[i] === 1) { const c = (((Z[i] + HALF) >> 3) & GM1) * GN + (((X[i] + HALF) >> 3) & GM1); nx[i] = h[c]; h[c] = i; } }
  buildAir() { const h = this.aHead; h.fill(-1); this._ins(this.off[0], this.off[1]); this._ins(this.off[K.A_DROPSHIP], this.off[K.H_HELI + 1]); this._ins(this.off[K.H_TRANSPORT], this.off[K.H_CARGO + 1]); }
  _ins(a, b) { const h = this.aHead, nx = this.next, X = this.x, Y = this.y, Z = this.z, st = this.st; for (let i = a; i < b; i++) if (st[i] === 1) { const cx = (X[i] + HALF) >> 6, cz = (Z[i] + HALF) >> 6, cy = Y[i] >> 6; if (cy < 0 || cy >= AY) { nx[i] = -1; continue; } const c = (cy * AN + (cz & 63)) * AN + (cx & 63); nx[i] = h[c]; h[c] = i; } }
  addHeat(x, z, a) { const ix = (x + HALF) >> 6, iz = (z + HALF) >> 6; if (ix < 0 || iz < 0 || ix >= HN || iz >= HN) return; const i = iz * HN + ix, h = this.heat; if ((h[i] += a) > 12) h[i] = 12; }
  heatAt(x, z) { const ix = (x + HALF) >> 6, iz = (z + HALF) >> 6; return ix < 0 || iz < 0 || ix >= HN || iz >= HN ? 0 : this.heat[iz * HN + ix]; }
  // ---------- damage ----------
  hurt(i, dmg, vx, vy, vz) { if (this.st[i] !== 1) return; this.hurtT[i] = 3; if ((this.hp[i] -= dmg) <= 0) this.kill(i, vx, vy, vz); }
  kill(i, vx = 0, vy = 0, vz = 0) { if (this.st[i] !== 1) return; const k = this.kind[i]; this.st[i] = ST_DYING; this.counts[k]--; this.lost[k]++;
    if (this.deathN++ < 260) this.emit(EV.UNIT_DEATH, this.x[i], this.y[i], this.z[i], k, i, vx || this.vx[i], vy || this.vy[i], vz || this.vz[i]);
    this.onKill(i, k, vx, vy, vz); }
  // schedule: type 0 = direct hit on unit, 1 = explosion at point (r = blast radius, a = chip buildings), 2 = spark, 3 = ship hit
  later(sec, type, tgt, x, y, z, dmg, r = 0, a = 0, b = 0, c = 0) { const q = this.qf; if (q < 0) return; let t = (sec * 20 + .5) | 0; t = t < 1 ? 1 : t > QB - 2 ? QB - 2 : t; this.qf = this.qn[q]; const s = (this.tick + t) % QB; this.qn[q] = this.qh[s]; this.qh[s] = q;
    this.qk[q] = type; this.qt[q] = tgt; if (type === 0) this.qg[q] = this.gen[tgt]; this.qx[q] = x; this.qy[q] = y; this.qz[q] = z; this.qd[q] = dmg; this.qr[q] = r; this.qa[q] = a; this.qb[q] = b; this.qc[q] = c; }
  runQueue() { const s = this.tick % QB; let q = this.qh[s]; this.qh[s] = -1; while (q >= 0) { const nx = this.qn[q], t = this.qk[q], i = this.qt[q];
      if (t === 0) { if (this.gen[i] === this.qg[q] && this.st[i] === 1) this.hurt(i, this.qd[q], this.qx[q], this.qy[q], this.qz[q]); }
      else if (t === 1) this.boom(this.qx[q], this.qy[q], this.qz[q], this.qr[q], this.qd[q], this.qb[q], this.qa[q], this.qc[q]);
      else if (t === 2) this.spark(this.qx[q], this.qy[q], this.qz[q], this.qr[q], this.qb[q]);
      else if (t === 4) this.world.combat.heavies.hit(i, this.qd[q], this.qx[q], this.qy[q], this.qz[q]);
      else if (t === 3) this.world.combat.air.shipHit(i, this.qd[q], this.qx[q], this.qy[q], this.qz[q]);
      this.qn[q] = this.qf; this.qf = q; q = nx; } }
  spark(x, y, z, size, mat) { if (this.sparkN++ < 200) this.emit(EV.SPARK, x, y, z, size, mat); }
  shot(x0, y0, z0, x1, y1, z1, kind, spd, hit) { if (this.shotN++ < 1500) this.emit(EV.SHOT, x0, y0, z0, x1, y1, z1, kind, spd, hit, 0, rnd() * .045); }
  // explosion: visuals + unit damage + optional building chip. chip = structural damage (0 none)
  boom(x, y, z, r, dmg, ekind, chip = 0, vis = 0) { const gy = this.D.walkHeight(x, z), ground = y < gy + 4; if (this.boomN++ < 260) this.emit(EV.EXPLOSION, x, y, z, vis || r * .8, ekind, ground ? 1 : 0); if (dmg > 0 && y < gy + r + 40) this.blast(x, y, z, r, dmg); if (chip > 0) this.chip(x, y, z, Math.min(r, 12), chip); this.addHeat(x, z, .25 + r * .05); }
  chip(x, y, z, r, dmg, dx = 0, dy = 0, dz = 0) { if (this.chipN >= 10) return false; if (y > this.D.topAt(x, z) + r) return false; this.chipN += 1; this.D.explode(x, y, z, r, dmg, dx, dy, dz, CAUSE.IMPACT); return true; }
  crater(x, z, r, d) { if (this.craterN > 2) return; const m = maskAt(this.city, x, z); if (m === M.WATER || m === M.DECK || m === M.OUT || m === M.BUILDING) return; const y = groundHeight(this.city, x, z); if (y < 1.5) return; this.craterN += 1; this.emit(EV.CRATER, x, y, z, r, d); } // World applies CRATER events to the sim terrain at the end of the tick
  // How far a blast of radius r kills infantry in the open. Beyond it men scatter, inside it survivors are knocked down.
  reach(r) { return r < 6 ? r * 1.45 + 1.2 : r < 14 ? r * 1.4 : r < 40 ? r * 1.22 : r * 1.08; }
  // generic area damage to units (not structures); military bases underneath suffer as well
  blast(x, y, z, r, dmg) { this.world.combat?.theatre.hitBase(x, z, r, dmg); const X = this.x, Y = this.y, Z = this.z, st = this.st, r2 = r * r;
    if (r > 160) { for (let i = 0; i < this.N; i++) if (st[i] === 1) { const dx = X[i] - x, dy = (Y[i] - y) * .7, dz = Z[i] - z, d2 = dx * dx + dy * dy + dz * dz; if (d2 < r2) { const k = this.kind[i]; if (k === K.H_TROOP || k === K.A_TROOP) this._inf(i, dx, dz, Math.sqrt(d2), r, dmg); else this._bl(i, dx, dz, Math.sqrt(d2), r, dmg); } } return; }
    const L = this.reach(r), S = L + Math.min(26, 5 + L * .55), S2 = S * S, x0 = (x - S + HALF) >> 3, x1 = (x + S + HALF) >> 3, z0 = (z - S + HALF) >> 3, z1 = (z + S + HALF) >> 3, h = this.gHead, nx = this.next, kd = this.kind;
    for (let cz = z0; cz <= z1; cz++) for (let cx = x0; cx <= x1; cx++) for (let i = h[(cz & GM1) * GN + (cx & GM1)], g = 0; i >= 0 && g < 400; g++) { const n = nx[i]; if (st[i] === 1) { const dx = X[i] - x, dy = Y[i] - y, dz = Z[i] - z, d2 = dx * dx + dy * dy * .5 + dz * dz; if (d2 < S2) { const k = kd[i]; if (k === K.H_TROOP || k === K.A_TROOP) this._inf(i, dx, dz, Math.sqrt(d2), L, dmg); else if (d2 < r2) this._bl(i, dx, dz, Math.sqrt(d2), r, dmg); } } i = n; }
    if (r >= 40) for (let k = 0; k < KIND_COUNT; k++) if (IS_AIR[k]) for (let i = this.off[k]; i < this.off[k + 1]; i++) if (st[i] === 1) { const dx = X[i] - x, dy = Y[i] - y, dz = Z[i] - z, d2 = dx * dx + dy * dy + dz * dz; if (d2 < r2) this._bl(i, dx, dz, Math.sqrt(d2), r, dmg); } }
  _bl(i, dx, dz, d, r, dmg) { const f = 1 - .75 * d / r, D = dmg * f, k = Math.min(26, 5 + D * .06) / (d + .5); this.hurt(i, D, dx * k, 3 + Math.min(15, D * .05) + rnd() * 4, dz * k);
    if (this.st[i] === 1 && D > 55 && !IS_AIR[this.kind[i]] && this.kind[i] !== K.A_WALKER && this.kind[i] !== K.A_POD) { /* survivor: shoved, hops on its suspension */ const p = Math.min(7, D * .028) / (d + 1); this.vx[i] += dx * p; this.vz[i] += dz * p; this.vy[i] += Math.min(6, D * .022); this.yaw[i] += (rnd() - .5) * Math.min(.5, D * .0015); } }
  // infantry in a blast: dead men fly, survivors go down, the rest run for it. L = lethal reach
  _inf(i, dx, dz, d, L, dmg) { const n = 1 / (d + .3); if (d < L) { const u = d / L, D = dmg * (1 - .85 * u * Math.sqrt(u)), p = Math.min(1, D / 420), v = (4 + 9 * p + Math.min(9, L * .16)) * (1 - .35 * u) * (.7 + .6 * rnd()), up = 4.5 + (6.5 * p + Math.min(5, L * .07)) * (1.1 - .5 * u) + rnd() * 3; if (D > 0) this.hurt(i, D, dx * n * v, up, dz * n * v); if (this.st[i] === 1 && !this.mode[i]) { this.stun[i] = Math.max(this.stun[i], .9 + rnd() * 1.4 + p); this.run[i] = 0; this.vx[i] = dx * n * v * .55; this.vz[i] = dz * n * v * .55; } return; }
    if (this.run[i] > 0 || this.stun[i] > 0 || this.mode[i] || dmg < 40) return; if (rnd() < .22) { this.stun[i] = .5 + rnd() * .8; this.vx[i] = this.vz[i] = 0; return; } const a = (rnd() - .5) * 1.5, c = Math.cos(a) * n, s = Math.sin(a) * n; this.run[i] = .7 + rnd() * 1.1; this.rx[i] = (dx * c - dz * s) * 7.2; this.rz[i] = (dx * s + dz * c) * 7.2; }
  // city-killer front: progressively kills / flings units as it passes
  wave(x, z, maxR, dur, strength = 1) { this.world.combat?.theatre.waveBase(x, z, maxR, dur, strength); this.waves.push({ x, z, maxR, dur, s: strength, t: 0, r: 0 }); }
  tickWaves(dt) { for (let w = this.waves.length - 1; w >= 0; w--) { const W = this.waves[w]; W.t += dt; const r1 = blastRadius(W.t, W.maxR, W.dur), r0 = W.r; W.r = r1; const a = r0 * r0, b = r1 * r1, st = this.st, X = this.x, Y = this.y, Z = this.z;
      for (let i = 0; i < this.N; i++) { if (st[i] !== 1) continue; const dx = X[i] - W.x, dz = Z[i] - W.z, d2 = dx * dx + dz * dz; if (d2 > b || d2 < a) continue; const d = Math.sqrt(d2) + .1, u = d / W.maxR, air = IS_AIR[this.kind[i]]; let p = W.s * (1.25 - u * .75);
        if (air) { const hgt = 420 * (1 - u) + 60; if (Y[i] > hgt) continue; p *= .8; } else if (this.kind[i] === K.A_WALKER) p *= .7; if (rnd() < p) { const v = 45 * (1.1 - u) + 8; this.kill(i, dx / d * v, 8 + rnd() * 22 * (1.2 - u), dz / d * v); } else { this.hurtT[i] = 3; if (!air) this.stun[i] = 1 + rnd() * 2; } }
      const hr = W.maxR + 300; for (let j = 0; j < HN * HN; j++) { const dx = (j % HN) * HC - HALF + 32 - W.x, dz = ((j / HN) | 0) * HC - HALF + 32 - W.z; if (dx * dx + dz * dz < hr * hr) this.heat[j] = Math.max(this.heat[j], 8); }
      if (W.t >= W.dur) { this.waves[w] = this.waves[this.waves.length - 1]; this.waves.pop(); } } }
}
