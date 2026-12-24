> **Historical document.** This was the working contract between the builders of releases 1 and 2, written in stages, with later sections overriding earlier ones. For the current state read `CLAUDE.md` and `docs/`.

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

# ROUND 2: METRO MAP, GROUND WAR, BATTLE TRACKING (binding; overrides anything above that conflicts)
User feedback on v1 (tested on a real phone: "phenomenal", runs very well, some stutter in heavy moments / imperfect frame pacing):
the city footprint is a hard square with streets poking out; the mothership nearly eclipses it. Wanted: ~5x larger sprawling city that tapers naturally into suburbs, then rural land; not a grid;
optimisation; ground troops must arrive believably (transports, paratroopers, bases, forward bases) and the player must be able to FIND and FOLLOW ground battles. The mothership stays exactly the size it is.

## Two maps, one codebase
`MAP`/`METRO` in const.js are fixed at startup. classic = v1 exactly as shipped (4096 m, same generator output: seed 7 must stay byte-identical); metro = 9216 m (5x area).
Use WORLD, HALF, TERRAIN_N, MASK_N (2304 in metro: NOT a power of two, so no &1023, >>10, *1024). Every hard-coded 512/513/1024/1023/2048/4096/1700/1650/2040 that means "map" must go. Everyone sweeps their own files FIRST and keeps classic working.
Test both: `--q "map=metro"`, `SKY_MAP=metro node ...`. index.html/main.js pick the map from the saved choice.
Metro memory/time budgets (med phone): sim worker <= 260 MB total, main thread typed arrays <= 160 MB, GPU <= 300 MB, generation <= 6 s on a laptop core (<= 12 s phone), draws <= 260, triangles <= 1.8M med / 3M high incl. shadows.
Prefer sparse/coarser rasters over full 4 m Float32 where possible. City arrays are cloned worker->main once.

## Metro city (A layout, I rural, B buildings, H landmarks/bases)
Radius profile from downtown (near 0,0; not a circle: lobes along highways, river and coast): dense core like classic to ~1.5 km, inner city to ~2.5 km, suburbs to ~3.7 km thinning and breaking into separate neighbourhoods and satellite towns, then farmland, forest, hills to the map edge and hazy beyond. A second and a third skyline cluster (e.g. a business district across the river, a harbour town), so there are several places worth attacking. 20-28k buildings.
- `city.bldFar`: none needed; `buildings` same SoA. New STYLE ids (B adds in const.js, additive): FARMHOUSE, BARN, SCHOOL, CHURCH, MALL, HOSPITAL, STRIPMALL, SILO... ; A and I place them.
- `src/city/rural/*` (I): pure `ruralPlan(city, rng)` called by A's metro generator after roads/terrain, before props, plus its renderer pieces called from CityRenderer; field parcels, crops, hedgerows, woods, farmsteads, country lanes, villages, quarry, wind farm, solar farm, vineyards, marsh, reservoir + dam, etc.
- `city.baseSites` [{x,z,yaw,w,d,kind:'army'|'airfield'}] (A): flat reserved sites at the urban fringe, connected by road, >= 1 army (~420x320 m) and 1 airfield (~900x260 m).
- `src/landmarks/bases.js` (H), pure: `militaryBases(city)` -> [{kind:'army'|'airfield', name,x,z,y,yaw,r, gate:{x,z}, pads:[{x,z,yaw}], muster:[{x,z}], runway:{x0,z0,x1,z1}|null}] for BOTH maps (classic: from its existing field base and airfield landmarks). Works in worker and main.

## Ground war (C)
New kinds H_TRANSPORT, H_CARGO, H_TRUCK, A_POD (appended to K), flags FL.PARA, FL.OPEN. Nothing pops into existence within view of the front except during setup.
Commands (all through sim.command): `troops|armor|aa|helis` accept optional x,z = where wanted (default: hottest battle, or the nearest threatened objective). Delivery is chosen by the sim, mixed for spectacle and speed: transport-helicopter air assaults (fast-rope/landing), paradrops (streams of canopies from low cargo aircraft), truck+APC convoys with armour by road from the nearest base/FOB, squads streaming out of an FOB. First boots on the ground at the destination <= ~20 s after the click, the bulk by ~40 s; conceits such as oversized loads are fine.
`{cmd:'fob',x,z}` turn the nearest suitable standing building (<= 60 m) into a forward operating base: reinforcement source, slow ammo/health aura, garrison firing from it, alien priority target, lost when the building falls. `{cmd:'pods',x?,z?}` alien drop pods: salvo of pods slamming into streets, petals open, troops pour out. alienGround: dropships + pods + walkers dropped.
`{cmd:'setup',on}` pre-invasion planning; `{cmd:'place',what:'infantry'|'armor'|'aa'|'mech'|'artillery',x,z,yaw?}` instantly places a formed-up battalion that digs in and holds that area (setup only; dug-in units defend, then join nearby fights); `{cmd:'clearPlace'}`.
`combat.ops()` -> plain object sent to the page 4x/s as `snap.ops` / `sim.ops`:
`{ setup:bool, battles:[{id,name,x,z,r,humans,aliens,heat(0..1),age,trend(-1 aliens winning..1)}] (stable ids, <=8, hottest first), deploys:[{id,team,what,method:'convoy'|'airlift'|'paradrop'|'pods'|'dropship'|'fob'|'placed',x,z (centre now),tx,tz (destination),n,state:'inbound'|'landing'|'moving'|'fighting'|'done',eta}] (<=24, newest first), bases:[{id,kind:'army'|'airfield'|'fob',name,x,z,r,b(-1 or building),hp(0..1)}] }`.
## Battle tracking (G)
Uses sim.ops: on-screen battle/deployment/FOB markers with edge arrows, tactical map (tap to jump), next/previous battle, "follow" for a battle or a deployment from its transport to its fight, automatic offer to follow after each ground command, setup-phase planning interface, map choice (Metro/Classic) on the opening screen and in settings.
## Owners this round
A city/* except rural; I city/rural/*; B structures/*; H landmarks/*; C sim/{combat,air,ground,civ,nav,units,heavies,...}.js; D units/*, fx/*; E render/*, core/engine.js, sim/host.js, heavy/* (perf + metro sweep only); G core/{camera,cinema,skyline}.js, ui.js, index.html, audio/*, new core/track.js; Lead shared/*, sim/{world,worker,ships,director}.js, main.js.
Machine: 4 shared cores, 8 agents. One browser at a time each, about a minute per command, small screenshots, unique file names. No git commits or git checkout/stash/reset. Kill only your own processes.
- Lead wiring available to G: handlers.map ('classic'|'metro'), handlers.setMap(name) (saves + reloads), handlers.send(cmdObject), handlers.beginSetup(), handlers.endSetup() (ends planning and starts the auto battle). C: expose `combat.setup` (bool); the director waits while it is true.

## MEGACITY (added after the user saw Metro: "I want this sprawl to really go... maybe even twice as much")
Three maps: classic 4096 m, metro 9216 m, **mega 13312 m** (10x classic area, 2x metro). `METRO` is now true for BOTH big maps, `MEGA` only for mega; TERRAIN_N 1665, MASK_N 3328. Test with `map=mega` / `SKY_MAP=mega`.
- Metro's layout is frozen soon as a pre-built file and stays selectable; mega becomes the default if phones cope.
- 38-45k buildings, so ids exceed Int16: anything holding a building id needs Uint16 or Int32 (B lifts the 32767 limit; hard limit 65535 with 65535 = none).
- Mega budgets on a med phone: the SAME draw calls, triangles, GPU memory and frame time as metro. Extra area must cost only sim data: city arrays <= 60 MB raw, worker <= 300 MB, main typed arrays <= 180 MB, download <= 15 MB. Any full-map raster at 4 m is 11M cells, so each one must be Uint8 or sparse or windowed.
- Fighting stays concentrated in named battles; do not spread units thinner.

## Frame scheduler (Worker E, src/core/pacing.js): rules for every renderer part
1. `ctx.slice` = ms a part may spend on deferrable work (rebuilds, uploads) in this frame's update(): .4 on busy frames, up to 3 on calm ones. Use it instead of a fixed budget.
2. Optional `prepare(snap, ms) -> done` is called between ticks with the NEXT snapshot.
3. onSnapshot of Unit/Ship/HeavyRenderer/FX and onEvents of FX/HeavyRenderer run in the tick frame. Every other part's onSnapshot/onEvents may run up to 2 frames later, one part at a time, always before the next tick; order between parts is not guaranteed. Set `this.immediate = true` to opt into the tick frame.
4. Snapshot buffers (u, ev, ships, heavy) are pooled: valid while curr and then while prev, overwritten afterwards. Loop to `n`, never to ev.length.
5. Big maps: uFieldTex and uScorch are sampler2DArray (window + whole map). Never sample them directly; use scorchAt(xz) and e_field(xz).

## LAYOUT CORRECTION (user, after seeing mega): one contiguous sprawl
Both big maps: a single uninterrupted urban body whose density falls steadily with distance from downtown, then a long gradual taper into countryside. No separate towns joined by thin development. Former satellite centres are districts/skyline peaks inside the fabric. The frozen metro file will be replaced.
