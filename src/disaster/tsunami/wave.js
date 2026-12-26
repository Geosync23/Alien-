// The incoming wave out at sea, where nothing disturbs it: one law in time, eta(s) with s = t - tau(x, z), and tau = travel time to a place found by an eikonal sweep round islands and headlands.
// Shared by both sides: the simulation forces deep water with it, the page draws the sea beyond the map and the breaking wall from it. No THREE, no DOM.
import { HALF, METRO } from '../../shared/const.js'; import * as classicShape from '../../city/shape.js'; import * as metroShape from '../../city/metro_shape.js';
export const shoreDist = (METRO ? metroShape : classicShape).shoreDist;
export const STAGE = { CALM: 0, DRAW: 1, HORIZON: 2, SHOAL: 3, BREAK: 4, SURGE: 5, FLOOD: 6, BACKWASH: 7, NEXT: 8, DRAIN: 9, AFTER: 10 };
export const STAGE_KEY = ['calm', 'draw', 'horizon', 'shoal', 'break', 'surge', 'flood', 'backwash', 'next', 'drain', 'after'];
export const PERIOD = 270, AMPS = [1, .82, .94, .6, .42]; // seconds between crests, size of each (the third is often as bad as the first)
export const DRAW0 = 104; // the sea starts to go out this many seconds before the wave
export const EDGE = 7000, REACH = HALF + EDGE; // the travel-time map covers the city map and this much around it
const cl = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, ss = (a, b, v) => { v = cl((v - a) / (b - a)); return v * v * (3 - 2 * v); };
/** how far the sea goes out, m */ export const drawOf = H => Math.min(15, 4 + H * .42);
// one wave, 1 = its height at the shore; s = seconds since its front passed
const one = s => s < -1.4 ? 0 : s < 1.6 ? 1.12 * ss(-1.4, 1.6, s) : s < 16 ? 1.12 - .26 * ss(1.6, 16, s) : s < 105 ? .86 - .2 * (s - 16) / 89 : .66 * (1 - ss(105, 205, s));
/** level of the sea in metres at s; o: {H, draw, waves} */
export function eta(s, o) { if (s < -DRAW0) return 0; let v = -o.draw * ss(-DRAW0, -44, s) * (1 - ss(-1.4, .8, s)); for (let i = 0; i < o.waves; i++) { const q = s - i * PERIOD; if (q < -60) break; v += o.H * AMPS[i] * one(q); /* the pull before the next one, and after the last */ v -= o.draw * .75 * ss(150, 215, q) * (1 - ss(i === o.waves - 1 ? 250 : PERIOD - 1.4, i === o.waves - 1 ? 420 : PERIOD + .8, q)); } return v; }
export const lastS = o => (o.waves - 1) * PERIOD + 420;
export const ETA_GLSL = `
float ts_ss(float a,float b,float v){ v=clamp((v-a)/(b-a),0.,1.); return v*v*(3.-2.*v); }
float ts_one(float s){ return s<-1.4?0.:s<1.6?1.12*ts_ss(-1.4,1.6,s):s<16.?1.12-.26*ts_ss(1.6,16.,s):s<105.?.86-.2*(s-16.)/89.:.66*(1.-ts_ss(105.,205.,s)); }
const float ts_A[5]=float[5](${AMPS.map(v => v.toFixed(2))});
float ts_eta(float s,vec3 o){ if(s<-${DRAW0}.) return 0.; float v=-o.y*ts_ss(-${DRAW0}.,-44.,s)*(1.-ts_ss(-1.4,.8,s)); int n=int(o.z+.5); for(int i=0;i<5;i++){ if(i>=n) break; float q=s-float(i)*${PERIOD}.; if(q<-60.) break; bool l=i==n-1; v+=o.x*ts_A[i]*ts_one(q); v-=o.y*.75*ts_ss(150.,215.,q)*(1.-ts_ss(l?250.:${PERIOD - 1.4},l?420.:${PERIOD + .8},q)); } return v; }
`;
// speed of the front: slow and high in shallow water, faster further out, as in nature (there it is ten times more). d = distance to the shore
export const speed = (d, H) => Math.sqrt(9.81 * (13 + .75 * H)) + Math.max(0, d - 500) * .055;
/** travel-time map for one tsunami. p: {x, z, H, wide}. -> {n, cell, tau, amp, wd, x, z (the shore point that is hit), dir} ; tau = 0 at that point */
const NC = METRO ? 208 : 160;
let WD = null; // distance to the shore on the coarse grid, once
export function shoreGrid(ground) { if (WD) return WD; const n = NC, c = 2 * REACH / n, W = new Float32Array(n * n), f = (i, j) => -shoreDist((i + .5) * c - REACH, (j + .5) * c - REACH), out = i => Math.abs((i + .5) * c - REACH) > HALF + 2 * c; /* outside the map every second point is enough */
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (!(out(i) || out(j)) || !(i & 1) && !(j & 1)) W[j * n + i] = f(i, j); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if ((out(i) || out(j)) && (i & 1 || j & 1)) { const i0 = i & ~1, j0 = j & ~1, i1 = Math.min(n - 2, i0 + 2), j1 = Math.min(n - 2, j0 + 2), a = (i & 1) / 2, b = (j & 1) / 2, q = (x, y) => { const v = W[y * n + x]; return v || (W[y * n + x] = f(x, y)); }; W[j * n + i] = (q(i0, j0) * (1 - a) + q(i1, j0) * a) * (1 - b) + (q(i0, j1) * (1 - a) + q(i1, j1) * a) * b; } return WD = W; }
export function travel(p) { const n = NC, c = 2 * REACH / n, wd = shoreGrid(), N = n * n, X = i => (i + .5) * c - REACH;
  // open sea: connected to the southern edge, and wide enough to be more than a river
  const sea = new Uint8Array(N), st = []; for (let i = 0; i < n; i++) { const k = (n - 1) * n + i; if (wd[k] > 150) { sea[k] = 1; st.push(k); } } while (st.length) { const k = st.pop(), i = k % n; for (const q of [i ? k - 1 : -1, i < n - 1 ? k + 1 : -1, k - n, k + n < N ? k + n : -1]) if (q >= 0 && !sea[q] && wd[q] > 150) { sea[q] = 1; st.push(q); } } for (let r = 0; r < 2; r++) { const L = []; for (let k = n; k < N - n; k++) if (!sea[k] && wd[k] > 0 && (sea[k - 1] || sea[k + 1] || sea[k - n] || sea[k + n])) L.push(k); for (const k of L) sea[k] = 1; }
  // the shore point: nearest sea to the wish
  let best = 1e18, bi = 0; for (let k = 0; k < N; k++) if (sea[k] && wd[k] < c * 1.7) { const x = X(k % n), z = X(k / n | 0); if (Math.abs(x) > HALF - 100 || Math.abs(z) > HALF - 100) continue; const d = (x - p.x) ** 2 + (z - p.z) ** 2; if (d < best) { best = d; bi = k; } } const tx = X(bi % n), tz = X(bi / n | 0);
  const inv = new Float32Array(N); for (let k = 0; k < N; k++) inv[k] = c / speed(wd[k], p.H);
  const src = 9000 + 60000 * p.wide * p.wide, sweep = open => { const T = new Float32Array(N).fill(1e9); for (let i = 0; i < n; i++) { const k = (n - 1) * n + i; if (open || sea[k]) T[k] = Math.hypot(X(i) - tx, src) / 260; } for (let r = 0; r < 3; r++) for (let q = 0; q < 4; q++) for (let a = 0; a < n; a++) { const j = q & 1 ? a : n - 1 - a; for (let b = 0; b < n; b++) { const i = q & 2 ? b : n - 1 - b, k = j * n + i; if (!open && !sea[k]) continue; const u = Math.min(i ? T[k - 1] : 1e9, i < n - 1 ? T[k + 1] : 1e9), v = Math.min(j ? T[k - n] : 1e9, j < n - 1 ? T[k + n] : 1e9), f = inv[k], d = Math.abs(u - v), t = d >= f ? Math.min(u, v) + f : (u + v + Math.sqrt(2 * f * f - d * d)) / 2; if (t < T[k]) T[k] = t; } } return T; };
  const tau = sweep(false), free = sweep(true), amp = new Float32Array(N), t0 = tau[bi], w = 500 + 1500 * p.wide + 14000 * p.wide ** 3, c0 = speed(0, p.H);
  for (let k = 0; k < N; k++) { const x = X(k % n), lee = Math.max(0, tau[k] - free[k] - 2); amp[k] = sea[k] ? (.12 + .88 * Math.exp(-(((x - tx) / w) ** 2))) * (.42 + .58 * Math.exp(-lee / 26)) * Math.sqrt(c0 / speed(wd[k], p.H)) : 0; } const a0 = amp[bi]; for (let k = 0; k < N; k++) { amp[k] = Math.min(1.12, amp[k] / a0); tau[k] = tau[k] < 1e8 ? tau[k] - t0 : 1e9; }
  // a few rings of land take the values of the sea next to them, so that reading between cells near the shore stays sane
  for (let r = 0; r < 5; r++) { const L = []; for (let k = n; k < N - n; k++) { if (tau[k] < 1e8) continue; let m = 1e9, a = 0; for (const q of [k - 1, k + 1, k - n, k + n]) if (tau[q] < m) { m = tau[q]; a = amp[q]; } if (m < 1e8) L.push(k, m + inv[k], a); } for (let i = 0; i < L.length; i += 3) { tau[L[i]] = L[i + 1]; amp[L[i]] = L[i + 2]; } } for (let k = 0; k < N; k++) if (tau[k] > 1e8) { tau[k] = 900; amp[k] = 0; }
  return { n, cell: c, tau, amp, wd, x: tx, z: tz }; }
/** bilinear read of a coarse map */
export function read(M, F, x, z) { const n = M.n; let a = (x + REACH) / M.cell - .5, b = (z + REACH) / M.cell - .5; a = cl(a, 0, n - 1.001); b = cl(b, 0, n - 1.001); const i = a | 0, j = b | 0, k = j * n + i; a -= i; b -= j; return (F[k] * (1 - a) + F[k + 1] * a) * (1 - b) + (F[k + n] * (1 - a) + F[k + n + 1] * a) * b; }
