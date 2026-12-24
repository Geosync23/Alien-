// Pure base layouts in local metres (+z = gate side), shared by bases.js (sim) and m_base.js (models). Sites are split in sectors, one mesh each.
// ---- army base: gate (0,+d/2), spine road along x = 0
export function armyLayout(w, d) { const W = w / 2 - 6, D = d / 2 - 6, o = { W, D, gate: [0, D + 14], pads: [], muster: [], bar: [], tents: [], park: [], towers: [], mags: [] };
  const L = -W + 10, R = W - 10; // usable x range
  for (let j = 0; j < 2; j++) for (let i = 0; i < 3; i++) { const x = L + 22 + i * Math.min(46, (-26 - L - 40) / 2), z = -D + 30 + j * 46; o.pads.push([x, z]); }
  const bw = Math.min(40, (R - 34) / 3 - 8); for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) o.bar.push([34 + bw / 2 + i * (bw + 9), D - 34 - j * 26, bw, 12]);
  o.motor = { x0: L + 2, x1: -20, z0: 2, z1: D - 22 }; const m = o.motor, nx = Math.floor((m.x1 - m.x0 - 8) / 8); for (let r = 0; r < 4; r++) for (let i = 0; i < nx; i++) if (i !== nx >> 1) o.park.push([m.x0 + 8 + i * 8, m.z0 + 13 + r * ((m.z1 - m.z0 - 24) / 3), r]);
  o.cmd = [R - 32, -18, 44, 26]; o.parade = [44, -20, 58, 40]; o.mast = [R - 66, -44]; o.radar = [R - 8, -46]; for (let j = 0; j < 3; j++) for (let i = 0; i < 4; i++) o.tents.push([32 + i * 17, -D + 20 + j * 21]); o.fuel = [R - 24, -D + 26, 40, 34]; for (let i = 0; i < 3; i++) o.mags.push([R - 78, -D + 16 + i * 20]);
  o.shops = d < 290 ? [] : [0, 1, 2].map(i => [L + 28 + i * 52, -26, 38, 22]);
  o.towers = [[-W, -D], [W, -D], [-W, D], [W, D], [0, -D], [-W, 0], [W, 0]]; o.guns = [[-20, D + 6], [20, D + 6]];
  o.muster = [[-8, D - 30], [8, D - 30], [-8, D - 62], [8, D - 62], [-8, D - 94], [8, D - 94], [30, -20], [54, -20], [-8, -30], [-8, -70]]; return o; }
// ---- airfield: runway along x at the back, apron in the middle, hangars and gate at the front
export function airLayout(w, d) { const W = w / 2 - 6, D = d / 2 - 6, o = { W, D, rw: 21, rz: -D + 34, tz: -D + 84 }; o.gate = [-W * .1, D + 14]; o.apron = { x0: -W * .78, x1: W * .82, z0: o.tz + 14, z1: D - 58 }; o.hang = []; for (let i = 0; i < 6; i++) o.hang.push([-W * .62 + i * W * .16 + (i > 2 ? W * .2 : 0), D - 38, 46, 36]); o.tower = [W * .49, D - 34]; o.term = [W * .62, D - 32, 74, 22]; o.shelters = [0, 1, 2, 3].map(i => [-W + 22 + i * 27, D - 30, 22, 26]);
  o.pads = [0, 1, 2, 3].map(i => [W * .87, o.tz + 24 + i * 34]).filter(p => p[1] < D - 40); o.cargo = [0, 1, 2].map(i => [-W * .55 + i * W * .22, (o.apron.z0 + o.apron.z1) / 2 + 2]); o.jets = Array.from({ length: 12 }, (_, i) => [W * .1 + (i % 6) * 19, o.apron.z0 + 12 + (i / 6 | 0) * 28]); o.fuel = [W - 34, D - 24, 44, 26]; o.radar = [-W + 18, o.tz + 16]; o.towers = [[-W, D], [W, D], [-W, -D], [W, -D], [o.gate[0] - 30, D], [o.gate[0] + 30, D]];
  o.muster = [-.1, -.1, -.1, -.02, -.18].map((k, i) => [W * k + (i % 2 ? 9 : -9), i < 3 ? D - 20 - i * 18 : D - 62]); return o; }

export const armySites = s => { const o = armyLayout(s.w, s.d), m = o.motor; return [['army_wall', 0, 0], ['army_motor', (m.x0 + m.x1) / 2, (m.z0 + m.z1) / 2 - 16], ['army_hq', o.W / 2, o.D * .3], ['army_log', 0, -o.D * .66]].map(q => ({ kind: q[0], off: [q[1], q[2]], lay: o })); };
export const airSites = s => { const o = airLayout(s.w, s.d); return [['air_strip', 0, o.rz + 20], ['air_west', -o.W * .5, o.D * .35], ['air_east', o.W * .5, o.D * .35]].map(q => ({ kind: q[0], off: [q[1], q[2]], lay: o })); };
