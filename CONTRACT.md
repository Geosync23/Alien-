# SKYFALL: alien invasion battle simulation (Three.js r188, WebGL2, no engine)

A spectator battle sim that will later become a game. A huge, dense, non-grid coastal city; Independence-Day-size motherships arrive and fire a city-killing beam;
thousands of alien fighters and human jets dogfight; battalions clash in the streets; the whole city is destructible in modular chunks (Battlefield: Bad Company style).
Priorities, in order: (1) SCALE, i.e. number of units and size/detail of the city, (2) destruction and effects that look great, (3) fluid flocking motion, (4) street-level detail good enough
for a future on-foot camera. Default view is isometric-like, but the camera is fully free, from 4 km out down to standing on the pavement.
Targets: strong laptops and high-end phones at 60 fps. Look: late golden hour, warm low sun, cool blue shadow, emissive windows, HDR + bloom. Rich and cinematic, not flat or toy-like.

## Architecture
- **Sim** (`src/sim`, `src/structures/destruct.js`, `src/city/gen.js`) = pure JS + typed arrays, no THREE/DOM. Runs in a Web Worker at 20 Hz. No per-tick allocation in hot loops. Budget at full quality: ~25 ms/tick on a laptop core for EVERYTHING (combat ≤16, destruct ≤5 typical).
- **Renderer** (main thread) gets, per tick, a snapshot (`Float32Array`, STRIDE per slot, stable slots) and an event stream, and interpolates on the GPU between `prev` and `curr` using `uAlpha` (0..1). Budget: ≤5 ms CPU per frame, ideally ≤250 draw calls, ≤2.5M triangles in view at high.
- `src/shared/const.js` is the binding contract: units, slots, flags, events, enums. READ IT FIRST. Also `cityutil.js`, `render/env.js`, `render/material.js`, `sim/world.js`, `sim/host.js`, `core/engine.js`.
- Do not edit files you do not own. If you need a contract change, prefer a workaround on your side; if truly necessary, make the smallest *additive* change to shared files and list it in your report.

## Conventions
Metres, Y up, world spans ±2048 in x,z. yaw: forward=(sin,0,cos); identical to THREE rotation.y; models face +Z. Building local->world: see toWorld(). Colours linear; lighting is HDR linear (sun ≈2.7; emissive >1.5 blooms; 4-10 = hot). Albedo realistic .04-.6.
All opaque world geometry uses `makeWorldMaterial` (lighting, fog, shadows, mothership shadow, dynamic lights, scorch, blast-wave glow come free). `castShadow(mesh)` to cast. Transparent FX use raw ShaderMaterial (glslVersion GLSL3, `layout(location=0) out vec4`) + FOG_GLSL + premultiplied/additive blending, output linear HDR.
The depth buffer cannot be sampled in high quality (MSAA target), so no depth-based soft particles: fade by height above ground/other tricks.
Mobile: highp, no float-linear textures (use texelFetch or half float), avoid >16 vertex attributes, avoid huge overdraw.

## City object (output of generateCity(seed); structured-cloneable; the placeholder gen.js shows the exact shape)
- `terrain {n:513, cell:8, h}`: groundHeight(). The ground IS NOT FLAT. Water surface at `waterLevel` = 0; bed below 0.
- `mask {n:1024, cell:4, kind}`: M enum raster (world->index via (x+2048)/4). `deckY` same raster, bridge deck height where kind==M.DECK. surfaceHeight() = where feet/wheels go.
- `buildings` SoA: count, x,y,z (footprint centre; y = lowest ground, so foundations fill the slope), rot, nx,ny,nz (cells of 7 m; ny = 2-storey layers), style (STYLE), seed, district. Which cells are actually occupied = `buildMassing(B,b)` in structures/massing.js (Uint8Array nx*ny*nz, index ix+nx*(iz+nz*iy), 0 empty).
- `segs` SoA: viaduct/bridge/highway spans: x,y,z = centre at DECK TOP, rot (length axis = local z), pitch, len, width, kind(SEG). Destructible one by one (EV.SEG_BREAK).
- `props` SoA: type (enum exported from city/props.js), x,y,z,rot,scale,seed: trees, lamps, parked cars, signs... Purely visual; the renderer kills props itself on EXPLOSION/BLASTWAVE/COLLAPSE events.
- `roads` nodes {x,z}, edges {a,b,width,lanes per direction,kind 0 street 1 avenue 2 highway 3 bridge}; straight edges, dense nodes on curves, connected graph; for traffic + vehicle movement.
- `rail`: [{pts:Float32Array xyz.., closed, stations:[distance along,...]}] elevated metro.
- `objectives` [{x,z,name,w}] ≥10 interesting places to fight over (plazas, parks, bridges), `entries` [{x,z,yaw}] where army columns enter the map by road, `districts` names.

## Module ownership
| who | files | 
|---|---|
| Lead | shared/*, render/*, core/*, sim/{world,worker,host,ships,director}.js, main.js, UI, audio, tools |
| A City | city/gen.js (+ any city/*.js), city/render.js `CityRenderer` |
| B Structures | structures/massing.js, structures/destruct.js `Destruct`, structures/render.js `StructureRenderer` (+ any structures/*.js) |
| C Combat | sim/combat.js `Combat` (+ sim/air.js, ground.js, civ.js, nav.js, ...) |
| D FX/Units | fx/*.js `FX`, units/render.js `UnitRenderer`, units/ships.js `ShipRenderer` |

Renderer-side classes: `new X(ctx, city, caps)`; ctx = {THREE,scene,renderer,camera,env,quality,makeWorldMaterial,castShadow,rig}. Methods (all optional to act on):
`onSnapshot(prev,curr)` each tick when curr becomes current (curr = {u,ev,n,ships,stats,time}); `onEvents(ev,n)` called right after, same tick; `update(dt,alpha)` every frame (dt is already scaled sim time; can be 0 when paused). FX constructor may be used by others through `ctx.fx`: `fx.dust(x,y,z,radius,strength)`, `fx.debris(x,y,z, vx,vy,vz, size, r,g,b)` (GPU-animated tumbling chunk, bounces/settles at ground), `fx.fire(x,y,z,size,duration)`, `fx.smoke(...)`. Guard with `ctx.fx?.`.

## Destruct (sim-side authority), API used by Combat and Ships
constructor(world{city,emit,rng,...}); `tick(dt)`; `explode(x,y,z,r,dmg,dx,dy,dz,cause)` damages cells/segs in radius (a cell has ~100 hp; tank shell r=5 dmg=130; jet crash r=11 dmg=320 removes a corner; missile r=6 dmg=150);
`raycast(x0,y0,z0,x1,y1,z1)`→bool, fills `this.hit{b,cell,seg,x,y,z,t}`; also tests terrain; fast (hundreds-thousands per tick); `topAt(x,z)` height of highest standing thing (4 m raster `hm.top`, kept current as cells die); `blocked(x,z)` ground-floor obstruction for walkers (dynamic);
`walkHeight(x,z)` = surface + rubble mound height; `beam(x,z,r,dt)` continuous mothership/orbital beam on a column; `startWave(x,y,z,maxR,dur,strength)` progresses internally in tick() using blastRadius(); `navDirty` array of [x0,z0,x1,z1] world rects changed since the consumer (Combat) last emptied it; `stats{cells,cellsDead,razed}`.
Emits EV.CELL / COLLAPSE / BUILDING_GONE / SEG_BREAK (+ DUST/FIRE where apt). Never emits EV.EXPLOSION; the caller does that.

## Combat ↔ Ships
`world.ships` (Float32Array, SHIP_STRIDE, SH indexes). Combat reads it for avoidance, spawning fighters out of bays (pour out of the hull rim/underside in streams), and jets attacking it. Hits on the hull call `world.damageShip(i,dmg,x,y,z)`. Hull ≈ flat disc: radius R, underside at Y, ~R*0.22 thick, dome on top.
Commands arriving at Combat.command(c): {cmd:'fighters',n?}, {cmd:'gunships'}, {cmd:'alienGround'} (dropships deliver troops/walkers/hovers), {cmd:'jets',n?}, {cmd:'helis'}, {cmd:'armor'}, {cmd:'troops'}, {cmd:'aa'}, {cmd:'missiles',x,z} (human cruise-missile salvo). Without n: a sensible big wave.
`world.stats` fields to maintain: humans, aliens, air, ground, humanLost, alienLost, civ (alive civilians). razed/cellsDead come from destruct.

## Testing
`node tools/shot.mjs test/yourpage.js shots/name --at 1,5 --q "d=300"` bundles and screenshots your page in headless Chromium (software GL; 4 CPU cores are shared by 5 agents: use small sizes such as 960x540, one browser at a time, no long loops). See test/boxes.js for the pattern. LOOK at your screenshots (Read the PNG) critically at iso distance (d≈1500), mid (d≈250) and street level (d≈25), and iterate until it looks really good.
Pure sim code: test with plain node scripts and measure ms. Prefix your test pages/shots with your letter. No git commits (the lead commits). Kill only processes you started.

## Expansion (raised bar: "hard to believe it's running on a phone")
| who | files |
|---|---|
| E Look | render/* (env, material, pipeline, sky, textures.js `TextureLibrary`), core/engine.js frame order |
| F Heavy | heavy/* : `Heavy` (sim side), `HeavyRenderer` |
- `ctx.tex` (TextureLibrary, may be undefined in test pages, so guard) exposes tiling PBR-ish detail textures as sampler2DArray; makeWorldMaterial materials get GLSL helpers from it. API is documented at the top of render/textures.js.
- `world.heavy` / `snap.heavy`: Float32Array MAX_HEAVY*HEAVY_STRIDE. Commands: colossus, bombers, fleet, artillery.
| who | files |
|---|---|
| G Presentation | audio/*, core/cinema.js, core/camera.js, ui.js, index.html |
| H Landmarks | landmarks/* (`LandmarkRenderer`, optional pure `landmarks/place.js`) |
| R Reviewer | reads everything, edits nothing in src |

## City extras (worker A, additive)
- `segs.pitch` > 0 = deck rises toward local +z (THREE rotation.x = -pitch, order YXZ). `segs.y` = deck top at the span centre.
- Hard shores: the band between quay wall and embankment road is `M.DECK` with `deckY` (real terrain drops to the bed there). ALWAYS use surfaceHeight(), not groundHeight(), for feet/wheels/props.
- `city.spots` [{kind:'plaza'|'park'|'dock'|'pier'|'waterfront', x,z,y, r = clear radius, rot?, reserved}]: open sites for landmarks. `reserved:true` ones (1 pier, 3 docks r 50-80, ~5 plazas) are kept free of props and buildings. `city.fleetZone {x,z,w,h}` open water in the bay (480x560, bed down to -26), kept clear of boats.
- `city.bridges` [{type 0 stone/1 arch/2 suspension, hw, len, pts:[x,y,z...] deck centreline, segs:[ids], name}]; `city.transit` {rail:[{segs,names,at}], highway:{pts,segs}}; `city.quays` [Float32Array x,z, inland normal nx,nz, top y ...]; `city.paths` stride 6 [x0,z0,x1,z1,half width,kind: 0 park path, 1 concrete walk/drive, 2 asphalt drive]; `city.look` ground look raster (LOOK in city/props.js).
- `CityRenderer.props`: `explode(x,y,z,r)`, `crush(x,z,r)`; `CityRenderer.ground.u.uH` = live terrain height texture (RG32F 513²: height, crater delta) with HEIGHT_GLSL (`groundH(xz)`) in city/glsl.js.
