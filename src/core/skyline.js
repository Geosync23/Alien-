// Main-thread height raster of everything standing (4 m texels). Camera collision and cinematic line-of-sight use it.
import { HALF, MASK_N as N, MASK_CELL as CELL, CW, CH, EV, EV_STRIDE } from '../shared/const.js';
import { surfaceHeight } from '../shared/cityutil.js'; import { buildMassing } from '../structures/massing.js';
const U = .05, NONE = -20000; // stored as Int16 in 5 cm steps: 2 MB classic, 10 MB metro
export class Skyline {
  constructor(city) {
    this.city = city; const B = this.B = city.buildings, n = B.count, H = this.h = new Int16Array(N * N).fill(NONE);
    this.top = new Float32Array(n); this.tall = []; // tall: building ids over 60 m, tallest first
    for (let b = 0; b < n; b++) {
      let occ; try { occ = buildMassing(B, b); } catch { occ = null; } const nx = B.nx[b], ny = B.ny[b], nz = B.nz[b], base = B.y[b]; let top = 0;
      this._cols(b, (i, ix, iz) => { let t = 0; if (occ) { for (let iy = ny - 1; iy >= 0; iy--) if (occ[ix + nx * (iz + nz * iy)]) { t = iy + 1; break; } } else t = ny; if (t > top) top = t; const y = t ? Math.round((base + t * CH) / U) : NONE; if (y > H[i]) H[i] = y; });
      this.top[b] = base + top * CH; if (top * CH > 60) this.tall.push(b);
    }
    this.tall.sort((a, b) => this.top[b] - this.top[a]);
  }
  _cols(b, f) { const B = this.B, c = Math.cos(B.rot[b]), s = Math.sin(B.rot[b]), nx = B.nx[b], nz = B.nz[b]; // 2x2 samples per 7 m cell, enough for a 4 m raster
    for (let iz = 0; iz < nz * 2; iz++) for (let ix = 0; ix < nx * 2; ix++) { const lx = (ix * .5 + .25 - nx / 2) * CW, lz = (iz * .5 + .25 - nz / 2) * CW; const i = this.idx(B.x[b] + lx * c + lz * s, B.z[b] - lx * s + lz * c); if (i >= 0) f(i, ix >> 1, iz >> 1); } }
  idx(x, z) { const ix = ((x + HALF) / CELL) | 0, iz = ((z + HALF) / CELL) | 0; return x < -HALF || z < -HALF || ix >= N || iz >= N ? -1 : iz * N + ix; }
  /** highest standing thing at a point, never below ground/deck/water */
  at(x, z) { const i = this.idx(x, z), g = Math.max(0, surfaceHeight(this.city, x, z)); return i < 0 ? g : Math.max(g, this.h[i] * U); }
  built(x, z) { const i = this.idx(x, z); return i < 0 ? -1e3 : this.h[i] * U; }
  /** highest within a small radius: used to keep a clearance around the lens */
  near(x, z, r) { let m = this.at(x, z); const s = Math.max(CELL, r / 2); for (let a = -r; a <= r + .01; a += s) for (let b = -r; b <= r + .01; b += s) if (a * a + b * b <= r * r * 1.1) m = Math.max(m, this.at(x + a, z + b)); return m; }
  cap(b, y) { const H = this.h, q = Math.round(y / U); this._cols(b, i => { if (H[i] > q) H[i] = q; }); this.top[b] = Math.min(this.top[b], y); }
  /** fraction 0..1 of the segment that is clear (1 = unobstructed) */
  ray(x0, y0, z0, x1, y1, z1, pad = 0) { const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0, l = Math.hypot(dx, dz), n = Math.min(900, Math.ceil(l / 3.4)); for (let k = 1; k <= n; k++) { const t = k / n; if (y0 + dy * t < this.at(x0 + dx * t, z0 + dz * t) + pad) return (k - 1) / n; } return 1; }
  onEvents(ev, n) { const B = this.B; for (let i = 0; i < n; i++) { const o = i * EV_STRIDE, t = ev[o]; if (t === EV.COLLAPSE) { const b = ev[o + 1] | 0, l = ev[o + 2] | 0; this.cap(b, B.y[b] + (l ? l * CH : 4)); } else if (t === EV.BUILDING_GONE) { const b = ev[o + 1] | 0; this.cap(b, B.y[b] + 3); } } }
}
