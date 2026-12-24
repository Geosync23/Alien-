// puts n small filler buildings in front of the real ones, so that real ids pass 32767
import { HALF } from '../src/shared/const.js';
export function pad(city, n) { const B = city.buildings, m = B.count, o = { count: n + m }; for (const k in B) if (k !== 'count') { const a = B[k], C = new a.constructor(n + m); C.set(a, n); for (let i = 0; i < n; i++) C[i] = k === 'x' ? HALF - 40 - (i % 200) * 19 : k === 'z' ? HALF - 40 - ((i / 200) | 0) * 19 : k === 'nx' || k === 'nz' ? 2 : k === 'ny' ? 1 : k === 'style' ? 25 : k === 'seed' ? i : 0; o[k] = C; } return { ...city, buildings: o }; }
