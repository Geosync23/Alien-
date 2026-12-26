/* Ember wind, shared by simulation and page: kinds of fuel, how they burn, the wind that turns, the water bomber. Pure functions of their arguments; no THREE, no DOM.
   Times are compressed about threefold: a fire crosses a district in minutes, not in an hour. */
const cl = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, ss = (a, b, v) => { v = cl((v - a) / (b - a)); return v * v * (3 - 2 * v); };
export const CELL = 8; // m, one cell of the front
export const FU = { NONE: 0, SPARSE: 1 /* yards, verges */, GRASS: 2, CROP: 3 /* ripe or dry fields */, GARDEN: 4 /* hedges, sheds, shrubs */, WOOD: 5, TREE: 6 /* single trees, avenues, orchards */, HOUSE: 7 };
//                  none sparse grass crop garden wood tree house
export const RATE = [0, 1.1, 5.6, 6.4, 2.5, 4.4, 2.8, 1.3]; // m/s of the head at 15 m/s wind, normal dryness
export const BURN = [0, 11, 11, 16, 34, 80, 46, 170];       // s with flames
export const TALL = [0, 1.1, 2.2, 4.2, 4.5, 21, 10, 11];    // m, typical flame
export const HEAT = [0, .1, .3, .5, .6, 1.5, .8, 1];        // what it does to a house next to it
const CAST = [0, .01, .05, .12, .3, 1, .6, .85], TAKE = [0, .05, .3, .4, .3, .22, .26, .3];
export const cast = c => CAST[c], take = c => TAKE[c];      // embers thrown, chance that one lights it
export const dryness = d => .28 + 1.25 * cl(d);             // factor on the rate
export const windRate = u => .10 + Math.pow(Math.max(0, u) / 15, 1.15);
/** share of the full rate in a direction at cos c to wind plus slope: an ellipse, longer the harder it blows */
export const ecc = u => { const lb = Math.min(6.5, 1 + .2 * Math.pow(Math.max(0, u), .95)); return Math.sqrt(lb * lb - 1) / lb; }, lobe = (e, c) => (1 - e) / (1 - e * c);
/** flame strength 0..1 of a cell of kind c, a seconds after it caught */
export const flame = (c, a) => a < 0 ? 0 : ss(0, c === FU.HOUSE ? 16 : c === FU.WOOD ? 4 : 1.5, a) * Math.pow(Math.max(0, 1 - a / BURN[c]), c === FU.HOUSE ? .55 : .8);
// ---- wind. W = {ax, az: before, bx, bz: after the last turn, ox, oz: where the gust front started, t0: clock of the turn, g: envelope 0..1}
export const GUST = 48; // m/s, how fast the turn travels
export function windAt(W, x, z, now, o) { const l = Math.hypot(W.bx, W.bz) || 1, s = ((x - W.ox) * W.bx + (z - W.oz) * W.bz) / l, f = GUST * (now - W.t0) - s, k = ss(-60, 240, f), hit = W.t0 > 0 ? .55 * Math.exp(-(((f - 160) / 170) ** 2)) : 0; /* the front itself blows hardest */
  const n = 1 + .13 * Math.sin(now * .83 + x * .0041 - z * .0023) + .09 * Math.sin(now * 2.1 - x * .0093 + z * .0077) + hit; o.x = (W.ax + (W.bx - W.ax) * k) * n * W.g; o.z = (W.az + (W.bz - W.az) * k) * n * W.g; o.f = f; o.k = k; return o; }
// ---- water bomber: {t0, x, z, x2, z2}. Comes from behind the start of the line, drops along it, climbs away
export const PLANE = { V: 72, IN: 9, OUT: 13, Y: 46, W: 17 /* half width of the drop */, RELOAD: 9, FALL: 2.3 /* s from the hatch to the ground */ };
export const planeEnd = p => PLANE.IN + Math.hypot(p.x2 - p.x, p.z2 - p.z) / PLANE.V + PLANE.OUT;
/** place at age a: o.x o.z, o.h above ground, o.dx o.dz heading, o.s metres along the line, o.bank */
export function planeAt(p, a, o) { const dx = p.x2 - p.x, dz = p.z2 - p.z, L = Math.hypot(dx, dz) || 1, s = (a - PLANE.IN) * PLANE.V, u = s / L; o.dx = dx / L; o.dz = dz / L; o.s = s; o.L = L; const out = Math.max(0, s - L), inn = Math.max(0, -s), turn = out * out * .00042; o.x = p.x + o.dx * s - o.dz * turn; o.z = p.z + o.dz * s + o.dx * turn; o.h = PLANE.Y + inn * .16 * ss(0, 500, inn) + out * .24 * ss(0, 260, out); o.pitch = (out > 0 ? .2 * ss(0, 200, out) : 0) - .13 * ss(60, 380, inn); o.bank = .5 * ss(120, 500, out); o.drop = u > -.02 && u < 1.0 ? 1 : 0; return o; }
export const BREAK = { V: 42 /* m/s along the line */, W: 9 /* half width */ };
