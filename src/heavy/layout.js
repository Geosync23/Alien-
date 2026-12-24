// Field layout and slot map of world.heavy (HEAVY_STRIDE floats per slot), shared by the sim (heavy/sim.js) and the renderer (heavy/render.js).
import { HEAVY_STRIDE } from '../shared/const.js';
export const HV = { STATE: 0 /* 0 = empty */, X: 1, Y: 2, Z: 3, YAW: 4, PITCH: 5 /* + = nose down (THREE rotation.x) */, ROLL: 6 /* rotation.z */, HP: 7 /*0..1*/, SHIELD: 8 /*0..1*/, T: 9 /* s in state */, A: 10, B: 11, C: 12, D: 13, E: 14, F: 15 };
export const HT = { COLOSSUS: 0, BOMBER: 1, CARRIER: 2, CRUISER: 3, DESTROYER: 4, MLRS: 5, HOWITZER: 6, EXT: 7 };
// slots:      0-3 colossi | 4-13 bombers | 14 carrier, 15-16 cruisers, 17-19 destroyers | 20-35 artillery (batteries of 4: MLRS, howitzer, MLRS, howitzer) | 36-47 colossus extension rows (3 each)
export const S0 = { COL: 0, BOM: 4, FLT: 14, ART: 20, EXT: 36 }, SN = { COL: 4, BOM: 10, FLT: 6, ART: 16 };
export const slotType = i => i < 4 ? HT.COLOSSUS : i < 14 ? HT.BOMBER : i === 14 ? HT.CARRIER : i < 17 ? HT.CRUISER : i < 20 ? HT.DESTROYER : i < 36 ? (((i - 20) >> 2) & 1 ? HT.HOWITZER : HT.MLRS) : HT.EXT;
export const slotTeam = i => i < 4 ? 1 : 0;
// COLOSSUS  X,Y,Z = hull centre. A speed, B head yaw (relative), C head pitch (+ down), D cutting ray 0..1, E ray charge 0..1, F hit flash 0..1
export const CS = { NONE: 0, DROP: 1, LAND: 2, WALK: 3, STAGGER: 4, KNEEL: 5, TOPPLE: 6, WRECK: 7 };
// ext rows (48 floats from extOff(i)): FEET 4 x [x,y,z,lift 0..1] (FL, FR, BL, BR; left = +x); RAY hit point xyz; ARM 2 x [strike 0..1]; crouch; armour plates lost (bit mask); topple progress 0..1, topple dir (world yaw); mortar flash
export const EX = { FEET: 0, RAY: 16, ARML: 19, ARMR: 20, CROUCH: 21, PLATES: 22, TOPPLE: 23, TDIR: 24, FLASH: 25, WET: 26 };
export const extOff = i => (S0.EXT + i * 3) * HEAVY_STRIDE;
// BOMBER    A speed, B bomb bay 0..1, C burning 0..1
export const BS = { NONE: 0, FLY: 1, DYING: 2, WRECK: 3 };
// WARSHIP   Y = waterline height (sinks below 0). A speed, B/C fore/aft gun yaw (relative), D gun elevation, E recoil 0..1, F burning 0..1
export const WS = { NONE: 0, UNDERWAY: 1, STATION: 2, SINKING: 3 };
// ARTILLERY A launcher yaw (relative), B elevation, C recoil 0..1, D odometer m, E deployed 0..1, F rounds left 0..1
export const AS = { NONE: 0, DRIVE: 1, DEPLOY: 2, FIRE: 3, WRECK: 4 };
export const HRAD = [58, 26, 150, 78, 70, 7, 7]; // targeting radius by type
export const HLEN = [100, 24, 316, 176, 154, 12, 12], HBEAM = [60, 62, 40, 20, 18, 4, 4];
// EV.HEAVY kinds, d field. The flight path is a cubic Bezier both sides evaluate with path().
export const HSHOT = { SHELL: 0, ROCKET: 1, NAVAL: 2, VLS: 3, BOMB: 4, PLASMA: 5 };
export function path(kind, x0, y0, z0, x1, y1, z1, h, o) { // -> o[12] control points
  const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0; o[0] = x0; o[1] = y0; o[2] = z0; o[9] = x1; o[10] = y1; o[11] = z1;
  if (kind === HSHOT.VLS) { o[3] = x0 + dx * .02; o[4] = y0 + h * 1.25; o[5] = z0 + dz * .02; o[6] = x0 + dx * .5; o[7] = Math.max(y0, y1) + h * 1.05; o[8] = z0 + dz * .5; }
  else if (kind === HSHOT.BOMB) { o[3] = x0 + dx / 3; o[4] = y0; o[5] = z0 + dz / 3; o[6] = x0 + dx * 2 / 3; o[7] = y0 + dy / 3; o[8] = z0 + dz * 2 / 3; }
  else { const k = h * 4 / 3; o[3] = x0 + dx / 3; o[4] = y0 + dy / 3 + k; o[5] = z0 + dz / 3; o[6] = x0 + dx * 2 / 3; o[7] = y0 + dy * 2 / 3 + k; o[8] = z0 + dz * 2 / 3; }
  return o; }
// Colossus dimensions used by both sides (hull-local, metres)
export const CD = { STAND: 84, HIP: [[19, -1, 21], [-19, -1, 21], [19, -1, -21], [-19, -1, -21]], REST: [[40, 45], [-40, 45], [42, -43], [-42, -43]], THIGH: 48, SHIN: 82, ANKLE: 6, NECK: [0, 4, 34], NL: 13, HEAD: 20, STRIDE: 46 };
