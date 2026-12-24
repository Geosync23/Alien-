// Pure helpers over the city data. Shared by worker and renderer so both sides agree exactly.
import { HALF, CW, CH, M, SEG } from './const.js';
// Terrain: regular grid, two triangles per cell split along the (0,0)-(1,1) diagonal — MATCH THIS in the ground mesh.
export function groundHeight(city, x, z) {
  const t = city.terrain, n = t.n; let fx = (x + HALF) / t.cell, fz = (z + HALF) / t.cell;
  fx = fx < 0 ? 0 : fx > n - 1.001 ? n - 1.001 : fx; fz = fz < 0 ? 0 : fz > n - 1.001 ? n - 1.001 : fz;
  const ix = fx | 0, iz = fz | 0; fx -= ix; fz -= iz; const i = iz * n + ix, h = t.h, a = h[i], d = h[i + n + 1];
  return fx > fz ? a + (h[i + 1] - a) * fx + (d - h[i + 1]) * fz : a + (h[i + n] - a) * fz + (d - h[i + n]) * fx;
}
export function maskAt(city, x, z) { const m = city.mask, n = m.n; const ix = ((x + HALF) / m.cell) | 0, iz = ((z + HALF) / m.cell) | 0; if (x < -HALF || z < -HALF || ix >= n || iz >= n) return M.OUT; return m.kind[iz * n + ix]; }
// bridge/quay deck height of mask cell (ix,iz). Classic: full raster. Metro: city.deck {row,col,y}, only DECK cells, sorted columns per row, centimetres.
export function deckHeight(city, ix, iz) { if (city.deckY) return city.deckY[iz * city.mask.n + ix]; const D = city.deck; let a = D.row[iz], b = D.row[iz + 1] - 1; while (a <= b) { const m = (a + b) >> 1, c = D.col[m]; if (c === ix) return D.y[m] / 100; if (c < ix) a = m + 1; else b = m - 1; } return groundHeight(city, ix * city.mask.cell - HALF + 2, iz * city.mask.cell - HALF + 2); }
// walk/drive height: road decks over water, otherwise terrain
export function surfaceHeight(city, x, z) { const m = city.mask, n = m.n; const ix = ((x + HALF) / m.cell) | 0, iz = ((z + HALF) / m.cell) | 0;
  if (ix >= 0 && iz >= 0 && ix < n && iz < n) { const i = iz * n + ix; if (m.kind[i] === M.DECK) return deckHeight(city, ix, iz); } return groundHeight(city, x, z); }
export function applyCrater(city, x, z, r, depth) { const t = city.terrain, n = t.n, c = t.cell; const R = r * 1.5;
  const x0 = Math.max(0, Math.ceil((x - R + HALF) / c)), x1 = Math.min(n - 1, Math.floor((x + R + HALF) / c)), z0 = Math.max(0, Math.ceil((z - R + HALF) / c)), z1 = Math.min(n - 1, Math.floor((z + R + HALF) / c));
  for (let iz = z0; iz <= z1; iz++) for (let ix = x0; ix <= x1; ix++) { const d = Math.hypot(ix * c - HALF - x, iz * c - HALF - z) / r; if (d >= 1.5) continue;
    const k = iz * n + ix, o = t.h[k]; t.h[k] = Math.max(o + (d < 1 ? -depth * (1 - d * d) + depth * .12 * d * d : depth * .12 * (1.5 - d) * 2), Math.min(o, -6)); } // repeated strikes stop at -6 m

  return [x0, z0, x1, z1]; }
// building-local <-> world. Local origin = footprint centre at base; cell (ix,iy,iz) spans [ix*CW - nx*CW/2, ...]
export function toLocal(B, b, x, z, out) { const c = Math.cos(B.rot[b]), s = Math.sin(B.rot[b]), dx = x - B.x[b], dz = z - B.z[b]; out[0] = dx * c - dz * s; out[1] = dx * s + dz * c; return out; }
export function toWorld(B, b, lx, lz, out) { const c = Math.cos(B.rot[b]), s = Math.sin(B.rot[b]); out[0] = B.x[b] + lx * c + lz * s; out[1] = B.z[b] - lx * s + lz * c; return out; }
export function cellIndex(B, b, ix, iy, iz) { return ix + B.nx[b] * (iz + B.nz[b] * iy); }
// renderer-side twin of Destruct.breakSeg's mask change: a broken bridge/highway span no longer carries anything
export function clearDeck(city, i) { const S = city.segs, m = city.mask; if (S.kind[i] !== SEG.BRIDGE && S.kind[i] !== SEG.HIGHWAY) return; const s = Math.sin(S.rot[i]), c = Math.cos(S.rot[i]), L = S.len[i] / 2, W = S.width[i] / 2; for (let a = -L; a <= L; a += 2) for (let b = -W; b <= W; b += 2) { const x = S.x[i] + s * a + c * b, z = S.z[i] + c * a - s * b, ix = ((x + HALF) / m.cell) | 0, iz = ((z + HALF) / m.cell) | 0; if (ix < 0 || iz < 0 || ix >= m.n || iz >= m.n) continue; const k = iz * m.n + ix; if (m.kind[k] === M.DECK) m.kind[k] = groundHeight(city, x, z) < (city.waterLevel || 0) ? M.WATER : M.ROAD; } }
export { CW, CH, HALF };
