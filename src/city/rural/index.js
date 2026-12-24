/* ===== RURAL (Worker I): farmland, woods, farms, villages, country infrastructure of the METRO map. =====
   PLAN (pure, worker; plan.js):   import { ruralPlan } from './rural/plan.js'
     const r = ruralPlan(city, R, { free, urban, wd })      R = mulberry-style ()=>0..1
   Call it once in generateMetro, AFTER terrain, roads (city.roads incl. every country lane) and the 4 m rasters of roads/sidewalks/water/decks/city blocks,
   but BEFORE the building SoA is frozen / rasterised into the mask and before placeProps.
     needs on city : seed, terrain, mask.kind (ROAD, SIDEWALK, DECK, WATER final), look, roads, baseSites, waterLevel
     free  (x,z)=>bool    land the city does not use: I may put fields, woods, farms there. Roads are kept clear by reading the mask, so do not bother excluding them
     urban (x,z)=>0..1    urbanity, 1 = dense, ~.35 suburb, ~.1 fringe, 0 = deep country. Decides field size, allotments/golf/sports/retail at the fringe, etc.
     wd    (x,z)=>metres  distance to water (>0 on land)
     Called ~once per 8 m cell (free) and ~once per 32 m (urban).
   It WRITES: terrain.h on free land only (quarry, reservoir, building pads; never under roads), mask.kind on the free cells it uses (M.PARK open fields: drivable/walkable, M.HILL woods and steep,
     M.WATER reservoir), look = LOOK_RURAL (11) on those cells, city.rural = { ...typed arrays, structured-cloneable, ~8 MB metro, ~12 MB mega; idx is packed, read it through unpackRural() in kinds.js }.
   It RETURNS: { buildings:[{x,z,y,rot,nx,ny,nz,style,seed}] (<= 1500 metro, <= 2200 mega: push them into your list, then rasterise them as usual; y = lowest ground),
                 paths:[x0,z0,x1,z1,halfWidth,kind,...] stride 6 like city.paths (2 asphalt drive, 0 gravel/dirt farm track),
                 props:[{type,x,z,rot,scale,seed}] ordinary PROP types (parked cars, benches...; <= 4000; you set y with surfaceHeight),
                 objectives:[{x,z,name,w}] }
   Woods, hedges, orchard trees, crops, pylons, turbines, panels, greenhouses, bales, cattle are NOT props: my renderer draws them from city.rural.

   GROUND SHADER (look.js):  import { RURAL_GLSL, ruralUniforms } from './rural/look.js'
     Object.assign(ground.u, ruralUniforms(city))  before the bake; needs NOISE_GLSL and lookCol/ln/edge/gCls from STREET_GLSL in scope: put ${RURAL_GLSL} right after lookCol in glsl.js.
     vec4 ruralLook(vec2 p, float fw)   -> rgb albedo, a roughness; sets gCls. In surfaceLook(): where the look id is 11, use ruralLook(p,fw) instead of lookCol(). The far bake picks it up automatically.
     vec3 ruralFar(vec2 p, float fw)    -> same palette without any raster: use it for the backdrop beyond the map edge so the country runs on to the horizon.

   RENDERER (this file):  new RuralRenderer(ctx, city, ground, props)   .onEvents(ev,n)  .update(dt,cam)     (construct after Ground; no-op when city.rural is missing, i.e. on the classic map)
*/
export { RuralRenderer } from './render.js';
