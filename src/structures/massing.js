// Deterministic building massing. Pure. Used by both the sim (Destruct) and the renderer, which must agree cell for cell.
// buildMassing(B,b) -> Uint8Array(nx*ny*nz) occupancy, index ix + nx*(iz + nz*iy).
// shapeOf(B,b)      -> how the renderer bends the cell lattice (round towers, stadium ellipse, dome, taper) and what the variant is.
import { STYLE, CW, CH, MASK_N } from '../shared/const.js';
import { mulberry } from '../shared/rng.js';

const S = STYLE;
export const VAR = { FULL: 0, L: 1, U: 2, COURT: 3, SETBACK: 4, PODIUM: 5, CHAMFER: 6, SHIFT: 7, ROUND: 8, TWIN: 9, NOTCH: 10, TERRACE: 11, STILTS: 12, H: 13, CIVIC: 14, CAPITOL: 20, SPIRE: 21, STADIUM: 22, STATION: 23, CHURCH: 30, SCHOOL: 31, HOSPITAL: 32, TWIST: 33, SLOT: 34, BUNDLE: 35, WEDGE: 36, OFFSLAB: 37, MALL: 38, GARAGE: 39 };

// pick a variant from style + seed. Shared by massing and shape so they never disagree.
export function variantOf(style, seed, nx, ny, nz) {
  const R = mulberry(seed * 7919 + style * 131 + 5), r = R(), mn = Math.min(nx, nz), mx = Math.max(nx, nz);
  switch (style) {
    case S.HOUSE: return mn >= 2 && mx >= 3 && r < .5 ? VAR.L : VAR.FULL;
    case S.ROWHOUSE: case S.RETAIL: case S.PARKING: case S.WAREHOUSE: return mn >= 5 && style === S.RETAIL && r < .35 ? VAR.L : VAR.FULL;
    case S.APARTMENT: if (mn >= 5 && r < .3) return VAR.COURT; if (mn >= 3 && r < .5) return VAR.L; if (mn >= 4 && r < .68) return VAR.U; if (ny >= 3 && mx >= 4 && r < .85) return VAR.TERRACE; return VAR.FULL;
    case S.OFFICE_GLASS: if (mn >= 4 && ny >= 5 && r < .3) return VAR.PODIUM; if (mn >= 4 && r < .45) return VAR.ROUND; if (mn >= 4 && r < .6) return VAR.CHAMFER; if (mn >= 4 && ny >= 6 && r < .78) return VAR.SHIFT; if (mn >= 4 && r < .9) return VAR.L; return VAR.FULL;
    case S.OFFICE_STONE: if (mn >= 5 && r < .3) return VAR.COURT; if (mn >= 4 && r < .6) return VAR.U; if (mn >= 4 && ny >= 4 && r < .85) return VAR.SETBACK; if (mn >= 5) return VAR.H; return VAR.FULL;
    case S.TOWER_GLASS: if (mn >= 4 && r < .24) return VAR.ROUND; if (mx >= 6 && mn >= 3 && r < .4) return VAR.TWIN; if (mn >= 4 && r < .62) return VAR.PODIUM; if (mn >= 4 && r < .76) return VAR.SHIFT; if (mn >= 4 && r < .9) return VAR.CHAMFER; return mn >= 4 ? VAR.SETBACK : VAR.FULL;
    case S.TOWER_DECO: return mn >= 4 ? (r < .8 ? VAR.SETBACK : VAR.NOTCH) : VAR.FULL;
    case S.BRUTALIST: if (mn >= 4 && ny >= 4 && r < .35) return VAR.STILTS; if (mx >= 4 && ny >= 3 && r < .75) return VAR.TERRACE; if (mn >= 4) return VAR.H; return VAR.FULL;
    case S.CIVIC: return VAR.CIVIC;
    case S.SUBURB: return mx >= 3 && ny >= 2 ? VAR.GARAGE : mn >= 2 && r < (mx >= 3 ? .6 : .3) ? VAR.L : VAR.FULL; case S.FARMHOUSE: return mx >= 3 && mn >= 2 && r < .5 ? VAR.L : VAR.FULL; case S.SILO: return mn >= 2 ? VAR.ROUND : VAR.FULL;
    case S.CHURCH: return VAR.CHURCH; case S.SCHOOL: return mn >= 4 ? VAR.SCHOOL : VAR.FULL; case S.MALL: return mn >= 6 && ny >= 2 ? VAR.MALL : VAR.FULL; case S.HOSPITAL: return mn >= 4 && ny >= 4 ? VAR.HOSPITAL : VAR.FULL; case S.SLAB: return ny >= 5 && mn >= 2 && r < .3 ? VAR.STILTS : VAR.FULL;
    case S.TOWER_MODERN: return mn < 3 ? VAR.FULL : mn >= 4 && r < .22 ? VAR.CHAMFER : r < .4 && nx === nz ? VAR.TWIST : mn >= 5 && r < .62 ? VAR.SLOT : r < .8 ? VAR.BUNDLE : VAR.WEDGE; case S.TOWER_TWINSLAB: return nx >= 3 && nz >= 3 ? VAR.OFFSLAB : VAR.FULL;
    case S.LM_CAPITOL: return VAR.CAPITOL; case S.LM_SPIRE: return VAR.SPIRE; case S.LM_STADIUM: return VAR.STADIUM; case S.LM_STATION: return VAR.STATION;
  } return VAR.FULL;
}

export function capitolInfo(nx, ny, nz) { // everything in cells
  const base = Math.max(2, Math.round(ny * .32)), drum = base + Math.max(1, Math.round(ny * .22)), R = Math.max(1.5, Math.min(nx, nz) * .3);
  return { base, drum, R, cx: nx / 2, cz: nz / 2, H: ny - drum };
}
export function spireInset(nx, ny, nz, iy) { const t = iy / ny, m = Math.min(nx, nz) / 2 - (Math.min(nx, nz) & 1 ? .5 : 1); return Math.max(0, Math.floor(Math.pow(t, 1.35) * (m + .6))); }

export function shapeOf(B, b) {
  const nx = B.nx[b], ny = B.ny[b], nz = B.nz[b], style = B.style[b], seed = B.seed[b], v = variantOf(style, seed, nx, ny, nz), r = mulberry(seed * 31 + 7)();
  const s = { v, round: 0, taper: 0, podium: 0, r };
  if (v === VAR.ROUND) { s.round = 1; s.podium = ny > 8 && r < .6 ? 1 + (r < .3 ? 1 : 0) : 0; if (style === S.TOWER_GLASS && r > .55) s.taper = .22; }
  else if (v === VAR.TWIST) { s.twist = (r < .5 ? -1 : 1) * (.55 + .5 * r); s.taper = .12; }
  else if (v === VAR.CHAMFER && style === S.TOWER_MODERN) { s.round = 3; s.taper = .12 + .3 * r; }
  else if (v === VAR.CHAMFER) { s.round = 3; if (style === S.TOWER_GLASS && r > .4) s.taper = .28; }
  else if (v === VAR.FULL && ny >= 7 && (style === S.TOWER_DECO || (style === S.OFFICE_STONE && r < .4) || (style === S.TOWER_GLASS && r < .5) || (style === S.OFFICE_GLASS && r < .25))) { // sub-cell setbacks for slim plans (visual only)
    const deco = style === S.TOWER_DECO, n = deco && ny > 12 ? 3 : deco || ny > 14 ? 2 : 1; s.steps = []; let y = Math.round(ny * (deco ? .42 + .2 * r : .62 + .5 * (r % .4))), k = 1; for (let i = 0; i < n && y < ny; i++) { k *= deco ? .84 : .8; s.steps.push(y, k); y += Math.max(1, Math.round((ny - y) * .5)); } }
  else if (v === VAR.FULL && style === S.TOWER_GLASS) s.taper = .16;
  else if (v === VAR.CAPITOL) s.round = 4; else if (v === VAR.STADIUM) s.round = 2;
  else if (v === VAR.SPIRE) { s.round = 5; s.taper = .14; }
  return s;
}

export function buildMassing(B, b) {
  const nx = B.nx[b], ny = B.ny[b], nz = B.nz[b], style = B.style[b], seed = B.seed[b], o = new Uint8Array(nx * ny * nz);
  const v = variantOf(style, seed, nx, ny, nz), sh = shapeOf(B, b), R = mulberry(seed * 13 + 101); R();
  const box = (x0, x1, y0, y1, z0, z1, val) => { x0 = Math.max(0, x0); y0 = Math.max(0, y0); z0 = Math.max(0, z0); x1 = Math.min(nx, x1); y1 = Math.min(ny, y1); z1 = Math.min(nz, z1); for (let y = y0; y < y1; y++) for (let z = z0; z < z1; z++) o.fill(val, x0 + nx * (z + nz * y), Math.max(x0, x1) + nx * (z + nz * y)); };
  const rad = (y, a, b2, val, lim) => { for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) { const u = (x + .5 - nx / 2) / a, w = (z + .5 - nz / 2) / b2; if (u * u + w * w <= lim) o[x + nx * (z + nz * y)] = val; } };
  const full = () => o.fill(1), a = R(), c = R(), d = R(), e = R();
  const corner = (y0, y1, cx, cz, q, val = 0) => box(q & 1 ? nx - cx : 0, q & 1 ? nx : cx, y0, y1, q & 2 ? nz - cz : 0, q & 2 ? nz : cz, val);
  switch (v) {
    case VAR.FULL: full(); if (ny > 14 && Math.min(nx, nz) >= 3 && style === S.TOWER_GLASS && a < .4) box(0, 1 + (nx >> 1), ny - 1 - (a * 6 | 0), ny, 0, nz, 0); break;
    case VAR.L: { full(); const cx = Math.max(1, Math.min(nx - 1, Math.round(nx * (.35 + .25 * a)))), cz = Math.max(1, Math.min(nz - 1, Math.round(nz * (.35 + .25 * c)))); corner(style === S.OFFICE_GLASS ? 1 : 0, ny, cx, cz, d * 4 | 0); break; }
    case VAR.U: { full(); const w = Math.max(1, Math.round(nx / 3)), dp = Math.max(1, Math.round(nz * (.35 + .25 * a))), y0 = c < .5 && ny > 2 ? 1 : 0, x0 = (nx - w) >> 1; if (d < .5) box(x0, x0 + w, y0, ny, 0, dp, 0); else box(x0, x0 + w, y0, ny, nz - dp, nz, 0); break; }
    case VAR.H: { full(); const w = Math.max(1, nx >> 2), x0 = (nx - w) >> 1, dp = Math.max(1, nz >> 2); box(x0, x0 + w, 1, ny, 0, dp, 0); box(x0, x0 + w, 1, ny, nz - dp, nz, 0); if (ny > 5) { box(0, nx, ny - 1, ny, 0, nz, 0); box(x0 - 1, x0 + w + 1, ny - 1, ny, dp, nz - dp, 1); } break; }
    case VAR.COURT: { full(); const w = nx > 6 ? 2 : Math.max(1, (nx - 2) >> 1), t = nz > 6 ? 2 : Math.max(1, (nz - 2) >> 1); box(w, nx - w, a < .5 && ny > 2 ? 1 : 0, ny, t, nz - t, 0); if (ny > 4 && c < .6) corner(ny - 1, ny, w, t, d * 4 | 0); break; }
    case VAR.SETBACK: { full(); const mn = Math.min(nx, nz), tiers = Math.min((mn - 1) >> 1, ny > 16 ? 3 : ny > 8 ? 2 : 1); let y = Math.max(1, Math.round(ny * (ny > 12 ? .28 + .2 * a : .5 + .3 * a)));
      for (let i = 1; i <= tiers && y < ny; i++) { box(0, nx, y, ny, 0, nz, 0); box(i, nx - i, y, ny, i, nz - i, 1); if (i === 1 && mn >= 6 && c < .6) for (let q = 0; q < 4; q++) corner(y, ny, i + 1, i + 1, q); y += Math.max(1, Math.round((ny - y) * (.4 + .25 * d))); } break; }
    case VAR.PODIUM: { const p = Math.max(1, Math.min(4, Math.round(ny * .12) + (a < .5 ? 1 : 0))); box(0, nx, 0, p, 0, nz, 1); const ix = nx >= 6 ? 1 + (c * 2 | 0) : 1, iz = nz >= 6 ? 1 + (d * 2 | 0) : 1; const sx = nx > 4 && e < .4 ? 1 : 0; box(ix + sx, nx - ix + sx, p, ny, iz, nz - iz, 1); if (nx - 2 * ix >= 4 && nz - 2 * iz >= 4 && ny > 14) box(ix + sx, nx - ix + sx, Math.round(ny * .82), ny, iz, iz + 1, 0); break; }
    case VAR.CHAMFER: full(); for (let q = 0; q < 4; q++) corner(0, ny, 1, 1, q); break;
    case VAR.SHIFT: { const h = Math.round(ny * (.4 + .2 * a)), h2 = Math.round(ny * .78); box(0, nx - 1, 0, h, 0, nz, 1); box(1, nx, h, ny, 0, nz, 1); if (ny > 12) { box(0, nx, h2, ny, 0, nz, 0); box(1, nx, h2, ny, 1, nz, 1); } break; }
    case VAR.ROUND: { for (let y = 0; y < ny; y++) rad(y, nx / 2, nz / 2, 1, 1.02); if (sh.podium) box(0, nx, 0, sh.podium, 0, nz, 1); break; }
    case VAR.TWIN: { const alongX = nx >= nz, L = alongX ? nx : nz, p = Math.max(1, Math.round(ny * (a < .5 ? .12 : .3))), g = L & 1 ? 1 : 2, w = (L - g) / 2, h2 = ny - (c < .5 ? 0 : Math.round(ny * .18)); box(0, nx, 0, p, 0, nz, 1); const put = (i0, i1, h) => alongX ? box(i0, i1, 0, h, 0, nz, 1) : box(0, nx, 0, h, i0, i1, 1); put(0, w, ny); put(w + g, L, h2);
      if (ny > 10) { const by = Math.round(ny * .62); if (alongX) box(w, w + g, by, by + 1, nz >> 1, (nz >> 1) + 1, 1); else box(nx >> 1, (nx >> 1) + 1, by, by + 1, w, w + g, 1); } break; }
    case VAR.NOTCH: { full(); const y = Math.round(ny * .22); for (let q = 0; q < 4; q++) corner(y, ny, 1, 1, q); const y2 = Math.round(ny * .85); box(0, nx, y2, ny, 0, nz, 0); box(1, nx - 1, y2, ny, 1, nz - 1, 1); break; }
    case VAR.TERRACE: { const ax = nx >= nz, L = ax ? nx : nz, flip = c < .5, lo = .35 + .3 * a, both = d < .4 && L >= 5; for (let i = 0; i < L; i++) { let t = both ? 1 - Math.abs((i + .5) / L * 2 - 1) : (flip ? i : L - 1 - i) / Math.max(1, L - 1); const h = Math.max(1, Math.round(ny * (lo + (1 - lo) * Math.min(1, t * 1.15)))); if (ax) box(i, i + 1, 0, i === (L >> 1) ? ny : h, 0, nz, 1); else box(0, nx, 0, i === (L >> 1) ? ny : h, i, i + 1, 1); } break; }
    case VAR.STILTS: { full(); box(0, nx, 0, 1, 0, nz, 0); for (let z = 0; z < nz; z += 1) for (let x = 0; x < nx; x += 1) if (((x === 0 || x === nx - 1 || x % 3 === 1) && (z === 0 || z === nz - 1 || z % 3 === 1))) box(x, x + 1, 0, 1, z, z + 1, 1); break; }
    case VAR.CIVIC: { full(); if (ny >= 2) { const w = Math.max(1, Math.round(nx * .28)), t = Math.max(0, Math.round(nz * .2)); if (nx >= 3) { box(0, nx, ny - 1, ny, 0, nz, 0); box(w, nx - w, ny - 1, ny, t, nz, 1); } } break; }
    case VAR.TWIST: full(); break;
    case VAR.GARAGE: { full(); if (nx >= nz) { if (c < .5) box(0, 1, 1, ny, 0, nz, 0); else box(nx - 1, nx, 1, ny, 0, nz, 0); } else box(0, nx, 1, ny, nz - 1, nz, 0); break; }
    case VAR.CHURCH: { const t = nx & 1 ? 1 : 2, x0 = (nx - t) >> 1, h = Math.max(1, ny - 1); if (nx >= 5) { box(1, nx - 1, 0, h, 0, nz, 1); const k = Math.max(1, nz >> 2); box(0, nx, 0, h, k, Math.min(nz - 1, k + 2), 1); } else box(0, nx, 0, h, 0, nz, 1); box(x0, x0 + t, 0, ny, nz - t, nz, 1); break; } // nave, transept, tower over the door
    case VAR.SCHOOL: { const w = nx > 8 ? 2 : Math.max(1, (nx / 4) | 0), dp = nz > 5 ? 2 : 1, h = Math.max(1, ny - (ny > 2 ? 1 : 0)); box(0, nx, 0, h, nz - dp, nz, 1); box(0, w, 0, h, 0, nz, 1); box(nx - w, nx, 0, h, 0, nz, 1); if (nx - 2 * w >= 4 && a < .7) box(w + 1, nx - w - 1, 0, Math.min(ny, 2), 0, Math.max(1, nz - dp - 1), 1); if (nx - 2 * w >= 5 && a < .7) box((nx >> 1) - 1, (nx >> 1) + 1, 0, 1, 0, nz, 1); const c0 = (nx >> 1) - 1; box(c0, nx - c0, 0, ny, nz - dp, nz, 1); break; }
    case VAR.MALL: { box(0, nx, 0, ny - 1, 0, nz, 1); const w = Math.max(2, Math.round(nx * .22)); box(0, w, 0, ny, 1, nz - 1, 1); box(nx - w, nx, 0, ny, a < .5 ? 0 : 2, nz - (a < .5 ? 2 : 0), 1); if (c < .6) box((nx >> 1) - 1, (nx >> 1) + 2, 0, ny, nz - 3, nz, 1); if (nz > 9) box(w + 1, w + 4, 0, ny - 1, 0, 2, 0); break; }
    case VAR.HOSPITAL: { const p = ny > 7 ? 2 : 1, dp = Math.max(2, Math.round(nz * .34)), z0 = Math.max(0, Math.round((nz - dp) * .4)), h2 = Math.max(p + 1, Math.round(ny * (.6 + .25 * a))); box(0, nx, 0, p, 0, nz, 1); const w = Math.max(2, Math.round(nx * .3)); if (c < .5) { box(0, nx, p, h2, z0, z0 + dp, 1); box((nx - w) >> 1, ((nx - w) >> 1) + w, p, ny, 0, nz - 1, 1); } else { box(0, w, p, ny, 0, nz - 1, 1); box(nx - w, nx, p, h2, 0, nz - 1, 1); box(0, nx, p, h2, z0, z0 + dp, 1); } break; }
    case VAR.SLOT: { full(); const w = nx & 1 ? 1 : 2, x0 = (nx - w) >> 1, y0 = Math.max(2, Math.round(ny * .12)); box(x0, x0 + w, y0, ny, 0, 1, 0); box(x0, x0 + w, y0, ny, nz - 1, nz, 0); if (a < .6) box(c < .5 ? 0 : x0 + w, c < .5 ? x0 : nx, Math.round(ny * (.8 + .1 * d)), ny, 0, nz, 0); if (ny > 20) { const h = Math.round(ny * (.45 + .1 * e)); box(0, nx, h, h + 1, 0, 1, 0); box(0, nx, h, h + 1, nz - 1, nz, 0); } break; }
    case VAR.BUNDLE: { const cx = [0, Math.max(1, Math.round(nx / 3)), Math.min(nx - 1, Math.round(nx * 2 / 3)), nx], cz = [0, Math.max(1, Math.round(nz / 3)), Math.min(nz - 1, Math.round(nz * 2 / 3)), nz], H = [.52, .8, .62, .9, 1, .72, .66, .86, .45], k = (a * 4) | 0; for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) { const u = k & 1 ? 2 - i : i, w = k & 2 ? 2 - j : j; box(cx[i], cx[i + 1], 0, Math.max(1, Math.round(ny * H[w * 3 + u])), cz[j], cz[j + 1], 1); } break; }
    case VAR.WEDGE: { full(); const ax = c < .5, L = ax ? nx : nz, k = Math.min(L - 1, 4), f = d < .5; for (let i = 0; i < L; i++) { const q = f ? i : L - 1 - i, h = Math.min(ny, Math.round(ny - Math.max(0, k - q) * Math.max(1, ny * .06))); if (ax) box(i, i + 1, h, ny, 0, nz, 0); else box(0, nx, h, ny, i, i + 1, 0); } break; }
    case VAR.OFFSLAB: { const m = nz >> 1, h2 = Math.round(ny * (.72 + .16 * a)), f = c < .5 ? 1 : 0; box(f, nx - 1 + f, 0, ny, 0, m, 1); box(1 - f, nx - f, 0, h2, m, nz, 1); if (nz >= 5) { box(0, nx, 0, ny, m, m + 1, 0); box(1, nx - 1, 0, ny, m, m + 1, 1); } box(0, nx, 0, Math.min(2, ny), 0, nz, 1); break; }
    case VAR.CAPITOL: { const I = capitolInfo(nx, ny, nz), t = Math.max(1, Math.round(nz * .16)); box(0, nx, 0, I.base, t, nz - t, 1); { const g = Math.max(1, Math.round(nx * .19)); box(0, g, 0, I.base, 0, nz, 1); box(nx - g, nx, 0, I.base, 0, nz, 1); } const cw = Math.ceil(I.R + .5); box(Math.floor(nx / 2 - cw), Math.ceil(nx / 2 + cw), 0, I.base, 0, nz, 1);
      for (let y = I.base; y < ny; y++) { let r = I.R; if (y >= I.drum) { const u = (y - I.drum + .35) / Math.max(1, I.H); r = I.R * Math.sqrt(Math.max(.04, 1 - u * u)); } r = Math.max(r, nx & 1 ? .6 : .8); rad(y, r + .12, r + .12, 1, 1); } break; }
    case VAR.SPIRE: { for (let y = 0; y < ny; y++) { const i = spireInset(nx, ny, nz, y); box(i, nx - i, y, y + 1, i, nz - i, 1); if (nx - 2 * i >= 4 && nz - 2 * i >= 4 && y > 1) for (let q = 0; q < 4; q++) corner(y, y + 1, i + 1, i + 1, q); } break; }
    case VAR.STADIUM: { const lo = Math.max(1, Math.round(ny * .45)); for (let y = 0; y < ny; y++) { rad(y, nx / 2, nz / 2, 1, 1.03); const wide = Math.min(nx, nz) >= 10 ? 2 : 1, k = y < lo ? wide : wide - 1; const ax = nx / 2 - Math.max(1, k), az = nz / 2 - Math.max(1, k); if (ax > 0 && az > 0) rad(y, ax, az, 0, 1.0); } break; }
    case VAR.STATION: { const ax = nx >= nz, W = ax ? nz : nx, lo = Math.max(1, Math.round(ny * .5)), s = Math.max(1, Math.round(W * .25)); box(0, nx, 0, lo, 0, nz, 1); if (ax) box(0, nx, lo, ny, s, nz - s, 1); else box(s, nx - s, lo, ny, 0, nz, 1); break; }
  }
  // never leave a lone tier unsupported or an empty building
  let any = 0; for (let i = 0; i < nx * nz; i++) any |= o[i]; if (!any) for (let i = 0; i < o.length; i++) o[i] = 1;
  return o;
}

// lattice corner displacement so blocky discs become smooth facets. Returns fn(ix,iy,iz,out) giving bent cell coordinates (in cells) for lattice corner.
export function makeWarp(B, b, occ, sh) {
  const nx = B.nx[b], ny = B.ny[b], nz = B.nz[b], hx = nx / 2, hz = nz / 2; if (!sh.round && !sh.taper && !sh.steps && !sh.twist) return null;
  const tab = new Map(); const at = (x, y, z) => x >= 0 && z >= 0 && x < nx && z < nz && y >= 0 && y < ny && occ[x + nx * (z + nz * y)] > 0;
  const I = sh.v === VAR.CAPITOL ? capitolInfo(nx, ny, nz) : null; const wide = Math.min(nx, nz) >= 10 ? 2 : 1;
  const edge = (x, y, z) => { const n = at(x, y, z) + at(x - 1, y, z) + at(x, y, z - 1) + at(x - 1, y, z - 1); return n > 0 && n < 4; };
  return (ix, iy, iz, layer, out) => { // layer = the cell layer this corner belongs to (tier outline), iy = height for taper
    const key = ix + 300 * (iz + 300 * layer); let e = tab.get(key);
    if (!e) { let x = ix - hx, z = iz - hz; e = [x, z];
      if (sh.round === 1) { if (layer >= sh.podium && edge(ix, layer, iz)) { const l = Math.hypot(x / hx, z / hz) || 1; e[0] = x / l; e[1] = z / l; } }
      else if (sh.round === 2) { if (edge(ix, layer, iz)) { const l = Math.hypot(x / hx, z / hz) || 1, k = (Math.hypot(x, z) / l), a = hx, c = hz; if (l > 1 - .55 * wide / Math.min(hx, hz)) { e[0] = x / l; e[1] = z / l; } else { const w = l > 1 - 1.55 / Math.min(hx, hz) && wide > 1 ? 1 : wide; const ux = x / l / hx, uz = z / l / hz; e[0] = ux * (hx - w); e[1] = uz * (hz - w); } } }
      else if (sh.round === 3 || sh.round === 5) { // cut the notched corner into a 45 degree chamfer
        if (edge(ix, layer, iz)) { const n = at(ix, layer, iz) + at(ix - 1, layer, iz) + at(ix, layer, iz - 1) + at(ix - 1, layer, iz - 1); if (n === 3) { e[0] = x + Math.sign(x) * .5; e[1] = z + Math.sign(z) * .5; } } }
      else if (sh.round === 4) { if (layer >= I.base && edge(ix, layer, iz)) { let r = I.R; const l = Math.hypot(x, z) || 1; e[0] = x / l * r; e[1] = z / l * r; e[2] = 1; } }
      tab.set(key, e); }
    let x = e[0], z = e[1];
    if (e[2] && I) { const u = Math.max(0, iy - I.drum) / Math.max(1, I.H), k = Math.sqrt(Math.max(.012, 1 - u * u)); x *= k; z *= k; }
    if (sh.steps) { let k = 1; for (let i = 0; i < sh.steps.length; i += 2) if (layer >= sh.steps[i]) k = sh.steps[i + 1]; x *= k; z *= k; }
    if (sh.taper) { const k = 1 - sh.taper * Math.min(1, iy / ny); x *= k; z *= k; }
    if (sh.twist) { const a = sh.twist * iy / ny, c = Math.cos(a), s = Math.sin(a), k = 1 / (Math.abs(c) + Math.abs(s) * .35), X = (x * c - z * s) * k; z = (x * s + z * c) * k; x = X; }
    out[0] = x; out[1] = z; return out;
  };
}

// ---------- rubble height field: deterministic on both sides because it is only driven by events ----------
// 4 m raster of rubble depth above the surface.
// Square raster in 16x16 pages that exist only where something was written.
export class Tiles {
  constructor(Type, n, init) { this.T = Type; this.init = init; this.n = n; this.w = Math.ceil(n / 16); this.ix = new Uint16Array(this.w * this.w); this.pg = [new Type(256)]; } // page 0 = all zero, never written
  get(i) { const x = i % this.n, z = (i / this.n) | 0; return this.pg[this.ix[(z >> 4) * this.w + (x >> 4)]][(z & 15) * 16 + (x & 15)]; }
  set(i, v) { const x = i % this.n, z = (i / this.n) | 0, k = (z >> 4) * this.w + (x >> 4); let p = this.ix[k]; if (!p) { if (!v) return; p = this.ix[k] = this.pg.length; this.pg.push(new this.T(256)); if (this.init) this.init(this.pg[p], (x >> 4) * 16, (z >> 4) * 16); } this.pg[p][(z & 15) * 16 + (x & 15)] = v; }
}
export class RubbleField {
  constructor(HALF) { this.n = MASK_N; this.half = HALF; this.t = new Tiles(Float32Array, MASK_N); }
  cell(i) { return this.t.get(i); }
  add(x, z, amt, cap = 7) { const n = this.n, fx = (x + this.half) / 4 - .5, fz = (z + this.half) / 4 - .5, ix = Math.floor(fx), iz = Math.floor(fz), u = fx - ix, v = fz - iz; if (!(ix >= 0 && iz >= 0 && ix < n - 1 && iz < n - 1)) return; const i = iz * n + ix;
    this._p(i, (1 - u) * (1 - v), amt, cap); this._p(i + 1, u * (1 - v), amt, cap); this._p(i + n, (1 - u) * v, amt, cap); this._p(i + n + 1, u * v, amt, cap); }
  _p(j, w, amt, cap) { const q = this.t.get(j); if (q < cap) this.t.set(j, q + amt * w * 1.6 * (1 - q / cap)); }
  at(x, z) { const n = this.n, fx = (x + this.half) / 4 - .5, fz = (z + this.half) / 4 - .5, ix = Math.floor(fx), iz = Math.floor(fz); if (!(ix >= 0 && iz >= 0 && ix < n - 1 && iz < n - 1)) return 0; const T = this.t, a = ix >> 4, c = iz >> 4, w = T.w, u = fx - ix, v = fz - iz;
    if ((ix & 15) < 15 && (iz & 15) < 15) { const p = T.ix[c * w + a]; if (!p) return 0; const h = T.pg[p], i = (iz & 15) * 16 + (ix & 15); return (h[i] * (1 - u) + h[i + 1] * u) * (1 - v) + (h[i + 16] * (1 - u) + h[i + 17] * u) * v; }
    const i = iz * n + ix; return (T.get(i) * (1 - u) + T.get(i + 1) * u) * (1 - v) + (T.get(i + n) * (1 - u) + T.get(i + n + 1) * u) * v; }
}
// rubble bookkeeping for one dead cell. aliveGround = the column's ground cell still stands -> spill outside at the foot of the wall instead.
export function depositCell(F, B, b, ix, iz, aliveGround, k = 1) {
  const nx = B.nx[b], nz = B.nz[b], c = Math.cos(B.rot[b]), s = Math.sin(B.rot[b]); let lx = (ix + .5 - nx / 2) * CW, lz = (iz + .5 - nz / 2) * CW, a = .62 * k; if (!aliveGround) { const j = 1 + .42 * ((ix * 7 + iz * 13 + b) % 5) / 4; lx *= j; lz *= j; }
  if (aliveGround) { const dx = Math.min(ix, nx - 1 - ix), dz = Math.min(iz, nz - 1 - iz); if (Math.min(dx, dz) > 1) return; if (dx <= dz) lx = (ix * 2 < nx ? -1 : 1) * (nx * CW / 2 + 3); else lz = (iz * 2 < nz ? -1 : 1) * (nz * CW / 2 + 3); a = .4 * k; F.add(B.x[b] + lx * c + lz * s, B.z[b] - lx * s + lz * c, a, 2.4); return; }
  F.add(B.x[b] + lx * c + lz * s, B.z[b] - lx * s + lz * c, a, 7.5);
}
// rubble strip left by a toppled block. h0 = pivot height, len = block length, w = half width (metres)
export function depositStrip(F, B, b, dx, dz, h0, len, w, reach, k = 1) {
  const x0 = B.x[b] + dx * reach, z0 = B.z[b] + dz * reach, L = Math.min(260, len + h0 * .3); for (let d = 2; d < L; d += 4) for (let t = -w; t <= w; t += 4) { const f = (1 - Math.abs(t) / (w + 4)) * (.55 + .45 * Math.sin(d * 1.7 + t * .9 + B.seed[b])); F.add(x0 + dx * d - dz * t, z0 + dz * d + dx * t, 1.5 * f * k, 4.2); }
}

export { CW, CH };
