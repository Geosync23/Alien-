// Main-thread height raster of everything standing (4 m texels). Camera collision and cinematic line-of-sight use it.
import { HALF, MASK_N as N, MASK_CELL as CELL, CW, CH, EV, EV_STRIDE } from '../shared/const.js';
import { surfaceHeight } from '../shared/cityutil.js'; import { buildMassing } from '../structures/massing.js';
// Sparse: only the 4x4 texel tiles a building touches are stored, found through one bit per tile plus a running count (rank). One byte per texel, 0 = nothing,
// otherwise height = v*v/110: 0.3 m steps at 3 m, 2 m at 100 m, up to 591 m. 2.5 MB on the megacity.
const TN = Math.ceil(N / 4), Q = 110, enc = y => Math.max(1, Math.min(255, Math.round(Math.sqrt(Math.max(0, y) * Q)))), DEC = Float32Array.from({ length: 256 }, (_, v) => v ? v * v / Q : -1e3);
const pop = v => { v -= v >>> 1 & 0x55555555; v = (v & 0x33333333) + (v >>> 2 & 0x33333333); return Math.imul(v + (v >>> 4) & 0x0f0f0f0f, 0x01010101) >>> 24; };
export class Skyline {
  constructor(city) {
    this.city = city; const B = this.B = city.buildings, n = B.count, W = this.bits = new Int32Array(Math.ceil(TN * TN / 32)), K = this.rank = new Int32Array(W.length); let nt = 0;
    for (let b = 0; b < n; b++) this._cols(b, t => { W[t >> 5] |= 1 << (t & 31); }, true); for (let i = 0; i < W.length; i++) { K[i] = nt; nt += pop(W[i]); } const H = this.h = new Uint8Array(nt << 4);
    this.top = new Float32Array(n); this.tall = []; // tall: building ids over 60 m, tallest first
    for (let b = 0; b < n; b++) {
      let occ; try { occ = buildMassing(B, b); } catch { occ = null; } const nx = B.nx[b], ny = B.ny[b], nz = B.nz[b], base = B.y[b]; let top = 0;
      this._cols(b, (i, ix, iz) => { let t = 0; if (occ) { for (let iy = ny - 1; iy >= 0; iy--) if (occ[ix + nx * (iz + nz * iy)]) { t = iy + 1; break; } } else t = ny; if (t > top) top = t; const y = t ? enc(base + t * CH) : 0; if (y > H[i]) H[i] = y; });
      this.top[b] = base + top * CH; if (top * CH > 60) this.tall.push(b);
    }
    this.tall.sort((a, b) => this.top[b] - this.top[a]);
  }
  _cols(b, f, tiles = false) { const B = this.B, c = Math.cos(B.rot[b]), s = Math.sin(B.rot[b]), nx = B.nx[b], nz = B.nz[b]; // 2x2 samples per 7 m cell, enough for a 4 m raster
    for (let iz = 0; iz < nz * 2; iz++) for (let ix = 0; ix < nx * 2; ix++) { const lx = (ix * .5 + .25 - nx / 2) * CW, lz = (iz * .5 + .25 - nz / 2) * CW; const i = this.idx(B.x[b] + lx * c + lz * s, B.z[b] - lx * s + lz * c, tiles); if (i >= 0) f(i, ix >> 1, iz >> 1); } }
  idx(x, z, tiles = false) { const ix = ((x + HALF) / CELL) | 0, iz = ((z + HALF) / CELL) | 0; if (x < -HALF || z < -HALF || ix >= N || iz >= N) return -1; const t = (iz >> 2) * TN + (ix >> 2); if (tiles) return t; const w = this.bits[t >> 5], m = 1 << (t & 31); return w & m ? (this.rank[t >> 5] + pop(w & m - 1) << 4) + ((iz & 3) << 2) + (ix & 3) : -1; }
  /** highest standing thing at a point, never below ground/deck/water */
  at(x, z) { const i = this.idx(x, z), g = Math.max(0, surfaceHeight(this.city, x, z)); return i < 0 ? g : Math.max(g, DEC[this.h[i]]); }
  built(x, z) { const i = this.idx(x, z); return i < 0 ? -1e3 : DEC[this.h[i]]; }
  /** highest within a small radius: used to keep a clearance around the lens */
  near(x, z, r) { let m = this.at(x, z); const s = Math.max(CELL, r / 2); for (let a = -r; a <= r + .01; a += s) for (let b = -r; b <= r + .01; b += s) if (a * a + b * b <= r * r * 1.1) m = Math.max(m, this.at(x + a, z + b)); return m; }
  cap(b, y) { const H = this.h, q = enc(y); this._cols(b, i => { if (H[i] > q) H[i] = q; }); this.top[b] = Math.min(this.top[b], y); }
  /** fraction 0..1 of the segment that is clear (1 = unobstructed) */
  ray(x0, y0, z0, x1, y1, z1, pad = 0) { const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0, l = Math.hypot(dx, dz), n = Math.min(900, Math.ceil(l / 3.4)); for (let k = 1; k <= n; k++) { const t = k / n; if (y0 + dy * t < this.at(x0 + dx * t, z0 + dz * t) + pad) return (k - 1) / n; } return 1; }
  onEvents(ev, n) { const B = this.B; for (let i = 0; i < n; i++) { const o = i * EV_STRIDE, t = ev[o]; if (t === EV.COLLAPSE) { const b = ev[o + 1] | 0, l = ev[o + 2] | 0; this.cap(b, B.y[b] + (l ? l * CH : 4)); } else if (t === EV.BUILDING_GONE) { const b = ev[o + 1] | 0; this.cap(b, B.y[b] + 3); } } }
}
