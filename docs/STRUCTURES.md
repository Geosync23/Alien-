# Structures: buildings, destruction, collapse and rubble

Every building in the city is a small grid of cells. The simulation decides which cells die and when a building comes down; the renderer keeps its own copy of the cells and turns them into walls, torn floors, falling blocks and rubble. The goal is "modular destruction": a jet that hits a corner takes that corner out, a tower with a cut base falls over, and nothing is ever swapped for a model that sinks into the ground. It is not a physics engine: collapses are decided by simple structural rules and animated by formulas.

All files are in `src/structures/`. The simulation half runs in the Web Worker and must stay free of THREE and DOM. The two halves share only pure functions and events.

## 1. Files

| File | Side | Responsibility and main exports |
|---|---|---|
| `massing.js` | both | Which cells a building occupies and how its outline is bent. `buildMassing`, `shapeOf`, `variantOf`, `makeWarp`, `VAR`, `capitolInfo`, `spireInset`. Also the rubble height field: `Tiles`, `RubbleField`, `depositCell`, `depositStrip`. |
| `destruct.js` | worker | `Destruct`: hit points, damage, support, collapse, topple, city-killer wave, beam, bridge segments, ray casts, height and blocking queries. |
| `style.js` | main | Colours and facade parameters per building. `styleParams`, `homeOf`, `KIND` (surface kinds), `TEXELS`. |
| `mesher.js` | main | Cells to quads. `Writer`, `NullWriter`, and the resumable generators `meshBuilding`, `meshRubble`, `meshStrip`, `meshFalling`. `buildBuilding` and `buildFalling` run them in one go. |
| `details.js` | main | Extra geometry of the newer styles (`details`), forward-operating-base dressing (`fobDress`), and flat shader-drawn decals (`badge`, `BADGE`, `PAINT`, `flag`). |
| `shader.js` | main | GLSL for all structure surfaces: near vertex code (including falling blocks), far vertex code, and the one surface function. `FLAT` and `THIN` are the far-view distances. |
| `pages.js` | main | Quad memory on the GPU. `Page`, `Pool`, `QB` (bytes per quad). |
| `caster.js` | main | `Caster`: every building as a few boxes. Casts all building shadows and, on the big maps, draws every distant building. |
| `debris.js` | main | `Debris`: flying masonry, facade panels and glass, animated entirely on the GPU. |
| `render.js` | main | `StructureRenderer`: event handling, rebuild queue, sector streaming, level of detail, `setFob`. `TIER` holds the quality budgets. |

## 2. How it works

### 2.1 Units, coordinates and indexing

- Metres and seconds, Y up. A cell is `CW` = 7 m wide and deep and `CH` = 7 m tall. **One cell is two visual floors of 3.5 m.**
- City data is in `city.buildings` as arrays: `x, y, z` (footprint centre; `y` is the lowest ground under the footprint), `rot`, `nx, ny, nz` (size in cells), `style`, `seed`, `district`.
- The front (door, shop, forecourt) is local **+z**.
- Cell index inside a building: `i = ix + nx * (iz + nz * iy)`.
- World to building-local: `lx = dx * cos(rot) - dz * sin(rot)`, `lz = dx * sin(rot) + dz * cos(rot)`. Local to world: `dx = lx * cos + lz * sin`, `dz = -lx * sin + lz * cos`.
- All cells of all buildings are stored one after another. `off[b]` is where building `b` starts, in both the simulation and the renderer.
- The visible building may stand up to 2.5 m higher than `B.y`: the renderer uses `by[b]`, which is raised towards the ground level at the front, and extends the walls downwards by `sink`. The simulation always uses `B.y`.

### 2.2 Massing: from style and seed to cells

`variantOf(style, seed, nx, ny, nz)` picks a plan (`VAR`): full block, L, U, courtyard, setback tower, podium and tower, chamfered, round, twin, terrace, stilts, H, and special plans for the capitol, spire, stadium, station, church, school, hospital, mall and modern towers. `buildMassing(B, b)` fills a `Uint8Array(nx * ny * nz)` with 0 or 1.

`shapeOf(B, b)` describes how the *renderer* bends the grid: `round` (1 round tower, 2 stadium ellipse, 3 chamfer, 4 dome, 5 spire), `taper`, `twist`, `steps` (setbacks smaller than a cell), `podium`. `makeWarp` turns that into a function that moves grid corners. The simulation ignores the bending, so a ray hits the straight grid, not the bent wall.

Both sides call `buildMassing` themselves while loading. Occupancy is never sent or stored in the pre-built city files, so the function must give the same answer everywhere.

### 2.3 The simulation: `Destruct`

State per cell: `hp` (one byte, 0 = gone or never existed) and `was` (1 if the cell existed at the start). State per building: `alive` and `orig` cell counts, `cant` (how many cells its intact design cantilevers), `eccMax` (how lopsided its intact design is), `pend` (a collapse is scheduled), `gone`.

**Spatial lookup.** Buildings and segments are listed per 32 m bucket (`H`, `HS`, bucket size `HC`). Each bucket that contains buildings also has small byte tiles (`b2` at 2 m, `b4` at 4 m) that say which of the bucket's buildings covers a square. `at(x, z)` uses the 2 m tile.

**Damage.** `explode` finds buildings and segments in reach. `_hurt` measures the distance from the centre to the nearest point of each cell, and applies `dmg * (1 - e²) * random(0.72 .. 1.28)`, where `e` is distance divided by radius. A cell that reaches 0 goes through `_kill`: it emits `EV.CELL`, adds rubble, and puts the building on the `dirty` list for a support check.

**Support** (`_scan`, `_check`). A cell is supported if it stands on a supported cell, or if it is connected sideways to one within `cant` cells. Unsupported cells drop (`CAUSE.UNSUPPORTED`). Then every storey is tested from the top down. A storey fails if:

- its surviving share is below `FAIL[style] * (0.35 + 0.65 * loadShare)`, where `loadShare` is how much of the original weight above is still there; or
- the weight above is more off-centre than `eccMax` allows, and less than 80 % of the storey is left.

The lowest failing storey is used. A building with under 22 % of its cells left also fails at the ground (the stadium is exempt).

**Collapse.** `collapse(b, fail, topple, dx, dz, delay)` schedules; `_doCollapse` executes. A building topples if the part above the cut is more than 1.25 times as tall as the building is narrow, and it is either clearly lopsided or a 30 % chance hits. Otherwise it pancakes. The lower part often goes down as well: always when the cut is in the lowest three storeys, and in 75 % of the other pancakes with at least three storeys above the cut (30 % for brutalist buildings). `_doCollapse` kills all cells at once and emits a single `EV.COLLAPSE`; there are no `EV.CELL` events for them.

Follow-up work goes into `later`, a list of timed jobs with a kind `k`:

| `k` | Job | What it does |
|---|---|---|
| 0 | `_doCollapse` | run the scheduled collapse |
| 1 | `_landTopple` | the tower has landed: rubble strip, then start job 3 |
| 2 | `_landPancake` | impact damage to the stump or to the neighbours |
| 3 | `_strip` | the impact front runs outwards, two slabs per tick, and explodes what it meets |
| 4 | `_sweep` | while the tower swings, sample points on it and smash other buildings |

This is how one tower brings down others, with natural delays.

**City-killer.** `startWave` sorts every building and segment in range by distance once. `_wave` processes the part of the list that the front (`blastRadius`) has passed. `_waveHit` compares `u` (distance as a share of the radius, plus a little noise and a toughness offset) with zones: below 0.34 the building is vaporised; below 0.7 it usually collapses away from the blast, and small ones are mostly vaporised; beyond that `_shear` strips the facing side and upper floors, less with distance.

**Beam.** `beam(x, z, r, dt)` is called every tick by the ships. Buildings well inside the radius are vaporised, others lose cells from the top down inside the circle.

**Segments** (bridges, rail viaducts, highways, elevated stations) have one hit-point value each (`SEG_HP`). `breakSeg` emits `EV.SEG_BREAK`, and turns a broken deck back into water or road in the simulation's city mask.

**Rubble.** `RubbleField` is a 4 m raster of rubble depth, in 16 x 16 pages that exist only where something fell. Each dead cell adds a little (`depositCell`, limit 7.5 m on the footprint, 2.4 m at the foot of a wall that still stands) and toppled towers add a strip (`depositStrip`, limit 4.2 m). Both sides run the same deposit functions from the same events.

**Heights.** `topAt` answers from a 4 m raster of the highest standing thing. Classic keeps a full `Float32Array` in `hm.top`. On the big maps `hm.top` is `null` and the values live in sparse tiles (`tops`); everywhere else the terrain itself is the answer.

**Queues and time guards.** Everything expensive is spread over ticks:

- `WORK` = 26,000 work units per tick (roughly cells touched) for support checks and collapses, 60 % of that while a wave is running. A wave has its own 42,000.
- Wall-clock guard `_dl`: 5 ms after the tick starts for the wave, and at least 3 ms more for the rest. Work left over continues next tick.
- Event-buffer guard `_room()`: `explode` is postponed below 2,500 free events, collapses and checks below 3,000, the wave below 7,000.

Because of the wall-clock guard, two runs with the same seed are **not** guaranteed to be identical on a busy machine.

**Warm-up.** The constructor wrecks a small imaginary town for up to 220 ms (`rehearse`), so that the engine has compiled the hot paths before the first real collapse. It is skipped if `world.noWarm` or `world.rehearsal` is set.

### 2.4 From event to picture

`StructureRenderer` keeps its own cell state `st`: 0 never existed, 1 standing, 2 destroyed.

1. `onEvents` only does bookkeeping: it marks cells, deposits rubble, records collapses in `pend`, and puts buildings in `queue`.
2. `update` spends a few milliseconds on: timers (dust, strips, removing finished falling blocks), chunk effects, uploads, and then meshing.
3. `next()` picks the next job. Rubble strips come first, then the most urgent dirty building (near ones and new collapses first), then missing sector layers, then quality changes when the city is quiet.
4. A job is a generator. It yields every few microseconds, so one building can be spread over several frames. **Exactly one job is in flight at a time**, because the mesher keeps shared scratch arrays.
5. The new mesh is uploaded hidden, then shown in one step, then the old one is erased (next section).

### 2.5 Quad memory: pages and the generation swap

A quad is 4 vertices of 16 bytes = 64 bytes (`QB`):

- `aP`: Int16 x4, local position x 60 (`POS`), and the building id. Ids above 32,767 wrap to negative and are repaired in the shader.
- `aN`: Uint8 x4, normal and char (burn) amount.
- `aD`: Uint8 x4, kind, parameter, seed, layer or height.

The **kind byte** holds more than the kind: bits 0-4 the `KIND` (0-27 used, **28-31 free**), bit 5 the mesh generation, bit 6 "always visible" (rubble strips), bit 7 "part of a falling block".

`Pool` runs one queue of small operations with a byte limit per frame: WRITE new quads, FLIP the building's generation in the `uDyn` texture, ZERO and free the old quads. A vertex whose generation bit does not match `uDyn` is discarded. So the old mesh stays until the new one is complete, and the swap costs one texel.

Static pages hold one sector layer. Dynamic pages are shared by damaged buildings that are close together.

### 2.6 Textures per building

`uBld`: 8 texels per building, written once by `styleParams`, 128 buildings per row.

| Texel | Content |
|---|---|
| 0 | x, base y, z, rotation |
| 1 | half width, half depth (after insets), wall top above the base, canyon depth (how tall the surroundings are, for darkening) |
| 2 | wall colour, `style + seed / 65536 * 0.99` |
| 3 | window bay width, window width share, height share, sill share |
| 4 | glass colour, wall pattern |
| 5 | trim colour, shop type |
| 6 | window recess, share of lit windows, mullions, reflectivity |
| 7 | accent (roof) colour, taper |

Wall patterns: 0 plain, 1 brick, 2 stone, 3 curtain wall, 4 corrugated, 5 siding, 6 concrete panels, 7 parking decks, 8 diagrid, 9 fins, 10 barn boards.

`uDyn`: 4 texels per building, 256 per row. 0 = collapse start, duration, mode (1 pancake, 2 topple, 3 burst), cut height. 1 = direction (local), reach. 2 = rubble time, last hit time, chunk size, ground height. 3 = generation of the main mesh and of the falling mesh.

### 2.7 Level of detail and streaming

The map is divided into square sectors: 7 x 7 on classic, 10 x 10 on metro, 14 x 14 on mega (`SEC`).

| Layer | Content | When |
|---|---|---|
| `CORE` | walls and roofs | classic: always. Big maps: within `TIER.core` |
| `MID` | parapets, cornices, roof houses | within `TIER.mid` |
| `NEAR` | balconies, awnings, small roof detail | within `TIER.near` |
| `TALL` | big maps only: real walls of tall buildings (`isTall`: 9 or more cells, and the landmarks) | within `TIER.tall` |

A layer is built slightly before it is needed (x 1.1) and dropped well after (x 1.4 to 1.6), so it does not flicker. When the triangle budget is exceeded, `geoK` slowly shrinks all these distances.

Damaged buildings have their own detail level (`lodOf`): 0 full interior damage, 1 less, 2 minimal, 9 = still part of the sector mesh. It rises when the queue is long or memory is short, and is improved later when things are quiet.

### 2.8 Far view and shadows: `Caster`

Each building is reduced to boxes by `boxes()`. On classic they only cast shadows. On the big maps the same boxes also draw every building that has no real mesh, with the normal facade shader (`structfar` material), so near and far look alike.

- Only the two walls that face the camera are drawn. The mesh contains one wall of each pair, and the vertex shader turns it half a turn when needed.
- Closer than `FLAT[1]` (2,100 m): 9 triangles per box, with a real pitched roof. Farther: 6 triangles, where the roof is one quad and the fold is shaded per pixel. The shape is flattened gradually from `FLAT[0]` (1,500 m).
- Every second one-storey house (`thin`) shrinks away between `THIN[0]` and `THIN[1]` (4,000 to 4,900 m), and its partner grows by up to 30 %. Beyond that, those houses are not submitted.
- The buffer holds all sectors one after another, then all removable houses sector by sector. Neighbouring groups in view are drawn with one call.
- `hide(b)` switches a building's far boxes off when it gets a real mesh. They keep casting a shadow.

### 2.9 Falling, rubble and debris

- **Falling part:** `meshFalling` makes closed chunk boxes. The vertex shader moves them: topple about the failed edge, pancake from the bottom up, or burst outwards. The angle law `1.66 * u^2.3` is also used in `Destruct._sweep`, so that what the falling tower touches matches what is seen.
- **Rubble:** `meshRubble` drapes a mound over the rubble field and adds slabs, girders and facade pieces. `meshStrip` does the same along a toppled tower.
- **Debris:** `Debris` is a pool of ballistic chunks; the CPU only writes the start of each. It uses `Ring` from `src/fx/particles.js`, so only the live part is drawn. Chunks below about 0.8 pixel are never spawned, and ones that look small lie around for a shorter time.

### 2.10 Interior

There is no interior behind an intact facade: windows are drawn by the shader. When a neighbouring cell dies, the "wounds" part of `meshBuilding` adds, on the opened side only: a rough partition wall, torn floor slabs at both visual floors, reinforcing bars, hanging slabs, cables and simple furniture blocks. Pitched roofs of the newer styles keep their planes and lose only the parts above dead cells (`tornRoof`).

### 2.11 Forward operating bases

`onSnapshot` reads `curr.ops.bases`, and calls `setFob(b, true)` for each entry with `kind === 'fob'`. The building is rebuilt through the normal queue with sandbags, netting, antennas, floodlights, a flag, a painted roof mark, and a helipad if the roof is flat and large enough. Normal roof units are left out so that they do not clutter the helipad.

## 3. Interfaces

### 3.1 `Destruct`

Constructor: `new Destruct(world)`, with `world.city`, `world.emit`, `world.events` (optional; without it the event-room guard is off), `world.stats`, `world.opt.seed`.

| Call | Result |
|---|---|
| `tick(dt)` | advance waves, collapses, checks and rasters. Once per simulation tick |
| `explode(x, y, z, r, dmg, dx, dy, dz, cause = CAUSE.BLAST)` | damage cells and segments within `r`. `dx, dy, dz` push the debris. Emits no `EV.EXPLOSION`; the caller does that |
| `raycast(x0, y0, z0, x1, y1, z1)` | `true` if something is hit. Details in `this.hit {b, cell, seg, x, y, z, t}`; all three ids are -1 for terrain. The object is reused |
| `topAt(x, z)` | height of the highest standing thing, rubble included |
| `walkHeight(x, z)` | surface height plus rubble |
| `blocked(x, z)` | is there a standing ground-floor cell |
| `solidAt(x, y, z)` | building whose cell contains the point, or -1 |
| `at(x, z)` | building whose footprint covers the point, standing or not, or -1 |
| `beam(x, z, r, dt)` | continuous beam |
| `startWave(x, y, z, maxR, dur, strength = 1)` | city-killer wave. Runs by itself in `tick` |
| `collapse(b, fail, topple, dx, dz, delay = 0)` | force a collapse from storey `fail`. `topple` 0 or 1, direction must be a unit vector |
| `vaporise(b, vx, vy, vz)` | remove a building at once |
| `hurtSeg(i, dmg)`, `breakSeg(i)` | damage or break one segment |
| `convertible(x, z, maxDist = 60)` | best building for a forward operating base, or -1. `fobOk(b)` tests one building |
| `navDirty` | array of `[x0, z0, x1, z1]` whose walkability changed. The navigation code reads and empties it. Above 600 entries it is merged into one rectangle |
| `crush` | flat array `x, z, radius, ...` of ground hit by falling masonry in this tick. Read only, cleared by `tick` |
| `stats` | `{cells, cellsDead, razed}` |

### 3.2 Events

| Event | Fields after the type |
|---|---|
| `EV.CELL` | building, cell index, cause, impulse x, y, z |
| `EV.COLLAPSE` | building, first storey that comes down, topple 0/1, direction x, direction z, duration, **storey of the cut** (`fail`, the seventh field) |
| `EV.BUILDING_GONE` | building, 0, 0, impulse x, y, z |
| `EV.SEG_BREAK` | segment |
| `EV.DUST` | x, y, z, radius, strength |

`EV.CELL`, `EV.COLLAPSE` and `EV.BUILDING_GONE` are consumed by `StructureRenderer.onEvents`; `EV.SEG_BREAK` by the city renderer. **An event that is lost makes the two sides disagree permanently**, because the renderer has no other source of truth.

### 3.3 `StructureRenderer`

- `new StructureRenderer(ctx, city, caps)`, or `await StructureRenderer.create(ctx, city, caps, breathe)`, which spreads the last part of loading over frames.
- `onEvents(ev, n)`: loop to `n`, never to the array length, because the buffers are pooled. `onSnapshot(prev, curr)`, `update(dt)`.
- `setFob(b, on = true)`.
- Reads `ctx.slice` (milliseconds allowed this frame, from the frame scheduler). Without it the budget is `TIER.ms`.
- `stats {quads, queue, ms, mb, tris, draws}`.
- Uses `ctx.fx.dust` if present, `ctx.castShadow`, and `ctx.makeWorldMaterial`.

### 3.4 Shared helpers

`buildMassing(B, b)` is also used outside this folder (for example by the skyline camera code) to learn a building's outline.

## 4. Tuning knobs

Ranges marked "suggested" are judgement, not tested limits.

### 4.1 Simulation (`destruct.js`)

| Constant | Now | Effect | Range |
|---|---|---|---|
| `HP[style]` | 52 to 165 | damage one cell takes | 1 to 255: stored in a byte |
| `FAIL[style]` | 0.2 to 0.5 | share of a storey needed to hold the full load. **Higher = collapses sooner** | 0.1 to 0.7 (suggested) |
| `SEG_HP` | 340 bridge, 230 rail, 280 highway, 260 station | hit points of a segment | any positive |
| topple test in `_check` | `Hm > W * 1.25`, `fe > .07`, chance 0.3 | how often towers fall over instead of pancaking | |
| delay in `_check` | `.25 + random * .9` s | pause between the fatal hit and the fall | 0 to 3 s (suggested) |
| `from = 0` chances in `_doCollapse` | 0.75 pancake, 0.3 brutalist, 0.25 topple | how often the stump goes as well | 0 to 1 |
| total-loss share in `_check` | 0.22 | below this share of cells the rest comes down | |
| `_strip` | radius `min(13, w * .7 + 4)`, damage `190 + d * .8` | what a toppled tower does to its neighbours | |
| `_sweep` | radius 10, damage 260, at most 46 hits | damage while still swinging | |
| `_waveHit` | zones 0.34 and 0.7, `tough` per style | how much of the blast area is flattened | |
| `WORK`, `_dl` | 26,000 units, 5 ms + 3 ms | work per tick | lower = later collapses, shorter ticks |
| `HC` | 32 m | bucket size | leave: the tile layout assumes 32 |

### 4.2 Quality tiers (`TIER` in `render.js`)

| Field | low | med | high | ultra | Meaning |
|---|---|---|---|---|---|
| `core` | 650 | 1000 | 1700 | 2600 | real walls within this distance, big maps (m) |
| `tall` | 2200 | 3500 | 6000 | 9000 | real walls of tall buildings, big maps (m) |
| `tris` | 0.4M | 0.75M | 1.25M | 2M | main-pass triangles before distances shrink |
| `mid` / `near` | 420 / 190 | 700 / 300 | 1500 / 560 | 2200 / 800 | detail layers (m) |
| `mem` | 58 | 58 | 128 | 190 | limit for quad pages (MB) |
| `up` | 384 kB | 512 kB | 1.2 MB | 2 MB | upload per frame |
| `ms` | 2 | 2.5 | 3 | 4 | CPU per frame without the scheduler, and the ceiling for late collapses |
| `page` | 12,288 | 16,384 | 32,768 | 32,768 | quads per dynamic page. At most 32,768 (`PAGE`) |
| `rub` | 0.4 | 0.6 | 1 | 1 | share of loose rubble pieces |
| `lod0` / `lod1` | 200 / 600 | 320 / 900 | 600 / 1400 | 800 / 2000 | damage detail distances (m) |

The number of debris chunks is `quality.debris` in `src/render/env.js`; glass gets 1.5 times as many.

### 4.3 Look

| Where | What |
|---|---|
| `style.js`, `styleParams` | colours, window layout, pattern, parapet, cornice, balconies, shop type, roof type per style |
| `style.js`, `homeOf` | eave height and roof pitch of detached houses |
| `shader.js`, `FLAT`, `THIN` | far roof and house-thinning distances. Smaller saves triangles but may become visible |
| `debris.js`, `one` | chunk lifetime (5 to 17 s) and smallest size in pixels |
| `render.js`, `cellFx` | chunks, panels, shards and dust per dead cell |

## 5. How to extend

### 5.1 Add a building style

1. Add an id at the **end** of `STYLE` in `src/shared/const.js`. Never renumber: ids are stored in the pre-built city files.
2. Append one value to `HP` and one to `FAIL` in `destruct.js`. A missing value silently falls back to 90 and 0.4.
3. Choose a plan in `variantOf`. For a new plan, add a `VAR` and a `case` in `buildMassing`. Make sure something occupies the ground layer.
4. Add a `case` in `styleParams`. For a pitched roof or windowless sides, add the style to the `pitch` or `blank` lists at the end of the function.
5. Optional geometry: a `case` in `details()`. Test `face(...)` or `up(...)` before placing anything, otherwise a porch keeps floating after its wall is gone.
6. If it has no ordinary windows, add it to `bare` in `shader.js`, to `blankAll` in `mesher.js`, and to the `blank` test in `Caster.far`.
7. If it has a pitched roof with its own formula, repeat the formula in `Caster.far`, otherwise the roof jumps when the building changes from far to near.
8. Decide its wave toughness in `_waveHit`, and whether it may become a base (`FOBBAD`, `fobOk`).
9. Add sample sizes to `SZ` in `test/b_styles.js`, and look at it intact and damaged (section 8).
10. Place it in the city generator. Metro and mega load pre-built files, so those must be regenerated before it appears there.

### 5.2 Make buildings tougher or weaker

- **All damage:** scale `HP`. For more than 255, divide the damage in `_hurt` instead, because `hp` is a byte.
- **Only collapses:** change `FAIL`. For example, 0.3 lets a storey lose much more before the building falls.
- **Only the city-killer:** change `tough` in `_waveHit`. Positive is tougher, and +0.1 moves a building one tenth of the blast radius outwards.
- **One building:** there is no per-building value yet. After construction, write `D.hp[D.off[b] + i]` for its cells, in the simulation only. The renderer does not know hit points.

### 5.3 Change collapse behaviour

- More toppling: lower 1.25, or raise the 0.3 chance in `_check`.
- Slower, heavier falls: change `dur` in `_doCollapse`. The duration travels in the event, so the picture follows. Changing the *angle* over time means changing `1.66 * u^2.3` in **three** places: `shader.js` (vertex), `Destruct._sweep`, and the dust timer in `StructureRenderer.timer`.
- Buildings that stand longer before falling: raise the delay in `_check`.
- Longer chains: raise damage in `_strip`, `_sweep` and `_landPancake`. Check with `b_destruct.mjs` that the ruin count does not run away.
- Scripted collapse: call `collapse(b, storey, 1, dx, dz, delay)` from simulation code.

### 5.4 Change blast strength

- **City-killer:** `WAVE_R` (680 m) and `WAVE_T` (9.5 s) in `src/sim/ships.js`. The same numbers go to units and to the picture, so change the constants, not one call. The damage zones scale with the radius. For more destruction at the same radius, raise 0.34 and 0.7 in `_waveHit`. The `strength` argument also scales this.
- **Weapons and crashes:** the numbers are in the `explode` and `boom` calls in `src/sim/air.js`, `units.js`, `ground.js` and `ships.js`. Currently a jet crash uses radius 11 and damage 320, a big bomb 12 and 330, a missile 6 and 150.
- `chip()` in `src/sim/units.js` limits small building damage to 10 calls per tick and radius 12. If a new weapon seems to do nothing to buildings, look there first.
- Rule of thumb: a cell has 52 to 165 hit points, and damage falls to zero at the radius. A radius under 7 m affects one or two cells per direction.

### 5.5 Add interior detail

What shows through a hole is made in the `// ---- wounds ----` block of `meshBuilding`.

1. Add geometry inside the `if (!lod)` parts, so it exists only for near buildings.
2. Place it with `F(s, o, h)`: `s` along the opening 0 to 1, `o` outwards (negative is inside), `h` height in the cell 0 to 1. The two visual floors are at 0 and 0.5. `F` follows bent shapes automatically.
3. Take randomness from `h3(...)`, never `Math.random`: a building is remeshed after every hit, and its furniture would jump.
4. Use an existing `KIND`, such as `STUFF`, or one of the four free numbers 28 to 31. A new kind needs a branch in `surface`.
5. Mind the cost: one dead cell in a 4 x 8 x 5 office already raises its walls from 11 to 198 quads.

### 5.6 Adjust for a slower phone

Try in this order, and measure each step:

1. `core` and `tall`: fewer real meshes, less streaming work. This is the biggest lever on the big maps.
2. `mid` and `near`: fewer triangles near the camera.
3. `quality.debris` and the counts in `cellFx`: cheaper battles.
4. `rub` and `lod0`: cheaper wrecks.
5. `ms` and `up`: shorter frames, but collapses start later.
6. `FLAT` and `THIN`: fewer far triangles.

Do not lower `mem` much. When memory runs out, detail drops first, and then pages are allocated over the limit anyway (`pool.over` counts them).

### 5.7 Later: on-foot play

Nothing here exists yet. This is what the current design offers.

**Collision.** The simulation has the answers: `blocked`, `solidAt`, `walkHeight` and `raycast`. For a responsive player on the main thread, use the renderer's copy: `st`, `off`, `by`, `rub` and the building arrays are enough to write the same functions there. Points to watch:

- Find nearby buildings with a small grid; do not loop over 40,000. `Destruct.at` shows the bucket and tile method.
- Collide with the *visible* wall. It is inset by `opt.sx` and `opt.sz` (up to about 2 m on houses), and bent on round, tapered and twisted buildings.
- Use `by[b]`, not `B.y[b]`, for heights. They differ by up to 2.5 m.
- Porches, awnings, stairs and rubble pieces are decoration with no collision data. The rubble *mound* does have a height (`rub.at`).
- Falling blocks exist only in the shader. For danger zones use `crush`.

**Enterable buildings.** Suggested approach:

1. Allow it for selected styles or marked buildings only.
2. Give the entered building its own mesh with real floors every 3.5 m, inner walls, stairs and window openings. Generate it from the seed, per cell, so that a destroyed cell removes its room.
3. Build it as another resumable generator, and keep it in a separate page, so that the shared budget is not affected.
4. The facade shader paints windows on closed walls. Openings need real holes, so the walls of that building must be cut into quads around them.
5. Navigation treats buildings as blocked. Soldiers inside would need their own small graph per building.

## 6. Invariants and traps

**Must stay true**

- Massing is deterministic. Never use `Math.random`, dates or iteration-order tricks in `massing.js`. Changing an existing style changes the classic city, too.
- Every cell removed in the simulation must be covered by exactly one event. `_doCollapse` and `vaporise` clear cells directly because `COLLAPSE` and `BUILDING_GONE` cover them.
- `depositCell` and `depositStrip` are called with the same inputs on both sides. If only one side changes, soldiers float above the rubble or sink into it.
- One mesher job at a time. `SEED` and `HM` in `mesher.js` are shared.
- Building ids are Uint16 with 65,535 reserved. The limit is 65,534 buildings.
- Big maps are not powers of two. Use `% MASK_N` and `/ MASK_N`, never masks or shifts.

**Fails silently**

- `hm.top` is `null` on metro and mega. Always use `topAt`.
- `op(b)` and `shp(b)` return a cached object on the big maps, which is replaced when another building is asked. Read what you need before the next call.
- `this.hit` is overwritten by the next `raycast`.
- Postponed explosions are kept in `defer` only up to about 440. Any more in a single overloaded tick are dropped.
- Kind values above 31 collide with the flag bits. In the far view bit 6 means "flat roof with a shaded fold", so the surface code masks with 63.
- A building that has been hit or converted once stays in the dynamic pool for the rest of the battle. It does not return to the sector mesh.
- `ctx.camera` must be valid before construction on the big maps: the first sectors are chosen by its position.
- **Tests run on the default map, which is mega, unless `SKY_MAP` is set.** The mega generator is slow, and a test may look like it hangs. Set `SKY_MAP=classic`.

**Bugs already hit, and their causes**

- *Hitch of 5 to 40 ms at the first collapse:* cold code, not heavy work. Fixed by the rehearsals on both sides.
- *Stutter when a big building was hit:* the mesh was built in one go. Fixed by generators and the upload queue.
- *Buildings flickering during rebuilds:* the old mesh was removed before the new one was on the GPU. Fixed by the generation bit.
- *Collapses shown seconds late on busy frames:* the scheduler's slice was too small. `late()` now lets overdue collapses exceed it.
- *Damaged gable roofs turning into rows of tiny gables:* each roof fragment got its own ridge. Fixed by `tornRoof`. The original styles (ids below 16) still use the old way, so that classic does not change.
- *Suburban houses looking like towers:* a house two cells tall is 14 m. Detached houses must have `ny` = 1. `homeOf` then lowers the eaves.
- *Debris always at full cost:* a plain ring buffer draws the whole pool while one chunk lives. `Ring` alone did not help in heavy fighting; not spawning invisible chunks did.
- *`b_styles` page hanging:* a style without sizes in `SZ` never finishes loading. Styles 1, 3, 5, 6, 7, 8, 10 and 12 to 15 have none.
- *Wrong performance conclusions:* single timings on a shared machine are mostly noise. `b_spike.mjs` repeats the same battle four times and keeps the minimum per call.

**Tried and rejected**

- One draw call per building: far too many calls.
- Raising the slice permanently for smoother collapses: it caused frame spikes elsewhere.
- Dropping the back faces of debris chunks: the chunks are jagged, so holes would show. Reasoned, not tested.
- Reordering tall and removable houses per sector instead of globally: it would break up the far draw calls. Reasoned, not tested.

## 7. Performance
**Drawing in pieces (release 4, `cull.js`).** Buildings are sorted in Z-order inside each sector (after the `thin` flags are set), so neighbours are neighbours in every buffer.
- Static pages keep a box per run of about 320 quads (`Page.chunks`). `onBeforeRender` picks the runs inside the frustum of whatever camera draws, colour or shadow: the first is the draw range, the rest follow in `onAfterRender` with raw GL (one multi-draw where available). Pages from the pool are drawn whole.
- `caster.js` keeps boxes for pieces of about 64 buildings' boxes. The far city is one mesh whose instance count is 0: three.js sets the state, then `Runs` draws each run by moving the attribute pointers. The shadow meshes per sector do the same.
- Both callbacks must fire with the pass's own camera, and nothing may change GL state between them. Raw draws are added to `renderer.info`.
- Static pages hold fewer than 16,384 quads because of 16-bit indices (65,535 means primitive restart).


Budgets: a `Destruct` tick at or below 5 ms typical, and `TIER` for the renderer. On a medium phone the whole frame should stay under 1.8 million triangles, shadows included.

Measured in node or a software-rendered browser on a shared four-core machine, **not on a phone**. Treat times as rough. Counts and sizes are reliable for the city version at the time; the generated city has changed since some of these runs.

| What | Value | Condition |
|---|---|---|
| `Destruct` constructor | 0.65 to 0.9 s classic, about 1.6 s metro, 1.7 to 2.0 s mega | wall time, warm-up included |
| `Destruct` arrays | 24 MB metro, 42 MB mega | |
| Renderer constructor | about 1.0 s classic, 1.3 s mega | CPU time, med |
| 30 explosions per tick for 200 ticks | mean 2.05 ms, max 22 ms | classic, `b_destruct` |
| Wave tick | mean 0.13 ms, max 0.44 ms | classic, `b_spike`, minimum of four runs |
| Same wave, single run | mean 0.94 ms, max 31 ms | classic, `b_destruct`, noise included |
| `raycast` / `blocked` | about 3.8 us / 0.2 us | classic |
| Structures during the wave | up to 47 draws, 0.75M triangles, 32 MB | classic, med |
| Same | up to 57 draws, 26 MB | mega, med |

Far view on mega, med quality, triangles of `structfar`:

| Camera distance | Before facing-only boxes | Now |
|---|---|---|
| 1.8 km | 250k | 106k |
| 2.5 km | 264k | 119k |
| 5 km | 497k | 183k |
| 9 km | 687k | 247k |

Where the time goes: meshing of damaged buildings dominates `update`, and the largest cost per building is the opened interior at detail 0. In the simulation it is support checks of large buildings.

Not yet tried: meshing in a worker; reduced shadow boxes (casting only the sides that face the sun); merging buildings with the same simple shape into instances near the camera; clustering whole blocks beyond 9 km.

## 8. Testing

Run from the repository root, with `SKY_MAP=classic` unless a big map is the point.

| Command | Purpose and good result |
|---|---|
| `SKY_MAP=classic node test/b_destruct.mjs` | simulation benchmark. The intact self-check must say `dead 0 collapses 0`, and the wave `dropped 0` |
| `SKY_MAP=metro node test/b_m.mjs` | constructor time, memory and self-check. Must end with `selfcheck 0 0` |
| `SKY_MAP=classic node test/b_perf.mjs med wave` | renderer without a GPU. Must say `cell mismatches 0` |
| `MS=.8 SKY_MAP=classic node test/b_perf.mjs med wave` | the same with a small frame slice, like a slow phone |
| `SKY_MAP=classic node test/b_spike.mjs med towers` | real spikes, noise removed. Modes: `wave`, `towers`, `one` |
| `SKY_MAP=classic node test/b_heavy.mjs` | a huge unit walking through downtown. `mismatch 0` |
| `bash test/b_s.sh name 1 "map=metro&st=25,16&n=6&d=95"` | screenshot of styles in a row. Add `&hit=1&r=9` for damage, `&fob=1` for a base |
| `bash test/b_t.sh name 6 "map=classic&pick=TOWER_GLASS,0,20&s=topple&d=300"` | screenshot of a scripted scene. `s`: `corner`, `hits`, `topple`, `pancake`, `tilt`, `random`, `wave` |
| `python3 test/b_sheet.py shots/sheet.png a-1.png b-1.png` | put screenshots side by side. Needs Pillow |

Images are written to `shots/`. The second argument of the screenshot scripts is the time in seconds, or several times separated by commas.

**Regression against an earlier version.** Copy the whole source folder before changing anything, because the modules import `../shared`:

```
cp -r src /tmp/base-src
# ... make changes ...
SKY_MAP=classic node test/b_reg.mjs  /tmp/base-src/structures/destruct.js   # expects IDENTICAL
SKY_MAP=classic node test/b_same.mjs /tmp/base-src/structures               # expects "different 0"
```

`b_reg` compares simulation events and queries. `b_same` compares meshes, intact and damaged. Differences are expected if you meant to change classic; otherwise they are a bug.

Expected and harmless:

- `falling left` can be 1 to 5 at the end of `b_perf`. Those blocks finish a few seconds later.
- `b_perf` still counts 14 triangles per far box, although 6 or 9 are drawn, so its triangle numbers on the big maps are too high.
- `b_perf` ends with a list of long "uninterruptible steps". Most are noise; check with `b_spike`.

## 9. Known gaps

- Nothing in this document was measured on a phone.
- On very busy frames a collapse can still start about a second late.
- The mega constructor is above its 1.5 s target.
- Near the city-killer all debris chunks are alive, so debris is at full cost for that moment.
- The far-view transitions (flat roofs, thinned houses) were checked in still images at 1.8, 2.5, 5 and 9 km, not in motion.
- Fires do not damage structures, and buildings do not weaken over time.
- Collision and ray casts use the straight cell grid, not the bent outline or the decorations.
- The comment for `COLLAPSE` in `src/shared/const.js` does not mention the seventh field (storey of the cut), which the renderer uses.
- Damaged gas stations and damaged bases have not been reviewed closely by eye.

## Quick fall: when thousands come down at once
Meshing a collapse (falling blocks, then rubble) takes 0.1 to 1 ms per building. When more than 30 wait or the building is over 1,100 m away, `StructureRenderer.quick` writes a negative start time into dyn texel 2 of that building (x direction, z = -(start + 1), w = mode x 1000 + height of the cut) and the vertex shader moves the mesh that is already there: 1 crumbles, 2 topples, 3 swept away by a blast. It ends as a low layer of tilted slabs until the queue delivers the rubble mesh, whose flip overwrites the texel. No falling blocks are meshed in that case. On the big maps the far box of the building is hidden at once. More than 160 texel updates in a frame become one upload of the whole texture. Tests: `test/dis_lag.mjs` (queue against simulation), `test/dis_fall.mjs` (close pictures while the front passes).
