// The lie of the land: signed distance to water, natural terrain, districts, arterial layout. Pure; also used by the renderer for the backdrop beyond the map edge.
import { HALF } from '../shared/const.js';
import { fbm } from '../shared/rng.js';
export const sstep = (a, b, x) => { x = (x - a) / (b - a); x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); };
export const lerp = (a, b, t) => a + (b - a) * t;
export function catmull(P, step = 40, closed = false) { // -> resampled at ~equal arc length
  const n = P.length, g = i => closed ? P[(i + n) % n] : P[Math.max(0, Math.min(n - 1, i))], raw = []; const m = closed ? n : n - 1;
  for (let i = 0; i < m; i++) { const a = g(i - 1), b = g(i), c = g(i + 1), d = g(i + 2); const D = Math.hypot(c[0] - b[0], c[1] - b[1]), K = Math.max(2, Math.ceil(D / 8)); for (let k = 0; k < K; k++) { const t = k / K, t2 = t * t, t3 = t2 * t; const o = []; for (let q = 0; q < b.length; q++) o.push(.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t2 + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t3)); raw.push(o); } }
  raw.push(closed ? raw[0].slice() : P[n - 1].slice()); return resample(raw, step); }
export function resample(raw, step) { let L = 0; for (let i = 1; i < raw.length; i++) L += Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]); const N = Math.max(1, Math.round(L / step)), out = [raw[0].slice()]; let k = 1, acc = 0; const d = L / N;
  for (let i = 1; i < N; i++) { const T = i * d; for (;;) { const l = Math.hypot(raw[k][0] - raw[k - 1][0], raw[k][1] - raw[k - 1][1]); if (acc + l >= T || k >= raw.length - 1) { const t = l > 0 ? (T - acc) / l : 0; out.push(raw[k].map((v, q) => raw[k - 1][q] + (v - raw[k - 1][q]) * t)); break; } acc += l; k++; } }
  out.push(raw[raw.length - 1].slice()); return out; }
function polyD(P, x, z) { // distance to polyline of [x,z,halfwidth]: returns min(d - hw)
  let m = 1e9; for (let i = 1; i < P.length; i++) { const a = P[i - 1], b = P[i], dx = b[0] - a[0], dz = b[1] - a[1]; let t = ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz); t = t < 0 ? 0 : t > 1 ? 1 : t; const ex = x - a[0] - dx * t, ez = z - a[1] - dz * t; const d = Math.sqrt(ex * ex + ez * ez) - (a[2] + (b[2] - a[2]) * t); if (d < m) m = d; } return m; }
export const RIVER = catmull([[1500, -3200, 80], [1420, -2500, 70], [1330, -1980, 62], [1120, -1520, 62], [800, -1170, 64], [640, -800, 62], [655, -400, 52], [660, -40, 50], [490, 290, 62], [170, 500, 66], [-190, 640, 70], [-510, 860, 82], [-650, 1160, 115], [-700, 1500, 190], [-720, 2100, 330]], 60);
export const RIVER2 = catmull([[640, -850, 45], [800, -760, 45], [950, -560, 45], [1000, -240, 45], [900, 80, 45], [690, 290, 45], [450, 330, 45]], 50);
export const COAST = [[-9000, 1750], [-2400, 1650], [-1700, 1570], [-1250, 1500], [-850, 1450], [-300, 1390], [300, 1330], [760, 1400], [1200, 1430], [1700, 1420], [2400, 1480], [9000, 1900]];
const COASTS = catmull(COAST.slice(1, -1), 70); COASTS.unshift(COAST[0]); COASTS.push(COAST[COAST.length - 1]);
export const PIERS = [{ x: 780, z: 1560, hx: 44, hz: 190 }, { x: 1010, z: 1570, hx: 50, hz: 190 }, { x: 1270, z: 1580, hx: 50, hz: 200 }, { x: 1530, z: 1590, hx: 50, hz: 200 }, { x: 1790, z: 1570, hx: 44, hz: 170 }];
export const LAKE = { x: -235, z: -800, rx: 125, rz: 78 };
export const ISLET = { x: -60, z: 1740, r: 95 };
export const isBeach = (x, z) => x < -1030 && z > 1200;
function coastD(x, z) { let m = 1e9, sg = 1; for (let i = 1; i < COASTS.length; i++) { const a = COASTS[i - 1], b = COASTS[i], dx = b[0] - a[0], dz = b[1] - a[1]; let t = ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz); t = t < 0 ? 0 : t > 1 ? 1 : t; const ex = x - a[0] - dx * t, ez = z - a[1] - dz * t, d = ex * ex + ez * ez; if (d < m) { m = d; sg = dx * ez - dz * ex < 0 ? 1 : -1; } } return Math.sqrt(m) * sg; }
// signed distance-ish to water (>0 land). shore = river + sea only, all = plus lake and man-made piers
export function shoreDist(x, z) { return Math.min(polyD(RIVER, x, z), polyD(RIVER2, x, z), coastD(x, z)); }
export function lakeDist(x, z) { const ax = (x - LAKE.x) / LAKE.rx, az = (z - LAKE.z) / LAKE.rz; return (Math.sqrt(ax * ax + az * az) - 1 + (Math.sin(Math.atan2(az, ax) * 3 + 1) * .12)) * LAKE.rz; }
export function pierDist(x, z) { let m = -1e9; for (const p of PIERS) { const dx = Math.abs(x - p.x) - p.hx, dz = Math.abs(z - p.z) - p.hz; const d = -(Math.hypot(Math.max(dx, 0), Math.max(dz, 0)) + Math.min(Math.max(dx, dz), 0)); if (d > m) m = d; } const i = ISLET.r - Math.hypot(x - ISLET.x, z - ISLET.z) * (1 + .12 * Math.sin(3 * Math.atan2(z - ISLET.z, x - ISLET.x))); return Math.max(m, i); }
export const SITES = { spire: { x: 30, z: -60, r: 58 }, capitol: { x: -1010, z: -62, r: 135 }, stadium: { x: 1505, z: -640, r: 150 }, station: { x: 285, z: -640, r: 98 }, cathedral: { x: 846, z: -275, r: 50 } };
export const QW = 9; // hard shores: terrain drops to the bed this far behind the quay wall; the promenade cap (DECK) spans the gap
export const FLEET = { x: 420, z: 1745, w: 480, h: 560 }; // kept clear: open deep water in the bay
const g2 = (x, z, cx, cz, s) => Math.exp(-((x - cx) ** 2 + (z - cz) ** 2) / (s * s));
// natural terrain, before road grading. wd = distance to any water
export function baseHeight(x, z, wd, seed = 7) {
  const soft = isBeach(x, z) || Math.hypot(x - ISLET.x, z - ISLET.z) < 220 || Math.hypot(x - LAKE.x, z - LAKE.z) < 420; if (wd < (soft ? 0 : QW)) { wd = Math.min(wd, 0); const b = Math.hypot(x - LAKE.x, z - LAKE.z) < 260 ? 1 : Math.max(z > 1200 ? sstep(-880, -1060, x) : 0, sstep(320, 150, Math.hypot(x - ISLET.x, z - ISLET.z))); return lerp(Math.max(-26, -4.5 + wd * .13), Math.max(-14, wd * .07 - .1), b); }
  const hill = sstep(1180, 120, Math.hypot(x + 1530, (z + 1480))); const f = fbm(x * .0021 + seed, z * .0021, 4), f2 = fbm(x * .0055 + 5, z * .0055 + seed, 3);
  let h = 3 + 15 * f + 10 * g2(x, z, 20, -60, 420) + 30 * g2(x, z, -830, 400, 300) + 13 * g2(x, z, -1010, -62, 260) + 34 * sstep(900, 100, Math.hypot(x - 1950, z + 1850)) + 14 * g2(x, z, 1750, 200, 450) + 118 * hill * (.62 + .8 * f2);
  h *= lerp(1, .15, sstep(700, 1000, z) * sstep(250, 550, x)); if (Math.hypot(x - ISLET.x, z - ISLET.z) < 220) return 1.2 + 8 * sstep(0, 60, wd);
  const lake = Math.hypot(x - LAKE.x, z - LAKE.z) < 420 ? 1 : 0; const beach = isBeach(x, z) ? 1 : 0;
  const lo = beach ? .15 + 4.4 * sstep(0, 75, wd) : lake ? Math.min(4.5, .25 + wd * .12) : 4.5; return lo + h * sstep(beach ? 60 : 26, beach ? 330 : 250, wd); }
export const DISTRICTS = ['Zenith Quarter', 'Meridian Point', 'Old Harrow', 'Crown Isle', 'Cinder Hill', 'Port Calder', 'Lindenfield', 'Eastmarch', 'Halcyon Shore', 'Northgate', 'The Meads', 'Foundry Row', 'Solace Park'];
const SEEDS = [[20, -60, 0, 1.55], [1290, 40, 1, 1.0], [-760, 440, 2, 1.12], [-560, 560, 2, .8], [-1500, -1450, 4, 1.5], [-1150, -1000, 4, .9], [-1850, -800, 4, 1], [1100, 1350, 5, 1.25], [1700, 1250, 5, 1.15], [-300, -1500, 6, 1], [-650, -650, 6, .9], [100, 950, 6, 1.05], [-250, 1200, 6, 1], [1750, 350, 7, 1.1], [1500, 700, 7, .8], [-1500, 1250, 8, 1.1], [-1000, 1300, 8, .9], [-1700, 350, 9, 1.25], [1750, -1500, 9, 1.35], [400, -1800, 9, 1.0], [700, -1750, 9, 1], [-1010, -62, 10, .75], [650, 850, 11, .95], [900, 500, 11, .85], [1500, -650, 7, .9]];
export function districtAt(x, z, onIsland) { if (onIsland) return 3; const wx = x + 90 * (fbm(x * .004, z * .004, 2) - .4), wz = z + 90 * (fbm(z * .004 + 9, x * .004, 2) - .4); let m = 1e9, b = 0; for (const s of SEEDS) { const d = Math.hypot(wx - s[0], wz - s[1]) / s[3]; if (d < m) { m = d; b = s[2]; } } return b; }
const circle = (cx, cz, rx, rz, n = 10, ph = 0) => Array.from({ length: n }, (_, i) => { const a = ph + i / n * Math.PI * 2; return [cx + Math.cos(a) * rx, cz + Math.sin(a) * rz]; });
// arterials: pts, half width, kind (1 avenue), lanes per direction, closed, name
export const ART = [
  { name: 'outer', closed: true, hw: 14, lanes: 2, pr: 3, pts: [[1660, -60], [1690, -560], [1620, -960], [1270, -1290], [800, -1450], [300, -1430], [-330, -1330], [-850, -1010], [-1200, -520], [-1290, 40], [-1210, 540], [-1060, 900], [-700, 1130], [-250, 1120], [300, 1100], [850, 1150], [1300, 1060], [1560, 620]] },
  { name: 'loop', closed: true, hw: 13, lanes: 2, pr: 3, pts: circle(20, -90, 445, 400, 12, .2).map(([x, z], i) => [x + [0, 10, -20, 15, 0, -15, 20, 0, -20, 10, 25, 0][i], z + [10, -10, 0, 20, -15, 0, 15, -20, 0, 15, -10, 0][i]]) },
  { name: 'crosstown', hw: 13, lanes: 2, pr: 3, pts: [[-690, -2200], [-590, -1700], [-560, -1300], [-640, -900], [-700, -450], [-690, 0], [-640, 330], [-480, 600], [-280, 850], [80, 860], [480, 780], [860, 800], [1130, 620], [1210, 220], [1190, -250], [1240, -700], [1400, -1150], [1600, -1600], [1640, -2200]] },
  { name: 'circle', closed: true, hw: 7.5, lanes: 1, pr: 2, step: 26, pts: circle(30, -60, 78, 78, 12) },
  { name: 'boulevard', hw: 17, lanes: 3, pr: 2, pts: [[-28, -60], [-300, -62], [-600, -62], [-862, -62]] },
  { name: 'east', hw: 12, lanes: 2, pr: 1, pts: [[88, -60], [300, -90], [460, -110], [840, -90], [1200, 20], [1600, 110], [2200, 160]] },
  { name: 'southeast', hw: 11, lanes: 2, pr: 1, pts: [[75, -15], [250, 130], [400, 310], [560, 520], [760, 780], [900, 1130], [1010, 1330]] },
  { name: 'south', hw: 11, lanes: 2, pr: 1, pts: [[30, 0], [20, 200], [-30, 420], [10, 640], [60, 860], [60, 1100], [20, 1320]] },
  { name: 'southwest', hw: 10, lanes: 2, pr: 1, pts: [[-20, -15], [-180, 130], [-380, 230], [-640, 330], [-930, 480], [-1200, 640], [-1600, 900], [-2200, 1080]] },
  { name: 'northwest', hw: 10, lanes: 1, pr: 1, pts: [[-20, -110], [-200, -270], [-380, -420], [-620, -560], [-870, -760], [-1150, -960], [-1330, -1230], [-1650, -1300], [-1850, -1560], [-2200, -1650]] },
  { name: 'north', hw: 12, lanes: 2, pr: 1, pts: [[40, -120], [70, -300], [110, -520], [130, -800], [90, -1100], [60, -1420], [180, -1750], [160, -2200]] },
  { name: 'northeast', hw: 11, lanes: 2, pr: 1, pts: [[80, -110], [220, -270], [380, -430], [560, -580], [780, -640], [1000, -800], [1260, -900], [1620, -1100], [2200, -1250]] },
  { name: 'west', hw: 11, lanes: 2, pr: 1, pts: [[-1275, -62], [-1500, -40], [-1800, 60], [-2200, 40]] },
  { name: 'capN', hw: 9, lanes: 1, pr: 1, pts: [[-862, -62], [-850, -190], [-930, -260], [-1060, -275], [-1240, -260]] },
  { name: 'capS', hw: 9, lanes: 1, pr: 1, pts: [[-862, -62], [-850, 66], [-930, 136], [-1060, 150], [-1285, 130]] },
  { name: 'islandspine', hw: 8, lanes: 1, pr: 1, pts: [[700, -700], [800, -520], [748, -275], [860, -90], [780, 160]] },
  { name: 'eastspine', hw: 9, lanes: 1, pr: 1, pts: [[1880, -2200], [1870, -1500], [1890, -900], [1860, -300], [1900, 300], [1850, 900], [1870, 1380]] },
  { name: 'hillA', hw: 7, lanes: 1, pr: 1, pts: [[-1270, 200], [-1560, -160], [-1600, -480], [-1480, -760], [-1560, -1050], [-1880, -1120], [-2200, -980]] },
  { name: 'hillB', hw: 7, lanes: 1, pr: 1, pts: [[-560, -1500], [-860, -1420], [-1080, -1560], [-1280, -1500], [-1500, -1620], [-1480, -1850], [-1560, -2200]] },
  { name: 'hillC', hw: 7, lanes: 1, pr: 1, pts: [[-860, -1000], [-960, -1200], [-900, -1430], [-1010, -1750], [-960, -2200]] },
  { name: 'westspine', hw: 8, lanes: 1, pr: 1, pts: [[-2200, -520], [-1840, -420], [-1590, -300], [-1660, 60], [-1580, 420], [-1600, 900], [-1480, 1200], [-1460, 1440]] },
  { name: 'northmid', hw: 8, lanes: 1, pr: 1, pts: [[-660, -1720], [-200, -1690], [180, -1760], [620, -1700], [980, -1760]] },
  { name: 'eastmid', hw: 8, lanes: 1, pr: 1, pts: [[1060, 350], [1210, 360], [1600, 420], [1890, 400], [2200, 460]] },
  { name: 'northside', hw: 8, lanes: 1, pr: 1, pts: [[-600, -1050], [-380, -1040], [-100, -1085], [90, -1060], [420, -1080], [620, -1010]] },
];
