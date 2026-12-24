// Parcel kinds + shared constants. Pure.
export const RK = { NONE: 0, WHEAT: 1, CORN: 2, PLOUGH: 3, RAPE: 4, PASTURE: 5, VINE: 6, ORCHARD: 7, STUBBLE: 8, MEADOW: 9, GREEN: 10 /* young cereal, beet */, WOOD: 11, ALLOT: 12, SPORT: 13, GOLF: 14, SOLAR: 15, GLASS: 16 /* greenhouses */, YARD: 17, QUARRY: 18, SITE: 19 /* building site */, LAVENDER: 20, CAMP: 21, MARSH: 22, LOT: 23 /* retail / logistics asphalt */, GARDEN: 24 /* village gardens, green, churchyard */, LAKEBED: 25, PIVOT: 26 /* round irrigated field */, STRIPS: 27 /* contour strips */ };
export const LOOK_RURAL = 11;
export const RN_CELL = 8;           // parcel index raster cell
export const EDGE = { NONE: 0, HEDGE: 1, FENCE: 2, TREES: 3, WALL: 4, TRACK: 5 };
export const TT = { ROUND: 0, PINE: 1, POPLAR: 2, FRUIT: 3 }; // trees: Uint16 [x, z, type<<13 | wood<<12 | seed, scale*16384]
export const IT = { BALE: 0, COW: 1, SHEEP: 2, TRACTOR: 3, PANEL: 4, GREENHOUSE: 5, TENT: 6, SHED: 7, ROUGH: 8, DIGGER: 9, PILE: 10 };
export const PSTRIDE = 8; // parcel floats: kind, rowAngle, seed, tint, cx, cz, halfLen, group

// Storage of the 8 m parcel raster. Packed (what ruralPlan returns): idx = Uint16Array, 0x8000 = border cell (its entry in `edges` is implied: entries are in scan order),
// otherwise the parcel id; canopy (0-127) run-length coded in canLen/canVal. Unpacked (what the shader reads, and what the frozen metro file stores): Uint32Array, bit 31 border, 24-30 canopy, rest id/entry.
export function packRural(idx) { const n = idx.length, o = new Uint16Array(n), len = [], val = []; let pv = -1, run = 0; for (let i = 0; i < n; i++) { const v = idx[i], c = v >>> 24 & 127; o[i] = v >= 0x80000000 ? 0x8000 : v & 0x7fff; if (c !== pv || run === 65535) { if (run) { len.push(run); val.push(pv); } pv = c; run = 0; } run++; } if (run) { len.push(run); val.push(pv); } return { idx: o, canLen: Uint16Array.from(len), canVal: Uint8Array.from(val) }; }
export function unpackRural(r, out) { const I = r.idx, n = r.n * r.n; if (I.BYTES_PER_ELEMENT === 4) { if (!out) return I; out.set(I); return out; } out = out || new Uint32Array(n); let e = 0; for (let i = 0; i < n; i++) out[i] = I[i] === 0x8000 ? 0x80000000 + e++ : I[i]; const L = r.canLen, V = r.canVal; for (let i = 0, p = 0; i < L.length; i++) { const q = p + L[i], v = V[i] * 0x1000000; if (v) for (; p < q; p++) out[p] += v; p = q; } return out; }

// What the main thread keeps for lookups once the texture is on the GPU: 16 x 16 cell tiles, only those with countryside in them. Cell: 0x8000 border | 0x4000 canopy raster value > 10 | parcel id.
// Border entries are in scan order, so each tile row stores the rank of its first one. border(i, j) gives the entry index, at(i, j) the cell.
export class Cells { constructor(idx, n) { const T = this.T = n + 15 >> 4; this.n = n; const id = this.id = new Uint16Array(T * T); let c = 0; for (let t = 0; t < T * T; t++) { const x0 = (t % T) * 16, y0 = (t / T | 0) * 16; o: for (let y = y0; y < Math.min(n, y0 + 16); y++) for (let x = x0; x < Math.min(n, x0 + 16); x++) if (idx[y * n + x]) { id[t] = ++c; break o; } }
    const D = this.d = new Uint16Array(c * 256), R = this.r = new Uint32Array(c * 16); let e = 0; for (let y = 0; y < n; y++) for (let x = 0; x < n; x += 16) { const k = id[(y >> 4) * T + (x >> 4)]; if (!k) continue; const o = (k - 1) * 256 + (y & 15) * 16; R[(k - 1) * 16 + (y & 15)] = e; for (let i = 0; i < 16 && x + i < n; i++) { const v = idx[y * n + x + i], w = (v >>> 24 & 127) > 5 ? 0x4000 : 0; if (v >= 0x80000000) { D[o + i] = 0x8000 | w; e++; } else D[o + i] = v & 0x3fff | w; } } }
  at(i, j) { const k = this.id[(j >> 4) * this.T + (i >> 4)]; return k ? this.d[(k - 1) * 256 + (j & 15) * 16 + (i & 15)] : 0; }
  border(i, j) { const k = this.id[(j >> 4) * this.T + (i >> 4)] - 1, o = k * 256 + (j & 15) * 16; let e = this.r[k * 16 + (j & 15)]; for (let x = 0; x < (i & 15); x++) e += this.d[o + x] >> 15; return e; } }
