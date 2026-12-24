// Parcel kinds + shared constants. Pure.
export const RK = { NONE: 0, WHEAT: 1, CORN: 2, PLOUGH: 3, RAPE: 4, PASTURE: 5, VINE: 6, ORCHARD: 7, STUBBLE: 8, MEADOW: 9, GREEN: 10 /* young cereal, beet */, WOOD: 11, ALLOT: 12, SPORT: 13, GOLF: 14, SOLAR: 15, GLASS: 16 /* greenhouses */, YARD: 17, QUARRY: 18, SITE: 19 /* building site */, LAVENDER: 20, CAMP: 21, MARSH: 22, LOT: 23 /* retail / logistics asphalt */, GARDEN: 24 /* village gardens, green, churchyard */, LAKEBED: 25, PIVOT: 26 /* round irrigated field */, STRIPS: 27 /* contour strips */ };
export const LOOK_RURAL = 11;
export const RN_CELL = 8;           // parcel index raster cell
export const EDGE = { NONE: 0, HEDGE: 1, FENCE: 2, TREES: 3, WALL: 4, TRACK: 5 };
export const TT = { ROUND: 0, PINE: 1, POPLAR: 2, FRUIT: 3 }; // trees: Uint16 [x, z, type<<13 | wood<<12 | seed, scale*16384]
export const IT = { BALE: 0, COW: 1, SHEEP: 2, TRACTOR: 3, PANEL: 4, GREENHOUSE: 5, TENT: 6, SHED: 7, ROUGH: 8, DIGGER: 9, PILE: 10 };
export const PSTRIDE = 8; // parcel floats: kind, rowAngle, seed, tint, cx, cz, halfLen, group
