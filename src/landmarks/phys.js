// Light rigid-body dynamics for broken landmark pieces. World space, one Float32 transform row per part (16 floats, see render.js).
// Body: {i,row offset, p[3], q[4], v[3], w[3], h[3] half extents, r, state}. States: S.*
export const S = { OK: 0, HINGE: 1, FREE: 2, REST: 3, GONE: 4, ANIM: 5 };
export const G = 9.81;
const C = new Float32Array(3);
export function qrot(q, x, y, z, o) { const a = q[0], b = q[1], c = q[2], w = q[3], tx = 2 * (b * z - c * y), ty = 2 * (c * x - a * z), tz = 2 * (a * y - b * x); o[0] = x + w * tx + b * tz - c * ty; o[1] = y + w * ty + c * tx - a * tz; o[2] = z + w * tz + a * ty - b * tx; return o; }
export function qirot(q, x, y, z, o) { const a = -q[0], b = -q[1], c = -q[2], w = q[3], tx = 2 * (b * z - c * y), ty = 2 * (c * x - a * z), tz = 2 * (a * y - b * x); o[0] = x + w * tx + b * tz - c * ty; o[1] = y + w * ty + c * tx - a * tz; o[2] = z + w * tz + a * ty - b * tx; return o; }
export function qmul(a, b, o) { const x = a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], y = a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], z = a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], w = a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]; o[0] = x; o[1] = y; o[2] = z; o[3] = w; return o; }
export function qaxis(x, y, z, a, o) { const s = Math.sin(a / 2); o[0] = x * s; o[1] = y * s; o[2] = z * s; o[3] = Math.cos(a / 2); return o; }
const rc = new Float32Array(3), t1 = new Float32Array(3), t2 = new Float32Array(3);
// returns impact speed of the hardest new contact (0 if none)
export function stepBody(b, dt, floor, wet) { const p = b.p, q = b.q, v = b.v, w = b.w, h = b.h; const inW = wet && p[1] < 0; v[1] -= G * (inW ? .3 : 1) * dt; if (inW) { const k = Math.exp(-1.6 * dt); v[0] *= k; v[1] *= k; v[2] *= k; w[0] *= k; w[1] *= k; w[2] *= k; }
  p[0] += v[0] * dt; p[1] += v[1] * dt; p[2] += v[2] * dt; const hx = w[0] * dt * .5, hy = w[1] * dt * .5, hz = w[2] * dt * .5, a = q[0], c = q[1], d = q[2], e = q[3]; q[0] += hx * e + hy * d - hz * c; q[1] += hy * e + hz * a - hx * d; q[2] += hz * e + hx * c - hy * a; q[3] += -hx * a - hy * c - hz * d; const l = 1 / Math.hypot(q[0], q[1], q[2], q[3]); q[0] *= l; q[1] *= l; q[2] *= l; q[3] *= l;
  if (p[1] - b.r > floor(p[0], p[2]) + 2) { b.still = 0; return 0; }
  const ix = 1 / ((h[1] * h[1] + h[2] * h[2]) / 3 + .05), iy = 1 / ((h[0] * h[0] + h[2] * h[2]) / 3 + .05), iz = 1 / ((h[0] * h[0] + h[1] * h[1]) / 3 + .05); let pen = 0, n = 0, hit = 0;
  for (let k = 0; k < 8; k++) { qrot(q, k & 1 ? h[0] : -h[0], k & 2 ? h[1] : -h[1], k & 4 ? h[2] : -h[2], rc); const g = floor(p[0] + rc[0], p[2] + rc[2]) - (p[1] + rc[1]); if (g <= 0) continue; n++; if (g > pen) pen = g;
    const vx = v[0] + w[1] * rc[2] - w[2] * rc[1], vy = v[1] + w[2] * rc[0] - w[0] * rc[2], vz = v[2] + w[0] * rc[1] - w[1] * rc[0]; if (vy >= 0) continue; if (-vy > hit) hit = -vy;
    const imp = (nx, ny, nz, vn, lim) => { const cx = rc[1] * nz - rc[2] * ny, cy = rc[2] * nx - rc[0] * nz, cz = rc[0] * ny - rc[1] * nx; qirot(q, cx, cy, cz, t1); t1[0] *= ix; t1[1] *= iy; t1[2] *= iz; qrot(q, t1[0], t1[1], t1[2], t2); const den = 1 + t2[0] * cx + t2[1] * cy + t2[2] * cz; let j = vn / den; if (j > lim) j = lim; v[0] += nx * j; v[1] += ny * j; v[2] += nz * j; w[0] += t2[0] * j; w[1] += t2[1] * j; w[2] += t2[2] * j; return j; };
    const jn = imp(0, 1, 0, -vy * (hit > 4 ? 1.22 : 1.02) * .6, 1e9); const vt = Math.hypot(vx, vz); if (vt > .01) imp(-vx / vt, 0, -vz / vt, vt * .5, jn * .75); }
  if (n) { p[1] += Math.min(pen, 1.2) * .45; const k = Math.exp(-dt * (n > 2 ? 3.5 : 1.1)); w[0] *= k; w[1] *= k; w[2] *= k; v[0] *= k; v[2] *= k; const en = v[0] * v[0] + v[1] * v[1] + v[2] * v[2] + (w[0] * w[0] + w[1] * w[1] + w[2] * w[2]) * b.r * b.r * .3; b.contact = (b.contact || 0) + dt; if (en < .5 || b.contact > 9) b.still = (b.still || 0) + dt; else b.still = 0; } return hit; }
