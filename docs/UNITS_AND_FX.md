# Units, motherships and effects

This subsystem draws everything that moves or burns: about 31,000 unit slots at full quality (fighters, soldiers, tanks, civilians, cars, transports, drop pods), up to three motherships, and all effects (tracers, explosions, smoke, fires, beams, the blast wave). The simulation runs elsewhere and only hands over snapshots and events; nothing here changes the outcome of a battle. The guiding idea is that the CPU writes as little as possible. Units are interpolated, posed and animated in the vertex shader from two snapshot textures, and every particle is a pure function of "now minus birth time".

The shared data contract is `src/shared/const.js` (snapshot layout, flags, events). Read it next to this file. Large shaders are written as long single lines, so search by function or constant name.

## 1. Files

| File | Responsibility | Main exports |
|---|---|---|
| `src/units/geo.js` | Small modelling kit that builds low-poly meshes in code | `Geo`, `MAT` |
| `src/units/models.js` | Every unit model, the parachute, the far shapes, and the table that connects them to unit kinds | `SPEC`, `CLS`, `canopyGeo`, `farGeo`, `WALKER_J`, `CAR_LEN` |
| `src/units/render.js` | Snapshot packing, culling, level of detail (LOD), unit shaders, parachutes | `UnitRenderer`, `UNIT_BUDGET` |
| `src/units/ships.js` | Motherships: hull geometry and shader, shield and entry-fire shell, their particles and beams | `ShipRenderer` |
| `src/fx/fx.js` | Turns events and unit states into effects; public helpers for other systems | `FX` |
| `src/fx/particles.js` | The GPU pools and their shaders | `Ring`, `Particles`, `Fires`, `Streaks`, `Trails`, `Debris`, `PT`, `premul`, `FIRE_GLSL`, `quadGeo`, `PFRAG` |
| `src/fx/beam.js` | Energy columns: mothership beam and orbital laser | `getBeams` |
| `src/fx/wave.js` | The wall of fire of the city-killing blast, and the pale dust wall of the nuke | `WaveMesh` |
| `src/fx/nuke.js` | The human nuke: warhead, flash, ray-marched mushroom cloud, fallout; thin pressure domes for all big explosions | `NukeFX`, `Shells`, `cloudShape`, `NUKE_LIFE` |
| `src/fx/tex.js` | Procedural noise texture and smoke puff atlas, built at start-up | `noiseTex`, `puffAtlas` |
| `src/fx/terrainTex.js` | Terrain heights as a texture that vertex shaders can read | `terrainTex`, `terrGLSL` |
| `test/D_units.js`, `test/D_fx.js`, `test/D_live.js` | Test pages, see section 8 | |


**Fill-rate rules of the particle shaders (release 4).** Read before editing `PFRAG` or adding an effect:
- A puff quad is trimmed to the box that can still be opaque at its age (`uBox`, measured from the puff atlas at load in `tex.js`). The box follows the erosion formula in `PFRAG`: `dn * (.62 + .72 * noise) > .62 * age`. If you change those numbers, change `.4627` in `boxes()` and `.746` in `PFRAG`.
- Fog is computed per vertex (`vF`: colour and amount). Do not call `fogAt` in the fragment shader of small particles.
- In heavy moments smoke is drawn at reduced size, see `docs/RENDERING.md`, `softfx.js`. `uPart` in `fx-puffs` selects smoke or sparks, `uBias` keeps the billows crisp.
- `FX._fill` estimates the smoke layers in view (`env.fill`) from every fifth particle.

## 2. How it works

### 2.1 Conventions
Units are metres and seconds, Y is up. Models face +Z. Forward for a yaw angle is `(sin yaw, 0, cos yaw)`. In model space **+X is the unit's left side**. Ground units have their origin at the ground; aircraft have it near the centre of the body. The simulation ticks 20 times a second (`TICK` = 0.05 s), and rendering interpolates between the last two snapshots with `env.u.uAlpha`.

### 2.2 The geometry kit (`Geo`)
A model is a function `f(lo)` that returns `new Geo()....build(ao)`. `lo = true` asks for the crude version. The kit has state setters and shape calls, all chainable.

State:
- `mat(MAT.X, r, g, b)`: material code and linear colour for the following faces.
- `part(id, x, y, z)`: part id and pivot point for the following faces. The shader animates by part id and rotates about the pivot.
- `smooth()` / `smooth(false)`: starts or ends a smoothing group. Normals are averaged within one group when they differ by less than about 70 degrees.
- `push(x, y, z, rx, ry, rz, s)` / `pop()`: local transform stack.
- `both(f)`: runs `f(1)`, then `f(-1)` mirrored in x.

Shapes: `box`, `loft` (rings with equal point counts), `cyl`, `body` (cross-sections along z: `[z, halfWidth, yTop, yBottom, heightOfWidest, topFraction, bottomFraction]`), `limb`, `tube`, `plate` (bevelled polygon), `blade` (diamond section), and `face` for single polygons. Faces are oriented automatically away from the shape's centre.

`build(ao)` merges equal vertices and returns an `InstancedBufferGeometry` with these attributes:

| Attribute | Type | Content |
|---|---|---|
| `position` | Float32 x3 | metres |
| `normal` | Int8 x3 normalised | |
| `aCol` | Uint8 x4 normalised | rgb stored as a square root (the shader squares it); alpha x 255 = `MAT` code |
| `aPiv` | Float32 x4 | pivot xyz, part id |

`ao` is an optional function that darkens vertices; `models.js` has a helper `ao(y0, y1, k)` that darkens downward-facing and low surfaces. For `GLOW` and `ENGINE` the colour is stored divided by 4 and multiplied back in the shader, so values from 0 to 4 are allowed; brighter ones are clipped.

Material codes are looked up in the `SURF` shader chunk: painted armour (`PAINT`), camouflage (`CAMO`), `METAL`, `GLASS`, `GLOW`, iridescent `ALIEN` hull, `ENGINE`, `RUBBER`, random clothes (`SHIRT`, `PANTS`), random car paint (`CARPAINT`), `SKIN`, `HAIR`, lights (`HEADLIGHT`, `TAILLIGHT`), `ROTOR` and jet `FLAME`.

`Geo.mid` is a static flag. While it is true, the same model function produces a mid-detail version: `limb` and `tube` use fewer sides, tiny `box` shapes are dropped, and `atroop` also checks the flag itself. `UnitRenderer` sets it only while building the mid models of infantry. **Always reset it to false.**

### 2.3 Unit table (`SPEC`) and shader classes
`SPEC[kind] = { f, size, cls, far, tint, glow, j }`:
- `f`: the model function. `size`: nominal size in metres, used for LOD, culling margin and minimum screen size.
- `cls`: which vertex animation is used. `far`: which far shape (0 dart, 1 box, 2 person, -1 none).
- `tint`, `glow`: colours of the far shape. `j`: four numbers passed to the shader as `uJ`; their meaning depends on the class.

| Class (`CLS`) | Kinds | Part ids | What the shader does |
|---|---|---|---|
| `AIR` | fighter, jet, missile, cargo plane | 3 exhaust flame, 4 propeller, 5 rear ramp | Cubic interpolation, nose along velocity, roll from the snapshot |
| `HELI` | gunship, dropship, helicopter, transport | 1 main rotor, 2 tail rotor, 4 second rotor, 5 ramp, 6 fast ropes | Yaw from the snapshot, tilt from velocity (`uJ.x`), ropes stretched to the ground |
| `INF` | alien trooper, soldier, civilian | 0 torso, 1 head, 2 arms and gun, 3/4 left thigh/shin, 5/6 right, 7/8 left/right arm (civilians) | Run cycle, aiming, kneeling, prone, harness pose, falling. `uJ` = hip height, knee height, hip z, knee z |
| `VEH` | tank, APC, anti-air truck, hover tank, troop truck | 1 turret, 2 barrel, 3 wheel, 4 spinner, 6 tailgate or rear ramp | Turret and barrel aim, recoil, wheels, tilt to the slope. `uJ.y` = turret pivot z, `uJ.w` = 1 for hovering |
| `WALKER` | tripod walker | 1 head, 2 weapon, 10+3 x leg + {0 thigh, 1 shin, 2 foot} | Three-legged gait with two-bone inverse kinematics; feet stand on the terrain. Dimensions in `WALKER_J` |
| `CAR` | civilian cars | 20 + body type (sedan, SUV, van, taxi, bus, pickup) | Each body type is split into its own mesh; the slot number picks the body |
| `POD` | drop pod | 10 + petal (five) | Falls upright with a little tilt, petals hinge open |

### 2.4 `UnitRenderer`: from snapshot to screen
1. **Packing.** The snapshot is copied into an RGBA32F texture, 1024 texels wide, two texels per slot. There are three such textures: previous, current, and the next one being prepared.
2. **The hidden value.** Flags are integers, so the *fraction* of the flags float carries one number from 0 to 1 per unit, computed while packing. Its meaning depends on state: age of death divided by 3 s; running phase; ramp or petal opening; canopy inflation; or how recently a standing soldier fired (which drives aiming, kneeling and going prone).
3. **Gunship and dropship yaw.** Those two arrive in the air layout, without yaw. Packing derives a smoothed yaw from velocity and stores it in the roll field.
4. **Culling.** `cull(group)` walks the slots, tests the frustum with a margin, picks an LOD and writes `kind * 65536 + slot` into the instance list of the right mesh. Group 0 is aircraft, group 1 is everything on the ground; they run on different frames. `update()` culls again when the camera moves notably.
5. **Drawing.** Each mesh is one instanced draw. The shader decodes kind and slot, reads both snapshots and does the rest. Dead slots are discarded there, so lists stay valid between ticks.

`prepare(snap, ms)` lets the frame scheduler do step 1 in slices during the frames before a snapshot becomes current. `onSnapshot` then only swaps textures. If `prepare` was never called or did not finish, `onSnapshot` does the remaining work itself. Only texture rows that hold live units, or held some when that texture was last written, are uploaded.

### 2.5 Level of detail
Selection uses **projected size** (nominal size divided by view depth, in pixels), so the nearest units always get the best model regardless of slot order.

| Level | Infantry | Other units |
|---|---|---|
| Full model | above 42 px (scaled, see below) | down to `boxPx` |
| Mid model | down to 16 px (scaled) or `boxPx`, whichever is smaller | none |
| Crude model (`lo`) | down to 8.5 px (scaled) or `farPx`, whichever is smaller | down to 9 px (scaled) or `farPx`, whichever is smaller |
| Far shape (`farGeo`) | below that | below that |

"Scaled" values are divided by a factor made of `lodK` (quality tier), `lodA` (adaptive, 0.12 to 1) and the governor. When the estimated triangles exceed `UNIT_BUDGET`, `lodA` shrinks and detail distances get shorter. Two hard limits override that: the crude model is never used above `boxPx` on screen (missiles are exempt, they have no crude model), and the far shape never above `farPx`. A crowd right in front of the camera can therefore exceed the budget; this is deliberate. When too many units are visible, `keep` thins out distant infantry and cars, chosen per slot so nobody flickers.

Small units are enlarged with distance (`boost` in the shaders) so that swarms and battles stay visible from kilometres away. Far ground shapes also glow slightly in their faction's colour and blink while firing.

### 2.6 Parachutes
Soldiers with `FL.PARA` get a canopy from a separate pair of meshes (`canopyGeo`, near and far). The canopy inflates over 1.3 s and sways with the soldier. When the flag clears, the position is recorded in a ring of 700 landed canopies, and the cloth collapses and shrinks away after `canT` seconds. Canopies within about 6.5 m of the camera are skipped.

### 2.7 Motherships
`ShipRenderer` draws up to `MAX_SHIPS` = 3 hulls in one instanced call. The hull is a profile curve (`PROF`: radius and height pairs) rotated around the axis, plus thousands of boxes placed by `belt` and `box`, twelve spokes, rim ribs, ten petal doors around the emitter well, and the emitter. The third vertex attribute `aT` holds a surface type (0 hull, 1 greeble box, 2 petal, 3 emitter, 4 armour, 5 emitter well wall) that the surface shader uses for panels, windows, glowing grooves, fighter bays and battle damage.

Per-ship state goes into three uniforms: `uSp` (x, y, z, yaw), `uSq` (charge, bay, hp, tilt) and `uSr` (fade, beam, arrival heat, shield activity). A second mesh, the shell, draws shield hexagons with up to 12 ripples and the fire of atmospheric entry; it is visible only when needed. When the hull stands between the camera and its focus point, it is dithered down to 17 % opacity with a stronger rim. `update()` also writes `env.u.uShip` and `env.u.uShipGlow`, which give the city its shadow and glow.

### 2.8 Effects: pools
All pools live in `Ring`, one instanced buffer per pool, handed out in blocks of up to 64 records. A new block is the lowest one whose records have all expired; if none has, the one that expires first is overwritten. Only the used front part of a pool is drawn, only touched ranges are uploaded, and an empty pool makes no draw call.

Pool sizes come from `quality.particles` (P) and `quality.debris`, set in `src/render/env.js`:

| Pool | Size | Contents | Render order |
|---|---|---|---|
| `fx.big` | 0.3 P | large puffs, drawn below the small ones | 10 |
| `fx.small` | 0.5 P | flashes, sparks, small puffs | 13 |
| `fx.trails` | 0.3 P | ribbon segments | 12 |
| `fx.streaks` | 0.32 P | tracers, bolts, rays | 14 |
| `fx.fires` | 0.009 P | lasting fires, 21 quads each | 11 |
| `fx.pillars` | 48 | distant smoke pillars, 21 quads each | 11 |
| `fx.debrisSys` | `quality.debris` | tumbling chunks, lit like the world | opaque |

Record formats (Float32, in order):
- **Particles, 20 values**: x, y, z, birth; velocity xyz, life; start size, end size, type, drag; r, g, b, alpha; vertical acceleration, spin, heat, ground height (-999 = none).
- **Fires, 8**: x, y, z, birth; size, duration, random seed, heat (negative = plasma flame).
- **Streaks, 12**: start xyz, birth; end xyz, speed; kind, scale, life (rays only), unused.
- **Trails, 16**: start xyz, start time; end xyz, end time; width, growth, life, alpha; r, g, b, kind (0 rocket smoke, 0.9 plain contrail, 1 burning, 2 glowing).
- **Debris, 16**: xyz, birth; velocity, life; size, random seed, ground height, unused; r, g, b, hot (0 or 1).

Particle motion is velocity with exponential drag plus constant vertical acceleration. Puffs also drift with `uWind` and do not sink below their ground height. `heat` turns a dark puff into a fireball that cools into smoke with age. Particle types are in `PT`: `PUFF`, `GLOW`, `SPARK`, `RING` (flat on the ground), `FLAME`, `PLASMA`.

Everything is blended with premultiplied alpha (`premul`), so additive light and opaque smoke share one draw. There is no depth sorting. Each puff is pulled towards the camera in depth to soften intersections, and it fades out when it is very close or fills the screen. Smoke between the camera and its focus point thins out (`uFocus`), except for 12 s after a blast wave starts.

Time is `fx.t`, the sum of `update(dt)`, so pause and slow motion work.

### 2.9 Effects: per-tick flow
1. `onSnapshot` finishes leftovers of the previous tick, stores the new unit buffer, and runs `_tickEmit` (fires' light, blast waves, orbital strikes), `_battle` and `_pillars`.
2. `onEvents` starts on the events for up to 0.8 ms.
3. `update` spends `ctx.slice` ms (clamped to 0.5 to 1.5) per frame on the remaining events, then `_air` (missile smoke, contrails, burning aircraft), then `_ground` (vehicle dust, wrecks, rotor wash, drop pod entry and impact).

Two slow memories give the war a lasting look:
- **`_battle`**: a 96 m grid collects gunfire. Cells that stay hot emit drifting powder smoke and flickering light, so ground battles can be found from high up.
- **`_burn` / `_pillars`**: a 256 m grid collects destruction. Strong cells own a smoke pillar for 80 to 150 s, at most 46 at a time. Pillars fade in between 900 and 1900 m from the camera, so they cost nothing up close.

### 2.10 Blast wave, beams, orbital laser
- **Blast wave.** `EV.BLASTWAVE` adds an entry to `fx.waves`. `WaveMesh` draws the front as two leaning, noise-displaced shells draped over the terrain (at most two waves at once). `_tickEmit` adds particles, debris, sparks, scorch and fires along the front, then a stem and cap of ash for 9 s. The radius always comes from the shared `blastRadius(t, maxRadius, duration)`, so picture and simulation agree. The strongest wave is written to `env.u.uWave` as a light source.
- **Beams.** `getBeams` returns one shared object with 8 slots: 0 to 2 for motherships, 3 to 7 for orbital lasers. `set(slot, bottom xyz, top xyz, radius, strength, r, g, b)` switches one on, `off(slot)` switches it off. Burning slots are packed to the front; with none burning, the mesh is hidden.
- **Orbital laser.** `EV.ORBITAL` first draws converging thin rays for the telegraph time, then the column, shock ring, sparks and molten ground.

### 2.10a The nuke (`src/fx/nuke.js`)
`EV.NUKE` (ground zero, blast radius a, wave duration b, warning c) starts everything; `NukeFX.tick` runs once per snapshot, `NukeFX.update` once per frame.
- **Warning**: the warhead comes down on a slanted straight line at 1450 m/s of descent and lands exactly at c. Glowing head, burning wake and white trail are trail segments that continue from the last end time (`n.te`), so tick jitter leaves no gaps. A red ray, ring and light mark the ground.
- **Detonation** (t0 = event time + c): two flashes, sparks, debris, scorch, refraction shock, shake by distance and again when the front (340 m/s) reaches the camera. `env.exposure` is pulsed twice and returns to exactly 1 after 9 s. The simulation's own `BLASTWAVE` within 80 m and 1.2 s is recognised (`nk.at`) and drawn as a pale dust wall with little fire; its `EXPLOSION` over 40 m is skipped, because the nuke draws its own.
- **Cloud** (`Volume`): ray-marched against a signed distance shape (rolling ring, dome, stem, dust skirt) displaced by a small 3-D noise texture, into an off-screen square (low 224, med 320, high 448, ultra 512 pixels; 26/34/46 steps), then drawn as **one** quad. The fill cost is therefore fixed, whatever part of the screen it covers. The quad is anchored in the world, so the image can be a few frames old: it is redrawn every frame for the first 6 s, every 2nd until 30 s, every 4th afterwards, and at once when the camera moves. At most two clouds exist.
- `cloudShape(t, S)` gives height, ring, tube, stem and skirt radii. S is 0.74 of the blast radius: with the game's 820 m the top reaches about 1.6 km.
- **It must not hide the game**: after 12 to 19 s the cloud fades to 34 % while it covers the point the camera looks at, and comes back when it does not. It lives `NUKE_LIFE` = 115 s, drifting and eroding from 48 s.
- Light: keep the lasting light near 1. The eye adaptation in `engine.js` answers a strong light at the camera target by darkening the whole picture.
- `globalThis.__skipMarch = true` suppresses the ray march; test pages use it to fast-forward under software GL.

### 2.10b Blasts on the ground
- Ground explosions of every kind throw 2 to 5 fingers of earth, clods, a dust skirt, a pressure ring 3.6 radii wide and a haze that stays 5 to 9 s; from 5 m radius also a thin pressure dome (`fx.shells`, one draw).
- `fx._blast` keeps the last six ground blasts in `uBl` (x, z, reach = 3.4 radii, time). The infantry shader reads it: living soldiers inside are knocked off balance away from the blast, fall when close, and get up. Purely visual, no simulation state.
- **Thrown bodies** (`FL.FLUNG` + `FL.DYING`): tumble by `aimPitch` about the hips, limbs flail; `tw` blends into the corpse pose in the tick after landing. All levels of detail do it. `fx._flung` adds dust in flight and a thud of dust on landing.
- **Knocked down** (`FL.FLUNG` without `FL.DYING`): lies on back or belly. The packing step eases this over 0.15 s down and 0.7 s up in `UnitRenderer.down`; it overwrites `aimPitch` with 0..1 and keeps the flag set until the soldier stands.

### 2.10c Mothership damage, drive and orbital hits
- **Three stages** from HP alone (`stage(hp)`: below .84, .5, .17): each opens one breach. `uBr` holds local x, z, radius and heat for three breaches per ship. The vertex shader caves the hull in, the fragment shader draws burning decks and bulkheads inside by interior mapping, a molten rim, glowing cracks, and bites out of the rim for breaches beyond 400 m. `BREACH` lists default places; if the orbital laser struck within the last 12 s the breach opens there (`ShipRenderer.strike`).
- `uSx` = drive glow, emitter heat, power flicker, share of lost rim lights. Per tick `_wounds` adds smoke, plasma vents, falling plates and, from stage 2, secondary explosions. `_burst` is the moment a breach opens.
- **Repositioning**: the drive value follows horizontal speed (5 to 47 m/s) and lights eight vortices, the belly grooves, a haze under the hull and dust in the streets below. **After firing**, doors and well glow and steam for 16 s.
- **Orbital laser on a hull**: `ctx._ships.near()` decides it when the event arrives. The beam then follows the moving hull, pierces it after 0.35 s and reaches the city thinner (visual only), with metal fountains, a jet out of the belly and explosions running outwards. The hull is not dithered away while it is being hit.

### 2.11 Lights and scorch
Effects do not own lights. `env.addLight(x, y, z, radius, r, g, b, life)` queues a short light; the engine keeps the most important ones (4, 6 or 8 depending on tier). `env.stamp(x, z, radius, char, heat, dust)` queues a permanent mark on the ground. `env.addShock` adds a screen distortion; explosions of 9 m and more (except the dusty `COLLAPSE` kind) and blast waves already trigger it in `src/render/field.js`, so do not add a second one.

## 3. Interfaces

### Renderer part interface
All three classes have `constructor(ctx, city, caps)`, `onSnapshot(prev, curr)`, `onEvents(ev, n)` and `update(dt, alpha)`. `UnitRenderer` also has `prepare(snap, ms)`, which returns true when done. `FX` must be constructed first, because it publishes shared uniforms as `ctx._fxUni`; `ctx.fx` must be set for the others.

Snapshot buffers are pooled. They are valid while they are current and then while they are previous, and are overwritten afterwards. Loop to `n`, never to `ev.length`.

### Flags read from units
`ALIVE`, `NEW` (do not interpolate), `FIRING`, `BURNING`, `DYING`, `AFTERBURN`, `PANIC` (civilians raise their arms), `TEAM_ALIEN` (missile trail colour), `PARA`, `OPEN`. `HERO` is not drawn in any special way.

### Placement expected from the simulation
| Unit | Rule |
|---|---|
| Transport helicopter | Origin 2.1 m above the ground when landed; ramp at local z = -9; side doors at x = +-1.6, z = 3. Ropes show when open and roughly 5 to 60 m up |
| Cargo plane | Ramp exit near local z = -13 |
| Troop truck / APC | Tailgate at local z = -4.2 / -3.7 |
| Drop pod | y = ground when landed; `OPEN` opens the petals in 1.1 s; the simulation emits the explosion and crater |
| Paratrooper | y = the soldier's feet; canopy about 8 m above |

### Events handled
| Event | Handler | Effect |
|---|---|---|
| `SHOT` | FX | Streak; impact flash and sparks if it hits; muzzle glow for distant ground weapons; feeds the battle grid |
| `MUZZLE` | FX | Flash; smoke, dust and light for heavy guns |
| `EXPLOSION` | FX | `explosion()`: flash, fireball, smoke, sparks, dirt, shock ring, debris, scorch, light, camera shake |
| `SPARK`, `UNIT_DEATH`, `SPLASH`, `DUST` | FX | Small puffs, sparks, water, dust |
| `FIRE` | FX | Lasting fire with smoke; feeds the pillar grid |
| `CRATER` | FX | Uploads the changed terrain texels (`terr.mark`); the ground itself is drawn by the city renderer |
| `BLASTWAVE`, `ORBITAL` | FX | See 2.10 |
| `NUKE` | FX (`fx.nk`) | See 2.10a |
| `SHIELD_HIT` | FX and ShipRenderer | Sparks; shield ripple (at most four new ones per tick) |

`CELL`, `COLLAPSE`, `BUILDING_GONE` and `SEG_BREAK` are not handled here. The building and city renderers react to them and call the FX helpers. `HEAVY` belongs to the heavy-unit renderer. The last field of every event is a delay in seconds, added to its start time.

### Public FX helpers
- `fx.dust(x, y, z, radius, strength = 1, t)`: ring of rolling dust, limited per tick.
- `fx.smoke(x, y, z, size, duration = 6, dark = .6, rise = 5)`: one large puff.
- `fx.fire(x, y, z, size, duration = 20, heat = 1, t)`: lasting fire with smoke and light.
- `fx.debris(x, y, z, vx, vy, vz, size, r, g, b, hot = 0, t)`: one chunk; landing height is computed for you.
- `fx.explosion(x, y, z, radius, EXPL kind, onGround, t)`: a full explosion.
- `fx.light(...)`: like `env.addLight`, capped at 36 per tick. `fx.shake(strength)`: camera shake, at most 3.
- `fx.gy(x, z)`, `fx.dist(x, y, z)`, `fx.vis(x, y, z, radius)`: ground height, distance to camera, visibility.
- `fx.big.add(...)`, `fx.small.add(...)`, `fx.trails.add(...)`, `fx.streaks.add(...)`: raw records, used by the mothership and heavy-unit code. `fx.lp` is the governor's particle factor; multiply spawn counts by it.

### Terrain texture
`terrainTex(ctx, city)` returns one shared object: `uniform` (bind as `uTerr`), `mark(x, z, radius)` (upload the texels of a crater two frames later), `dirty()` (upload everything), `tick()` (called by `UnitRenderer.update`). `terrGLSL(city)` provides `terr(xz)` and `terrN(xz)`.

## 4. Tuning knobs

| Knob | Where | Now | Effect and advice |
|---|---|---|---|
| `particles`, `debris` | `QUALITY` in `src/render/env.js` | low 12000/1500, med 24000/3000, high 48000/6000, ultra 90000/12000 | Pool sizes. Memory and overdraw grow with them |
| `UNIT_BUDGET` | `units/render.js` | low 130k/6500, med 280k/13000, high 520k/30000 (triangles/units) | Colour-pass budget per tier. `UNIT_BUDGET.mult` can be changed live. Ultra uses high |
| `lodK` | `UnitRenderer` constructor | low .65, med .7, high and ultra 1 | Detail distance per tier |
| `boxPx` | same | low 56, others 38 | Largest on-screen size of the crude model |
| `farPx` | same | low 20, others 13 | Largest on-screen size of the far shape |
| `canT` | same | 8 s on low and med, 16 s on high | How long landed parachutes stay |
| `capLand` | same | 700 | Landed parachutes remembered |
| `SPEC[...].tint`, `.glow` | `units/models.js` | per kind | Colour of far shapes, main lever for readability from afar |
| `boost(C, SZ, minPx, maxK)` | `FAR_V` and class shaders | soldiers 3.6 px, vehicles 7.5 px, aircraft 4.2 px | Minimum on-screen size. Large values make units look too big at mid distance |
| `SK` | `fx/particles.js` | table | Width, length and colour of every tracer kind |
| `fx.explosion` | `fx/fx.js` | code | Counts, speeds and colours of explosion layers |
| `uWind` | `FX` constructor | 3.2, 1.6 m/s | Smoke drift |
| Pillar count | `new Fires(s, this.uni, 48, 11, 1)` and `pAct >= 46` | 48 / 46 | Change both together |
| Battle haze alpha and threshold | `_battle` | threshold .5 | How visible distant ground fights are |
| Focus thinning | `want` in `FX.update` | .8, active for camera distances 25 to 3200 m | How much smoke in front of the subject disappears |
| Beam radius and colour | `beams.set` calls | mothership 44 m, cyan; orbital uses the event radius, gold | |
| Wave height | `wave.set` call in `FX.update` | about 195 m at first, falling | |
| Hull detail | `K` in `hullGeo` | low .5, med .75, high 1 | Number of greeble boxes |

| Cloud resolution, steps | `Volume` constructor | see 2.10a | The nuke's GPU cost; steps first, then resolution |
| Cloud heat | `heat` in `Volume.update` | three decays: 1.6, 9, 24 s | How long it glows |
| `BREACH`, `stage` | `units/ships.js` | three places, .84/.5/.17 | Damage stages |

## 5. How to extend

### Change a unit's look
1. Find its function in `units/models.js` through `SPEC`.
2. Edit the full branch and the `lo` branch. Keep silhouettes similar, or the switch between them will be visible.
3. Keep part ids and pivots, because the shader depends on them. For soldiers and walkers, keep hip and knee heights in step with `SPEC.j` and `WALKER_J`.
4. Update `tint` if the overall colour changed.
5. View it: `node tools/shot.mjs test/D_units.js shots/tank --q "map=classic&mode=zoo&k=10&d=30&p=.3" --at 2`.

### Add a unit kind
1. In `shared/const.js`: append to `K`, `KIND_NAME`, `CAP`, `TEAM` and `IS_AIR`, and raise `KIND_COUNT`. Append only; other code relies on the existing order. Slots times the unit scale must stay below 65,536.
2. Give it statistics and behaviour in the simulation (`src/sim`); tables there are indexed by kind.
3. Write the model function and a `SPEC` entry with a suitable class.
4. In `units/render.js`: if it flies, add its number to the `air` test in `FAR_V`, and to the helicopter test there if it uses the yaw layout. If it opens doors, add it to `opens` in `_pack` (vehicles in class `VEH` read the flag directly).
5. In `fx/fx.js`: add it to the lists in `_ground` for dust or burning. `_air` covers kinds 0 to `MISSILE` only.
6. In `test/D_units.js`: extend the spacing array and, for aircraft, the layout tests in `mode=zoo`.

### Resize the mothership
The size is written into many places, so do not edit the profile numbers one by one. Suggested route (not implemented or tested):
1. Change `SHIP_R` in `shared/const.js`. The simulation writes it to `SH.R`, which most simulation code and the city shadow read.
2. In `units/ships.js`, define `const SCALE = SHIP_R / 520`. Multiply `p` by it at the start of `sRot`, scale the pivot height 60 there, and do the same in `local()`.
3. Scale the shell ellipsoid (556, 205, 96, offset 62), the entry smoke radius 535, the hide test (`R0`, -30, +215) and the beam start heights and radius.
4. Leave constants that compare against `vLP` alone: they are in unscaled hull space.
5. In `src/sim/ships.js`, check `hoverY` (samples a 510 m radius), the 1080 m spacing in `pick`, and the crash code. In `src/sim/air.js`, search for `|| 520`.
6. Check hover, charge, fire, crash and wreck with `test/D_fx.js`, `s=ship`.

### New explosion look
1. Add a value to `EXPL` in `shared/const.js` and emit it from the simulation as field `b` of `EV.EXPLOSION`.
2. Add a branch in `fx.explosion`. Layers are independent: flash (`GLOW`), fireball (`PUFF` with heat, or `PLASMA`), smoke, sparks, dirt, ring, debris.
3. Scale counts with `N(...)`, which applies screen size and load, and durations with `T`.
4. Compare ages: `node tools/shot.mjs test/D_fx.js shots/boom --q "map=classic&s=boom&d=130&p=.3" --at 1.1,1.3,1.8,3`. The page shows a fixed list of kinds; add yours to `kinds` in `boom()`.

### New weapon tracer
1. Add the kind to `SHOT`. **Numbers 10 and 11 are already used** by the orbital laser's guide rays. Either renumber those first (the `SK` rows, the `k>=10` test in the `Streaks` shader, and the two `streaks.add` calls in `_tickEmit`) or insert new rows and move them up.
2. Add a row to `SK`: width, length, r, g, b.
3. In `fx.js`, `d >= 5` means "alien colours" in `SHOT` and `MUZZLE`; adjust it if the new kind is human. Extend the impact size table in `SHOT`.
4. For infantry or vehicle weapons, add the kind to `gk` in both `fx.js` and the `Streaks` shader, so that it stays visible from afar.
5. Add a sound in the `GUN` table in `src/audio/audio.js`.

### More or fewer particles per tier
Change `particles` and `debris` in `QUALITY`. To shift the balance between pools, change the fractions in the `FX` constructor. To react to load, use `fx.lp` rather than new constants; the governor already lowers it on slow devices.

## 6. Invariants and traps

**Data**
- Texture width 1024 in `UnitRenderer` is why `& 1023` and `>> 10` appear there. They have nothing to do with the map. For map rasters those operations are wrong, because big maps are not a power of two wide.
- `FL.NEW` must be set when a slot is reused, otherwise the unit streaks across the map.
- A `Vector4` is created with w = 1. Beam strength lives in w, so slots must be created with an explicit 0. Getting this wrong drew 53,000 invisible triangles all the time.
- three.js counts texture update ranges as four components per texel whatever the format. For the single-channel terrain texture, offsets and counts must be multiplied by 4, one range per row.
- When a snapshot texture is reused, rows that held units last time must be uploaded even if they are empty now. `rowWas` tracks this. Without it, dead units reappear.

**Geometry kit**
- Inside `both()`, mirroring is applied before the `push` transform. A `push(x, ...)` must be written `push(side * x, ...)`, but `part(id, x, ...)` must not, because pivots are mirrored for you. Mixing them up made propellers orbit beside the wing.
- `SPEC` entries must be separate objects. `UnitRenderer` stores the built meshes in `SPEC[kind].L`, so two kinds that share an entry overwrite each other.
- Every body type in the car model must keep its part id; `_split` sorts triangles by it. Before the split, each car carried all six bodies.

**Shaders**
- The surface code runs inside `makeWorldMaterial`'s `main`, which declares its own `c`, `k` (scorch) and others. Wrap your code in braces or use distinct names. Compile errors only show in the browser console.
- On big maps the scorch and field textures are texture arrays. Use `scorchAt(xz)` and `e_field(xz)`, never the samplers.
- `depthTest` stays on for effects, and each quad is shifted towards the camera. Removing the shift brings back hard edges where smoke meets walls.

**LOD**
- Select by depth, not by distance: units near the screen edge appear larger than their distance suggests.
- Do not cap an LOD list. Units beyond the cap were taken in slot order, so close ones got the crude model.
- An adaptive budget needs a floor. Without `boxPx` and `farPx`, it turned soldiers at 50 px into boxes.

**Effects**
- Dust inside a burnt area is darkened (`burnt`). Otherwise bright dust hides the blast.
- White-hot effects wash out the picture quickly under bloom. Lower light intensity and width before lowering colour.
- Do not reserve pools per effect type or let the CPU move particles. Both were avoided from the start to keep the main thread free.

**Tried and dropped**
- Sending previous and current state as instance attributes: far more data per frame than slot numbers plus textures.
- A simple ring for the pools: after the first wrap the whole pool was drawn forever, even for a handful of live sparks.

## 7. Performance
**Release 4.** The nearest soldiers cast the shadow of the middle model (`S.L.sh`, seen only by shadow cameras). Near and middle lists are sorted nearest first (`_sort`), so hidden units are rejected by depth. Pixel sizes divide the canvas height by `env.pxK`, because the canvas can be finer than the picture. The mothership hull is drawn only when a ship's bounding sphere is on screen. `quality.lod` below 1 (`min`, `vlow`) pulls the simple models closer; it never removes a unit.


Budgets: at most 60 draw calls for this subsystem, 3 ms for `onSnapshot`, 1 ms for `update`. Whole scene on med: 1.8M triangles including shadows.

All numbers below were measured in headless Chromium with **software rendering** on a shared, busy machine. CPU times are therefore rough. No profiling on a real phone GPU has been recorded here.

| Situation | Result |
|---|---|
| Largest map, med, 71 s into an automatic battle | unit `onSnapshot` 0.76 to 0.86 ms; FX phase 0.26 to 0.45 ms; FX events 0.09 to 0.14 ms (moving averages) |
| Classic map, med, 62 s, camera 260 m from a battle | whole frame 1.36M triangles on average, 2.0M at peak; units 44k, their shadows about 6k |
| Same battle, camera at 110 m | 1.83M average, 2.49M peak; units 71k |
| Largest map, med, camera 15 m behind a trooper | single frames between 0.74M and 1.53M |
| Synthetic crowd, about 5,300 units drawn | 336k unit triangles on med, 203k on low (over budget because of the pixel guarantees) |

The 260 m and 110 m rows were measured before the pixel guarantees were added; unit triangles there are now somewhat higher.

Triangles per model (full / mid / crude):

| Unit | Triangles | Unit | Triangles |
|---|---|---|---|
| Fighter | 678 / - / 132 | Tank | 1616 / - / 104 |
| Gunship | 932 / - / 240 | APC | 832 / - / 76 |
| Dropship | 984 / - / 220 | Anti-air truck | 906 / - / 68 |
| Jet | 824 / - / 76 | Troop truck | 897 / - / 80 |
| Attack helicopter | 1426 / - / 196 | Civilian | 1012 / 556 / 124 |
| Transport helicopter | 1563 / - / 204 | Cars, all six bodies | 2430 / - / 870 |
| Cargo plane | 1625 / - / 264 | Drop pod | 1088 / - / 180 |
| Alien trooper | 788 / 436 / 128 | Parachute | 352 / - / 42 |
| Soldier | 2040 / 1056 / 104 | Walker | 1228 / - / 288 |
| Hover tank | 668 / - / 276 | Missile | 82, no crude version |

Far shapes have 6 (dart), 10 (box) and 14 (person) triangles. The mothership hull is about 29k triangles on med.

Where the cost goes: for units, the vertex shader (four texture reads plus animation) and infantry close-ups; for effects, overdraw of large smoke. Ideas not tried: half-resolution smoke, a cheaper mid soldier, mid models for vehicles and aircraft.

## 8. Testing

One browser at a time; keep images small. Software rendering is slow. Images go to `shots/`.

| Purpose | Command |
|---|---|
| Model turntable (`k` = kind number) | `node tools/shot.mjs test/D_units.js shots/u --size 800x480 --q "map=classic&mode=zoo&k=15&d=62&p=.25" --at 2` |
| Other unit scenes | `mode=line`, `swarm`, `battle`, `street`, `para` (paratroopers; `n=` count) |
| Sliced packing | add `prep=1`; prints the number of slices, and the picture must look the same |
| Pixel sizes per LOD | add `--eval "__lod()"`; no `_1` entry may exceed 38 px (56 on low) |
| Effects | `node tools/shot.mjs test/D_fx.js shots/f --q "map=classic&s=boom&d=130&p=.3" --at 1.1,1.6,3` |
| Other effect scenes (`s=`) | `fires`, `pillars` (use `d=5500`), `collapse`, `wave`, `orbital`, `fight`, `ground`, `lift`, `ship` |
| Mothership states | `s=ship&st=hover`, `arrive`, `charge`, `bay`, `fire`, `hit`, `crash`, `wreck` |
| Nuke, blasts on infantry | `s=nuke&b=1&d=2600&p=.35&ty=450&quick=1` (`nx` moves ground zero), `s=hit&d=34&r=7&quick=1`. `quick=1` renders only the shots |
| Mothership damage and drive | `s=ship&st=dmg&n=1` (or 2, 2.7), `st=move`, `cool`, `orb`; `tx`, `tz` shift the camera target |
| Scripted effects in the real game | `node test/fx_game.mjs prefix "map=mega&usebin" '1|[{"cmd":"nuke","x":0,"z":0}]|0,200,0,2600,.6,.35;9|-|-'` |
| Close views in the real game | `node test/lead_views.mjs 72 name "map=mega" atroop,troop,tank` |
| Triangles by material | `node test/e_cost.mjs "map=classic&quality=med&cmd=auto" "view:0,0,260,.78,.55" 60` |

Common parameters: `d` camera distance, `p` pitch, `yaw`, `ty` target height, `ql` quality tier.

`test/D_live.js` runs the full game and parks the camera on a battle or a unit kind. It needs the page markup of `src/index.html`, which `tools/shot.mjs` only uses when the entry is `src/main.js`. Until that is changed, run it with a copy of the tool that always loads that template.

Expected and harmless: the test pages show bare ground instead of a city. On the big maps they may fail to load within 30 s, because they build the whole city at once; use `map=classic`. Pictures differ between runs, since effects use random numbers.

Good results: units have clean silhouettes and no loose parts; explosions go from flash to fire to dark smoke within 2 to 3 s; a battle at 1000 m shows two coloured, sparkling masses.

## 9. Known gaps
- The nuke's GPU time on a phone is unmeasured; only the design keeps it bounded. Its cloud is drawn at one depth (0.7 radii in front of its axis), so tall buildings just in front of it can be covered.
- Knock-back from `uBl` remembers six blasts within 1300 m of the camera; in heavy shelling older ones are cut short.
- The orbital beam that leaves a pierced hull burns the ground visually only; the simulation does no damage there.
- No recorded GPU timings from a real phone.
- Smoke has no depth sorting, so overlapping plumes can blend in the wrong order.
- Landed parachutes are culled with an approximate height (the camera's height, or 20 m when the camera is above 200 m). On high ground they can vanish at the screen edge or be skipped wrongly near the camera.
- Drop pod smoke trails show faint bands at segment joints when seen up close.
- Vehicles and aircraft have no mid model, so the switch from full to crude is more visible than for infantry.
- Pillars have been checked on a test page at 5.5 km, but not over a wrecked city on the largest map.
- The comment above `SPEC` mentions a cull radius `r` that does not exist; culling uses `size`.
- The mothership cannot be resized with one constant (see section 5).
