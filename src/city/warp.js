// Layout of the Capital map (pure)
import { HALF, CAPITAL } from '../shared/const.js';
// CAPITAL = mega with shorter distances. All data below is written in mega coordinates. warp() moves a place towards downtown: nothing changes within R0, beyond it the radius shrinks by KW, so mega's border lands on capital's.
// Lines, sites and centres are warped; smooth fields (urbanity, natural height) are looked up at the mega position with unwarp(). Widths of roads, water, blocks and buildings keep their real size. On every other map both functions return their input.
const R0 = 2400; export const HM = CAPITAL ? 6656 : HALF; const KW = (HALF - R0) / (HM - R0);
export const warp = (x, z) => { if (!CAPITAL) return [x, z]; const r = Math.hypot(x, z), k = r > R0 ? (R0 + (r - R0) * KW) / r : 1; return [x * k, z * k]; };
export const unwarp = (x, z) => { if (!CAPITAL) return [x, z]; const r = Math.hypot(x, z), k = r > R0 ? (R0 + (r - R0) / KW) / r : 1; return [x * k, z * k]; };
