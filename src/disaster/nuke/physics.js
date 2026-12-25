// Nuclear effects as functions of energy and time. Pure maths, no THREE, no DOM: used by the simulation, the renderer, the sound and the interface.
// Source: Glasstone & Dolan, The Effects of Nuclear Weapons, 3rd ed. 1977 (paragraph numbers in brackets). Metres, seconds, psi. W = energy in kilotons of TNT.
// Values printed in the book are checked by test/dis_physics.mjs. Range tables are fits for average ground and good to about 20 %.
export const PSI = 6894.76, P0 = 14.7, C0 = 340;
const lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => v < a ? a : v > b ? b : v, cbrt = Math.cbrt;
/** piecewise log-log interpolation, extrapolated with the end slopes */
function table(X, Y) { const x = X.map(Math.log), y = Y.map(Math.log), n = x.length; return v => { v = Math.log(Math.max(v, 1e-9)); let i = 0; while (i < n - 2 && v > x[i + 1]) i++; return Math.exp(lerp(y[i], y[i + 1], (v - x[i]) / (x[i + 1] - x[i]))); }; }
// ---- blast. Ground distance for a peak overpressure, 1 kt: burst on the ground, and burst at the height that spreads 5 psi furthest (Mach reflection)
const PP = [.25, .5, 1, 2, 3, 5, 10, 20, 50, 100, 200, 500], RG = [3900, 2200, 1260, 810, 610, 450, 310, 220, 145, 110, 83, 58], RA = [5600, 3400, 2150, 1340, 990, 705, 450, 285, 160, 112, 80, 45];
const rG = table(PP, RG), rA = table(PP, RA), pG = table(RG.slice().reverse(), PP.slice().reverse()), pA = table(RA.slice().reverse(), PP.slice().reverse());
/** height of burst that spreads moderate blast furthest */ export const bestHeight = W => 220 * cbrt(W);
const airness = (W, hob) => clamp(hob / bestHeight(W), 0, 1);
/** ground range (m) where the peak overpressure is p psi */ export function rangeOf(p, W, hob = 0) { const a = airness(W, hob); return cbrt(W) * lerp(rG(p), rA(p), a); }
/** peak overpressure (psi) at ground distance d */ export function overpressure(d, W, hob = 0) { const s = Math.max(d, 8) / cbrt(W), a = airness(W, hob); return Math.min(2000, Math.exp(lerp(Math.log(pG(s)), Math.log(pA(s)), a))); }
/** speed of the shock front (m/s), ideal gas [3.55] */ export const shockSpeed = p => C0 * Math.sqrt(1 + 6 * p / (7 * P0));
/** peak wind behind the front (m/s) [3.55] */ export const windSpeed = p => 5 * p / (7 * P0) * C0 / Math.sqrt(1 + 6 * p / (7 * P0));
/** duration of the push (s) at a place with peak p; the pull that follows lasts about 2.5 times as long at up to 4 psi below normal [3.05] */
export const pushTime = (p, W) => cbrt(W) * clamp(.42 - .1 * Math.log(Math.max(p, .5)), .11, .5);
/** Shock front over the ground: front(t) = radius, arrival(d) = time. Built once per burst; both threads get identical tables. */
export function makeFront(W, hob = 0, maxR = 20000) { const n = 320, r0 = 6 * cbrt(W), D = new Float64Array(n), T = new Float64Array(n), k = Math.pow(maxR / r0, 1 / (n - 1)); D[0] = r0; const slant = r => Math.hypot(r, hob); 
  /* the front travels along the slant line; pressure in free air close in is taken from the ground curve at the same distance */ const pr = s => overpressure(s, W, hob * clamp(s / (hob * 2 + 1), 0, 1)); let t = .12 * r0 / shockSpeed(pr(r0)); for (let s = r0; s < slant(r0); s += (slant(r0) - r0) / 40 + 1e-6) t += ((slant(r0) - r0) / 40 + 1e-6) / shockSpeed(pr(s)); T[0] = t;
  for (let i = 1; i < n; i++) { D[i] = D[i - 1] * k; const a = slant(D[i - 1]), b = slant(D[i]); T[i] = T[i - 1] + (b - a) / shockSpeed(pr((a + b) / 2)); }
  const look = (X, Y, v) => { if (v <= X[0]) return Y[0] * Math.max(0, v / X[0]); if (v >= X[n - 1]) return Y[n - 1]; let a = 0, b = n - 1; while (b - a > 1) { const m = (a + b) >> 1; if (X[m] > v) b = m; else a = m; } return lerp(Y[a], Y[b], (v - X[a]) / (X[b] - X[a])); };
  return { front: t => t >= T[n - 1] ? D[n - 1] + (t - T[n - 1]) * C0 : t < T[0] && hob > 0 ? Math.max(0, D[0] * (t - (T[0] * .8)) / (T[0] * .2)) : look(T, D, t), arrival: d => d >= D[n - 1] ? T[n - 1] + (d - D[n - 1]) / C0 : look(D, T, d) }; }
// ---- fireball
/** time of the first light minimum, and of the second maximum [7.86] */ export const tMin = W => .0025 * Math.pow(W, .44), tMax = W => .0417 * Math.pow(W, .44);
/** radius when the shock leaves the fireball [2.127] */ export const breakaway = (W, hob = 0) => .3048 * lerp(145, 110, clamp(hob / (55 * Math.pow(W, .4)), 0, 1)) * Math.pow(W, .4);
/** largest radius: 1 Mt gives 5,700 ft across at 10 s [2.05] */ export const fireballMax = (W, hob = 0) => 55 * Math.pow(W, .4) * lerp(1.15, 1, clamp(hob / (55 * Math.pow(W, .4)), 0, 1)), fireballTime = W => .48 * Math.pow(W, .44);
/** radius at time t: strong shock (t^0.4) up to breakaway, then slow growth */
export function fireballRadius(t, W, hob = 0) { if (t <= 0) return 0; const a = breakaway(W, hob), b = fireballMax(W, hob), t1 = tMin(W) * 2, T = fireballTime(W); return t < t1 ? a * Math.pow(t / t1, .4) : a + (b - a) * (1 - Math.exp(-3 * (t - t1) / T)) / .95; }
/** light output relative to the second maximum = 1: the double flash. Drops to about .06 between the pulses */
export function thermalPower(t, W) { if (t <= 0) return 0; const a = tMin(W), m = tMax(W), x = t / m, first = 1.2 * Math.exp(-Math.pow(t / (a * .45), 2)); /* second pulse: 2x^2 / (1 + x^4) fits fig. 7.84 */ return first + 2 * x * x / (1 + x * x * x * x); }
/** heat (cal per cm2) received at slant distance s by the end of the pulse. About 35 % of the energy, half that for a ground burst [7.88]; clear day */
export const heatAt = (d, W, hob = 0) => { const s = Math.max(30, Math.hypot(d, hob)); return 7.96e6 * W * (hob > 60 * Math.pow(W, .4) * .6 ? .35 : .18) * Math.exp(-s / 22000) / (s * s); };
/** heat that sets light household and street materials burning; longer pulses need more [7.4x] */ export const ignition = W => 5 * Math.pow(Math.max(W, .05), .08);
/** distance (m) where the heat falls to q */ export function heatRange(q, W, hob = 0) { let a = 0, b = 60000; for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (heatAt(m, W, hob) > q) a = m; else b = m; } return a; }
// ---- cloud. Stabilised top and radius (m) after about ten minutes [2.16], average weather
const cT = table([.1, 1, 5, 10, 20, 50, 100, 300, 1000, 5000, 20000], [1300, 2900, 4800, 5900, 9200, 10800, 12200, 15500, 20500, 27500, 34000]), cR = table([.1, 1, 10, 20, 100, 300, 1000, 5000, 20000], [260, 620, 1500, 2000, 4300, 7200, 13000, 26000, 45000]);
export const cloudTop = W => cT(W), cloudRadius = W => cR(W), stabilise = W => 100 * Math.pow(W / 1000, .075);
/** height of the cloud top above ground at time t. 1 Mt: 2 mi at 18 s, 4 at 42, 6 at 66, 10 at 150, 12 at 228 [table 2.12] */
export const cloudTopAt = (t, W, hob = 0) => { const k = 1 - Math.exp(-t * t / (t + 8 * Math.pow(W / 1000, .2)) / stabilise(W)); /* it needs some seconds to get going */ return hob * (1 - k) + fireballRadius(t, W, hob) * (1 - k) + cT(W) * k; };
/** radius of the head at time t: the fireball first, then it rolls up and spreads; keeps growing slowly after it stops rising */
export const cloudRadiusAt = (t, W, hob = 0) => { const u = clamp(t / 600, 0, 1), f = fireballRadius(t, W, hob); return Math.max(f, lerp(f, cR(W), Math.pow(u, .62))) * (1 + Math.max(0, t - 600) / 9000); };
/** height of the base of the head: half the top while it stays in the troposphere, near the 11 km boundary for big ones [2.17] */ export const cloudBaseAt = (t, W, hob = 0) => { const T = cloudTopAt(t, W, hob); return Math.max(T - 2 * cloudRadiusAt(t, W, hob), lerp(T * .52, Math.min(T * .62, 11500), clamp((T - 11000) / 6000, 0, 1))); };
/** stem radius as a share of the head: half for small, a fifth to a tenth for megatons [2.17] */ export const stemShare = W => clamp(.5 - .17 * Math.log10(Math.max(W, 20) / 20), .12, .5);
// ---- ground
/** crater of a contact burst in dry soil or soft rock [6.7x]: [radius, depth]; none for a burst in the air */ export const crater = (W, hob = 0) => hob > 5 * Math.pow(W, .3) ? [0, 0] : [18.5 * Math.pow(W, .3), 9 * Math.pow(W, .3)];
/** is the ball low enough to lift soil: heavy brown cloud, local fallout [2.128] */ export const dirty = (W, hob = 0) => clamp(1 - hob / (55 * Math.pow(W, .4)), 0, 1);
export const WIND = [5.2, 2.4], windAt = y => 1 + 4.5 * clamp(y / 10000, 0, 1); // m/s near the ground, and how much stronger it blows higher up
// ---- registry that lets blastRadius() in shared/const.js follow a physical front. Key: duration as a 32-bit float
export const RINGS = [20, 5, 2, 1];
