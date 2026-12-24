// Per-building look: palettes and facade parameters, packed into a float texture the shader reads.
import { STYLE as S, CW, CH } from '../shared/const.js'; import { mulberry } from '../shared/rng.js'; import { VAR } from './massing.js';
export const TEXELS = 8; // static texels per building
export const KIND = { WALL: 0, ROOF: 1, TRIM: 2, METAL: 3, PITCH: 4, BEACON: 5, TANK: 6, HELIPAD: 7, BROKEN: 8, SLAB: 9, RUBBLE: 10, AWNING: 11, SEATS: 12, FIELD: 13, DOME: 14, COLUMN: 15, REBAR: 16, BALCONY: 17, VAULT: 18, LAMP: 19, SIGN: 20, FALL: 128 };
// wall pattern ids: 0 plain/stucco 1 brick 2 stone blocks 3 curtain wall 4 corrugated 5 siding 6 concrete panels 7 open parking decks
const BRICK = [[.27, .1, .065], [.33, .15, .09], [.22, .085, .06], [.36, .22, .14], [.3, .19, .13], [.17, .075, .06], [.42, .32, .22]], STONE = [[.5, .43, .33], [.42, .36, .28], [.55, .5, .42], [.36, .32, .28], [.47, .37, .26]], CONC = [[.36, .34, .31], [.29, .28, .27], [.42, .38, .33], [.33, .3, .26]];
const STUCCO = [[.62, .54, .42], [.6, .42, .3], [.55, .5, .46], [.5, .56, .56], [.62, .57, .36], [.45, .27, .2], [.66, .62, .56]], SIDE = [[.6, .58, .53], [.34, .4, .45], [.5, .42, .3], [.3, .36, .3], [.62, .54, .4], [.45, .2, .16], [.24, .28, .34]];
const GLASS = [[.05, .12, .17], [.04, .1, .1], [.07, .09, .13], [.13, .1, .06], [.03, .06, .11], [.08, .14, .17], [.1, .07, .09]], TRIM = [[.62, .58, .5], [.45, .42, .38], [.2, .19, .18], [.7, .67, .6]], ROOFC = [[.2, .08, .055], [.09, .09, .1], [.14, .1, .075], [.26, .12, .07], [.11, .13, .13]];
const ACC = [[.5, .06, .05], [.05, .22, .3], [.06, .26, .12], [.5, .3, .05], [.3, .08, .28], [.07, .1, .35], [.55, .5, .42], [.6, .18, .05]];
export function styleParams(B, b, sh, canyon, o, i, by = B.y[b]) { // writes TEXELS*4 floats at o[i]; returns mesher options
  const st = B.style[b], nx = B.nx[b], ny = B.ny[b], nz = B.nz[b], R = mulberry(B.seed[b] * 97 + 3), pick = a => a[(R() * a.length) | 0], r = R(), v = R(); let wall = pick(CONC), pat = 6, W = 3.5, ww = .5, wh = .55, sill = .24, glass = [.035, .045, .055], trim = pick(TRIM), acc = pick(ACC), shop = 0, rec = .28, lit = .3, mull = 1, para = .9, inset = 0, corn = 0, refl = .1, band = 0;
  switch (st) {
    case S.HOUSE: wall = r < .35 ? pick(BRICK) : r < .7 ? pick(SIDE) : pick(STUCCO); pat = r < .35 ? 1 : r < .7 ? 5 : 0; W = 3.5; ww = .36; wh = .42; sill = .28; rec = .12; mull = 2; para = 0; inset = 1.5; trim = TRIM[3]; acc = pick(ROOFC); lit = .4; break;
    case S.ROWHOUSE: wall = r < .72 ? pick(BRICK) : pick(STUCCO); pat = r < .72 ? 1 : 0; W = 2.33; ww = .44; wh = .56; sill = .22; rec = .2; mull = 2; para = .7; corn = .45; acc = pick(ROOFC); lit = .42; break;
    case S.APARTMENT: wall = r < .5 ? pick(BRICK) : r < .75 ? pick(CONC) : pick(STUCCO); pat = r < .5 ? 1 : r < .75 ? 6 : 0; W = v < .5 ? 3.5 : 2.8; ww = v < .5 ? .5 : .56; wh = .5; lit = .45; shop = R() < .45 ? 1 : 0; mull = 2; corn = r < .5 && R() < .5 ? .4 : 0; band = r >= .5 && ny > 2 ? 1 : 0; break;
    case S.OFFICE_GLASS: glass = pick(GLASS); wall = r < .6 ? pick(CONC).map(c => c * .7) : pick(STONE); pat = 3; W = v < .5 ? 1.75 : 2.33; ww = .94; wh = .74 - .12 * R(); sill = .1; rec = .06; refl = .3; shop = 2; lit = .32; trim = [.12, .12, .13]; if (r > .72) { pat = 6; ww = 1; wh = .5; sill = .28; rec = .25; } break;
    case S.OFFICE_STONE: wall = r < .7 ? pick(STONE) : pick(BRICK); pat = r < .7 ? 2 : 1; W = 2.8; ww = .46; wh = .6; sill = .2; rec = .45; corn = .8; shop = 2; mull = 2; lit = .34; trim = wall.map(c => Math.min(.7, c * 1.25)); break;
    case S.TOWER_GLASS: glass = pick(GLASS); wall = glass.map(c => c * 1.3 + .02); pat = 3; W = 1.75; ww = .95; wh = .8; sill = .06; rec = .04; refl = .42; shop = 2; lit = .26; trim = r < .5 ? [.3, .31, .33] : [.05, .05, .06]; para = 2.2; break;
    case S.TOWER_DECO: wall = r < .75 ? pick(STONE) : BRICK[3]; pat = 2; W = 2.33; ww = .5; wh = .72; sill = .12; rec = .5; mull = 2; corn = .35; shop = 2; lit = .34; trim = r < .4 ? [.3, .22, .11] : wall.map(c => c * 1.2); band = 2; break;
    case S.BRUTALIST: wall = pick(CONC); pat = 6; W = 3.5; ww = .72; wh = .42; sill = .3; rec = .9; para = 1.4; lit = .28; band = 3; trim = wall; break;
    case S.WAREHOUSE: wall = r < .45 ? pick(BRICK) : [[.3, .33, .34], [.36, .3, .22], [.2, .27, .3], [.36, .15, .1]][(v * 4) | 0]; pat = r < .45 ? 1 : 4; W = 7; ww = .55; wh = .3; sill = .5; rec = .1; mull = 5; lit = .15; para = .5; break;
    case S.RETAIL: wall = r < .5 ? pick(BRICK) : pick(STUCCO); pat = r < .5 ? 1 : 0; W = 3.5; ww = .5; wh = .46; shop = 1; lit = .4; mull = 2; para = 1.2; corn = r < .3 ? .3 : 0; break;
    case S.PARKING: wall = pick(CONC); pat = 7; W = 7; ww = .92; wh = .55; sill = .38; rec = 1; lit = .9; para = 1.1; break;
    case S.CIVIC: wall = pick(STONE); pat = 2; W = 3.5; ww = .42; wh = .7; sill = .16; rec = .6; mull = 3; corn = .9; lit = .3; trim = wall.map(c => Math.min(.72, c * 1.2)); acc = [.12, .3, .24]; break;
    case S.LM_CAPITOL: wall = [.62, .58, .5]; pat = 2; W = 3.5; ww = .4; wh = .7; sill = .16; rec = .6; mull = 3; corn = 1; trim = [.7, .66, .58]; acc = [.6, .56, .48]; lit = .4; break;
    case S.LM_SPIRE: glass = [.05, .11, .16]; wall = [.1, .15, .19]; pat = 3; W = 1.75; ww = .95; wh = .84; sill = .05; rec = .04; refl = .5; shop = 2; lit = .3; trim = [.5, .42, .28]; para = 2.5; break;
    case S.LM_STADIUM: wall = [.42, .42, .42]; pat = 6; W = 3.5; ww = .7; wh = .5; sill = .3; rec = .8; lit = .7; trim = [.6, .6, .6]; acc = [.05, .16, .4]; para = 1; break;
    case S.LM_STATION: wall = STONE[1]; pat = 2; W = 7; ww = .5; wh = .8; sill = .1; rec = .7; mull = 4; corn = 1; lit = .6; trim = STONE[2]; acc = [.12, .3, .26]; shop = 0; break;
  }
  const j = .86 + .28 * R(); wall = wall.map(c => Math.min(.47, c * j * .92)); trim = trim.map(c => Math.min(.52, c)); const hx = nx * CW / 2 - inset, hz = nz * CW / 2 - (st === S.HOUSE ? inset : st === S.ROWHOUSE ? .8 : 0);
  const T = [B.x[b], by, B.z[b], B.rot[b], hx, hz, ny * CH, canyon, wall[0], wall[1], wall[2], st + B.seed[b] / 65536 * .99, W, ww, wh, sill, glass[0], glass[1], glass[2], pat, trim[0], trim[1], trim[2], shop, rec, lit, mull, refl, acc[0], acc[1], acc[2], sh.taper || 0]; o.set(T, i);
  return { sx: hx * 2 / (nx * CW), sz: hz * 2 / (nz * CW), para, corn, band, pat, st, shop, r, v, pitch: st === S.HOUSE || (st === S.ROWHOUSE && R() < .55) || (st === S.WAREHOUSE && r >= .45) || (st === S.CIVIC && ny <= 4 && nx < 5), blank: st === S.ROWHOUSE || st === S.RETAIL || st === S.WAREHOUSE || (st === S.APARTMENT && nx > nz && r < .4) };
}
