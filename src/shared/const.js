// ===== SHARED CONTRACT. Pure data, no THREE, no DOM. Used by the sim worker and the renderer. =====
// Units are metres / seconds. Y up. yaw: forward = (sin(yaw), 0, cos(yaw)); models face +Z; same as THREE rotation.y = yaw.
// MAP is fixed for the life of the page/worker/process, so everything below stays a plain constant (safe to bake into GLSL and typed-array sizes).
// Page: ?map=metro or globalThis.__skyMap (set by index.html). Worker: host.js prefixes the script. Node: SKY_MAP=metro node test/x.mjs
const DEFAULT_MAP = 'mega'; // first visit; the opening screen offers the others, main.js guard() steps down if a phone cannot load it
export const MAP = (() => { const g = globalThis; let m = g.__skyMap; if (!m && g.location?.search) m = new URLSearchParams(g.location.search).get('map'); if (!m && g.document) for (const f of [() => g.name, () => g.localStorage.skyfall]) try { m ||= JSON.parse(f() || '{}').map; } catch { } if (!m && typeof process !== 'undefined') m = process.env?.SKY_MAP; return m === 'metro' || m === 'classic' || m === 'capital' || m === 'mega' ? m : DEFAULT_MAP; })();
export const METRO = MAP !== 'classic';  // either big map (streaming, sparse data, rural edges...)
export const CAPITAL = MAP === 'capital'; // mega's city at a smaller size, between metro and mega
export const MEGA = MAP === 'mega' || CAPITAL;     // the 10x map; use only where it must differ from metro
export const WORLD = CAPITAL ? 11264 : MEGA ? 13312 : METRO ? 9216 : 4096, HALF = WORLD / 2;
export const TERRAIN_CELL = 8, TERRAIN_N = WORLD / TERRAIN_CELL + 1;   // 513 | 1153 | 1409 | 1665
export const MASK_CELL = 4, MASK_N = WORLD / MASK_CELL;               // 1024 | 2304 | 2816 | 3328 (NOT a power of two: never use &1023 or >>10, use % and /)
export const TICK_HZ = 20, TICK = 1 / TICK_HZ;       // fixed sim tick; renderer interpolates between the last two snapshots
export const CW = 7, CH = 7;                          // building cell: 7m x 7m footprint, 7m tall (two 3.5m floors)

// ---------- unit kinds; each kind owns a contiguous, stable slot range in the snapshot ----------
export const K = { A_FIGHTER:0, A_GUNSHIP:1, A_DROPSHIP:2, H_JET:3, H_HELI:4, MISSILE:5, A_TROOP:6, A_WALKER:7, A_HOVER:8,
  H_TROOP:9, H_TANK:10, H_APC:11, H_AA:12, CIV_PED:13, CIV_CAR:14,
  H_TRANSPORT:15 /* big troop helicopter, heli layout */, H_CARGO:16 /* paradrop aircraft, air layout */, H_TRUCK:17 /* troop truck, ground layout */, A_POD:18 /* alien drop pod: ground layout, y falls from the sky, FL.OPEN once open */ };
export const KIND_COUNT = 19;
export const KIND_NAME = ['A_FIGHTER','A_GUNSHIP','A_DROPSHIP','H_JET','H_HELI','MISSILE','A_TROOP','A_WALKER','A_HOVER','H_TROOP','H_TANK','H_APC','H_AA','CIV_PED','CIV_CAR','H_TRANSPORT','H_CARGO','H_TRUCK','A_POD'];
export const CAP =       [4000, 160, 60, 3200, 240, 1600, 6000, 160, 360, 8000, 560, 320, 160, 5000, 1900, 90, 30, 200, 400]; // full-quality capacities
export const TEAM =      [1,1,1, 0,0,-1, 1,1,1, 0,0,0,0, 2,2, 0,0,0,1]; // 0 human military, 1 alien, 2 civilian, -1 per-unit
export const IS_AIR =    [1,1,1,1,1,1,0,0,0,0,0,0,0,0,0, 1,1,0,0];
// capacities scale with quality: caps = scaledCaps(q). Slot ranges come from slotRanges(caps).
export function scaledCaps(q) { return CAP.map(c => Math.max(8, Math.round(c * q))); }
export function slotRanges(caps) { const off = new Int32Array(KIND_COUNT + 1); for (let i = 0; i < KIND_COUNT; i++) off[i + 1] = off[i] + caps[i]; return off; }

// ---------- snapshot, Float32, STRIDE per slot ----------
export const STRIDE = 8;
// air  : [x,y,z, roll,      vx,vy,vz,          flags]   (forward = normalized velocity; helis: see S_YAW note below)
// helis: [x,y,z, yaw,       vx,vy,vz,          flags]   (pitch/roll are derived in the shader from velocity in the yaw frame)
// ground:[x,y,z, aimYaw,    yaw, speed, aimPitch, flags] (aimYaw is world-space turret/gun yaw)
// missile: air layout; FL.TEAM_ALIEN says whose it is
export const FL = { ALIVE:1, NEW:2 /* just spawned/teleported: do not interpolate from previous */, FIRING:4, BURNING:8 /* damaged, trails smoke */,
  DYING:16 /* air: tumbling to a crash; ground: fallen corpse / wreck */, TEAM_ALIEN:32, AFTERBURN:64, PANIC:128, HERO:256,
  PARA:512 /* H_TROOP under a parachute canopy: y is above ground, drifting down */, OPEN:1024 /* ramp/doors/pod petals open, unloading */,
  FLUNG:2048 /* with DYING on soldiers: thrown through the air by a blast; aimPitch = tumble angle */ };

// ---------- motherships, Float32, SHIP_STRIDE each, MAX_SHIPS ----------
export const MAX_SHIPS = 3, SHIP_STRIDE = 16, SHIP_R = 520; // hull radius
export const SH = { STATE:0, X:1, Y:2 /* underside centre altitude */, Z:3, YAW:4, HP:5 /*0..1*/, SHIELD:6 /*0..1*/, CHARGE:7 /*0..1 weapon opening/charging*/,
  BEAM:8 /*0..1 main beam intensity*/, TX:9, TY:10, TZ:11 /* beam ground target */, BAY:12 /*0..1 fighter bays open*/, R:13, AGE:14, TILT:15 /* crash tilt, radians */ };
export const SHIP_STATE = { NONE:0, ARRIVING:1, HOVER:2, CHARGING:3, FIRING:4, CRASHING:5, WRECK:6 };

// ---------- events, Float32, EV_STRIDE each. [type, x,y,z, a,b,c, d,e,f, g, delay]  delay = seconds after the tick start (0..TICK) ----------
export const EV_STRIDE = 12, EV_MAX = 24000;
export const EV = {
  SHOT:1,        // a,b,c = END point; d = SHOT kind; e = speed m/s (visual flight; damage already scheduled by sim); f = 1 if it hits something at the end
  EXPLOSION:2,   // a = visual radius m (2 grenade .. 12 jet crash .. 40 huge); b = EXPL kind; c = 1 if on/near ground (scorch + dirt)
  CELL:3,        // x = building index, y = cell index, z = cause (CAUSE); a,b,c = impulse direction (m/s) for debris. Cell is destroyed.
  COLLAPSE:4,    // x = building index, y = first cell LAYER (iy) that comes down (everything still standing at/above it falls); z = 0 pancake / 1 topple; a,b = topple dir xz; c = duration s; d = failing layer (storey of the cut, visual only)
  BUILDING_GONE:5, // x = building index. Vaporised outright (blast wave core): straight to rubble. a,b,c = impulse dir
  SEG_BREAK:6,   // x = segment index (bridge/viaduct/highway)
  CRATER:7,      // x,y,z centre, a = radius, b = depth. Both sides call applyCrater()
  BLASTWAVE:8,   // the city-killer. x,y,z impact, a = max radius, b = duration s for the front to reach a, c = strength 0..1; d = 1 for a physical front (disaster mode, no wall of fire). front radius(t) = blastRadius(t,a,b)
  ORBITAL:9,     // human orbital laser strike: x,y,z target, a = beam radius, b = duration s, c = telegraph seconds before it fires
  SHIELD_HIT:10, // x,y,z on hull/shield; a = ship index; b = size
  MUZZLE:11,     // x,y,z, a,b,c dir, d = SHOT kind
  UNIT_DEATH:12, // x,y,z; a = kind; b = slot; c,d,e velocity
  SPARK:13,      // small impact: a = size, b = 0 dirt 1 metal 2 flesh/alien
  FIRE:14,       // start a lasting fire: a = size m, b = duration s
  SHIP_STATE:15, // x = ship index, y = new state, z = old state
  CALLOUT:16,    // UI message; x = message id (see MSG), y,z = params
  SPLASH:17,     // water impact: a = size
  NUKE:19,       // x,y,z ground zero, a = blast radius, b = wave duration s, c = seconds of warning before it detonates; d = 1 + ship it strikes (x,y,z on its hull, it moves along), 0 = the ground
  DET:41,        // disaster mode, nuclear burst: x,y,z = point of burst (y absolute), a = energy kt, b = height of burst above ground m, c = burst number, d = ground height, e = duration key of its BLASTWAVE. Goes out before its BLASTWAVE
  DUST:18,       // dust burst / rolling dust: a = radius, b = strength
  HEAVY:40,      // heavy ordnance in flight (drawn by HeavyRenderer): x,y,z start; a,b,c end; d = HSHOT kind (heavy/layout.js); e = flight time s; f = apex/loft height m; g = launcher heavy slot
};
export const SHOT = { MG:0, CANNON_JET:1, TANK_SHELL:2, AA:3, RIFLE:4, A_BOLT:5 /*alien fighter green bolt*/, A_RIFLE:6, A_HEAVY:7 /*walker/hover plasma*/, A_RAY:8 /*instant sustained-looking ray (walker/gunship)*/, SHIP_TURRET:9 };
export const EXPL = { GENERIC:0, FUEL:1 /*fireball + black smoke: jets, cars*/, ALIEN:2 /*green/cyan plasma*/, SHELL:3 /*dirt + flash*/, AIRBURST:4 /*flak*/, COLLAPSE:5 /*mostly dust*/, HUGE:6 };
export const CAUSE = { BLAST:0, IMPACT:1, UNSUPPORTED:2, BEAM:3, WAVE:4 };
export const MSG = { SHIP_ARRIVE:0, BEAM_CHARGE:1, BEAM_FIRE:2, FIGHTERS:3, JETS:4, ARMOR:5, TROOPS:6, ORBITAL:7, ALIEN_GROUND:8, SHIP_DOWN:9, HELIS:10, SHIP_SHIELD_DOWN:11, HUMANS_WIN:12, ALIENS_WIN:13,
  COLOSSUS:20, COLOSSUS_DOWN:21, BOMBERS:22, FLEET:23, ARTILLERY:24, WARSHIP_SUNK:25, BOMBER_DOWN:26, NUKE:30, DEF_FIRST_SHIP:31, ORBITAL_ONLINE:32, NUKE_ONLINE:33, SITE_LOST:34, CITY_COLLAPSE:35, GUNSHIPS:36, PODS:37, SHIP_MOVES:38 };
export const FRONTS = new Map(); /* Math.fround(duration) -> f(t): fronts that follow physics (disaster mode) instead of the curve below. Every reaction to a blast wave asks blastRadius, so all of them follow */
export function blastRadius(t, maxR, dur) { if (FRONTS.size) { const f = FRONTS.get(Math.fround(dur)); if (f) return Math.min(maxR, f(t)); } const u = Math.min(1, Math.max(0, t / dur)); return maxR * (1 - Math.pow(1 - u, 1.7)); }

// ---------- city enums ----------
export const M = { LOT:0, ROAD:1, SIDEWALK:2, PARK:3, WATER:4, BUILDING:5, PLAZA:6, HILL:7 /* wild/steep, walkable not drivable */, BEACH:8, DECK:9 /* road bridge over water, use deckY */, OUT:10 };
export const STYLE = { HOUSE:0, ROWHOUSE:1, APARTMENT:2, OFFICE_GLASS:3, OFFICE_STONE:4, TOWER_GLASS:5, TOWER_DECO:6, BRUTALIST:7, WAREHOUSE:8, RETAIL:9, PARKING:10, CIVIC:11,
  LM_CAPITOL:12 /*domed*/, LM_SPIRE:13 /*signature tallest tower*/, LM_STADIUM:14, LM_STATION:15 /*grand rail terminal*/,
  // round 2 (B). Typical size in cells nx*nz*ny; front (door, forecourt side) is local +z as always. Any size works, these look best:
  FARMHOUSE:16 /*2x2..3x2 x1 (one cell = two floors), porch*/, BARN:17 /*3x5..4x7 x2, gambrel*/, SILO:18 /*2x2 x3-5, grain silo; put 1-3 beside a barn*/, SCHOOL:19 /*8x5..12x7 x2-3, wings + clock gable*/, CHURCH:20 /*3x6..4x8 x2-3 nave + steeple at the front*/,
  MALL:21 /*14x9..24x14 x2-3, big box, atrium*/, STRIPMALL:22 /*8x2..16x3 x1, shop row with arcade*/, HOSPITAL:23 /*8x6..12x9 x6-12, podium + ward slabs + helipad*/, SLAB:24 /*9x2..14x2 x6-12, panel housing slab with balconies*/,
  SUBURB:25 /*2x2..3x2 x1, detached house: garage, porch, gable/hip variants*/, GAS:26 /*3x3..4x3 x1, canopy at the front, kiosk at the back*/,
  TOWER_MODERN:27 /*4x4..7x7 x18-45: diagrid, twisted, notched-corner, slot-cut glass towers*/, TOWER_TWINSLAB:28 /*5x4..8x5 x15-35: two offset slabs, masonry fins*/ };
export const SEG = { BRIDGE:0, RAIL:1, HIGHWAY:2, STATION:3 };

// ---------- heavy set-piece units (few, huge, individually simulated): own array next to `ships`. Owned by src/heavy/*. Field layout: HV in src/heavy/layout.js ----------
export const MAX_HEAVY = 48, HEAVY_STRIDE = 16;
