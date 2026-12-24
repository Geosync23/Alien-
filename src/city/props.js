// Prop type enum + static info. Pure data: no THREE. Shared by the generator and the renderer.
export const PROP = {
  TREE_ROUND: 0, TREE_STREET: 1, TREE_PINE: 2, TREE_POPLAR: 3, TREE_PALM: 4, BUSH: 5,
  LAMP: 6, LAMP_BIG: 7 /* twin-arm avenue lamp */, TRAFFIC_LIGHT: 8, BENCH: 9, BUS_STOP: 10, BILLBOARD: 11, HYDRANT: 12, BIN: 13, KIOSK: 14, PARASOL: 15, FOUNTAIN: 16, STATUE: 17, BOLLARD: 18, SIGN: 19,
  CAR_SEDAN: 20, CAR_HATCH: 21, CAR_SUV: 22, CAR_VAN: 23, TRUCK: 24, BUS: 25,
  CONTAINER: 26, CRANE: 27 /* ship-to-shore gantry */, TANK: 28 /* fuel storage tank */, BOAT: 29, SAILBOAT: 30, SHIP: 31 /* container ship */, MAST: 32 /* radio mast */, LIGHTHOUSE: 33, KERB: 34 /* scale = length */, PIER: 35 /* marina jetty, scale = length */, ROCK: 36, FENCE: 37 /* scale = length */, OBELISK: 38, TOWER_CRANE: 39,
  POLE: 40 /* wooden utility pole */, WIRE: 41 /* sagging cable bundle, scale = length */, POOL: 42 /* garden pool */, HEDGE: 43 /* scale = length */, PLANTER: 44, NEWS: 45 /* news boxes + mailbox */, CONE: 46 /* roadworks cluster */, FLAG: 47, SLIDE: 48 /* playground */, BUOY: 49,
};
export const PROP_COUNT = 50;
// radius (m) used for destruction tests, toughness: strength (0..1) of blast needed to destroy
export const IS_TREE = t => t <= 5;
export const IS_CAR = t => t >= 20 && t <= 25;
// Ground look classes, city.look raster (same 1024 grid as the mask): how the non-road ground of a block is surfaced.
export const LOOK = { YARD: 0 /* mixed concrete + weeds */, PAVED: 1, GRASS: 2, PLAZA: 3, GARDEN: 4 /* suburban lawns + hedges */, INDUSTRIAL: 5, SAND: 6, WILD: 7, FIELD: 8 /* sports pitch */, PARKING: 9, BED: 10 /* under water */ };

// ground looks as a plain array: classic/metro store them raw, mega run-length encoded (city.lookRle)
export const lookOf = city => { if (city.look) return city.look; const { len, val } = city.lookRle; let n = 0; for (let i = 0; i < len.length; i++) n += len[i]; const o = new Uint8Array(n); for (let i = 0, p = 0; i < len.length; i++) { o.fill(val[i], p, p + len[i]); p += len[i]; } return o; };
