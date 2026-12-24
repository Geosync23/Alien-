# Countryside

The countryside is everything around the built-up area on the two big maps (`metro` and `mega`): fields, hedges, woods, farms, villages, streams, ponds, a reservoir with a dam, a quarry, wind turbines and pylons. It exists so that the city tapers off into open land instead of ending at a square edge. A pure planning step lays it out once, inside the city generator. A ground shader paints it from one compact texture. A renderer adds the 3D pieces near the camera and handles their destruction. The classic map has no countryside, and `city.rural` is missing there.

## 1. Files

All in `src/city/rural/`.

| File | Responsibility | Main exports |
|---|---|---|
| `index.js` | Interface comment. Partly out of date, see section 9 | re-exports `RuralRenderer` |
| `kinds.js` | Constants and raster storage. Pure, no THREE | `RK`, `LOOK_RURAL`, `RN_CELL`, `EDGE`, `TT`, `IT`, `PSTRIDE`, `packRural`, `unpackRural`, `Cells` |
| `plan.js` | Lays out the country. Pure and deterministic, runs in Node or a worker | `ruralPlan`, `pack` |
| `look.js` | Builds the parcel texture; GLSL for the ground look | `ruralUniforms`, `RURAL_AT_GLSL`, `RURAL_GLSL`, `PROWS`, `once` |
| `geo.js` | Low-poly models: hedges, fence, trees, field items, pylons, turbine, crop patches | `hedgeNear`, `hedgeFar`, `fence`, `treeGeo`, `ITEMS`, `WIRES`, `pylon`, `pylonFar`, `HUB`, `turbine`, `cropGrain`, `cropCorn`, `cropVine`, `cropLavender` |
| `render.js` | Draws, culls and damages everything that is not ground or a building | `RuralRenderer` |

Tests: `test/i_plan.mjs`, `test/i_synth.js`, `test/i_rural.js`, `test/i_mem.mjs` (section 8).

## 2. How it works

### Conventions

- Metres. `x` and `z` are horizontal, `y` is up. The map runs from `-HALF` to `HALF` on both axes.
- A yaw `a` points along `(sin a, cos a)`. A local offset `(a, b)` becomes `x + a*cos + b*sin, z - a*sin + b*cos`.
- The front door of a building is on its local `+z` side.
- `n = WORLD / 8`: 1152 cells for metro, 1664 for mega. **Neither is a power of two.**
- Urbanity is 0 to 1: 1 is dense, about 0.35 is suburb, about 0.1 is the fringe, 0 is deep country.

### Data flow

1. The city generator builds streets, buildings and the 4 m masks. It then calls `ruralPlan(city, R, { free, urban, wd })`.
2. The plan edits `terrain.h`, `mask.kind` and `look` on free land, sets `city.rural`, and returns farm and village buildings, farm tracks, ordinary props and named places.
3. The generator tests the buildings for overlap (`fits`), appends the ones that pass, and continues with quays, props and objectives.
4. The whole city is normally loaded from a baked file (`assets/city-<map>-7.bin`), so players do not run the plan.
5. On the main thread, `ruralUniforms(city)` turns the parcel raster into a texture. The ground shader paints wherever the look id is 11.
6. `RuralRenderer` draws the 3D pieces.

### Plan stages (`ruralPlan`, in order)

The names in brackets are the timing keys in `city.rural.stats`. They are cumulative milliseconds.

1. **Rasters** (`raster`): free land at 8 m with a summed-area table (`freeIn` answers "how many free cells in this box" at once), and urbanity at 32 m.
2. **Road chains and parcels** (`split`):
   - Country roads are followed into chains and simplified to straight pieces with a 9 m tolerance.
   - Jittered seed points make convex Voronoi "parishes". Their count follows the map size.
   - Each parish is split recursively: first by road pieces that cross it, then across its longest side with a random offset and angle, until it reaches a target area. This is why fields follow lanes and never form a grid.
   - The target is about 62,000 m² in open country, 21,000 m² in small-field regions (a noise field) and 13,000 m² near town.
3. **Rasterise and choose crops**:
   - Parcel ids are written to the 8 m raster.
   - Land steeper than 0.2 becomes pasture, meadow or wood.
   - Above urbanity 0.1, parcels under 45,000 m² become fringe uses: allotments, sports, building sites, retail, greenhouses.
   - Everything else draws a crop from fixed probabilities, with vineyards in noise regions on slopes and pasture or marsh near water.
4. **Special sites** (`sites`): reservoir with dam, quarry, golf course and solar farms. `pick` scores random points and keeps the best one. On mega it tries twice as many.
5. **Buildings** (`buildings`): villages at country crossroads with houses along the lanes and a church; then farmsteads beside lanes with a farmhouse, barns and silos on a levelled yard.
6. **Streams and ponds**: streams walk downhill from a random start with some meander. They end at a river, another stream, the town or a hollow. A hollow may get a pond. Strips along rivers become meadow.
7. **Borders** (`hedges`): each parcel side becomes a hedge, fence, tree line, track or nothing. The choice hashes both parcel ids, so both sides agree.
8. **Woods** (`woods`): a 16 m noise field, raised on slopes, heights and near the map rim. The threshold is a quantile, so a fixed share is woodland whatever the relief. The result is an 8 m canopy raster, then individual trees.
9. **Things in fields**: orchard trees, bales, cattle, solar panels, greenhouses, sheds, tents, diggers, parked cars, then stream-side trees and avenues.
10. **Wind farm and pylons**: turbines on high open ground, and three pylon lines defined as fractions of `HALF`.
11. **Output** (`total`): masks, packed raster and typed arrays.

**Stamped shapes.** Yards, gardens, quarries, ponds, lakes and streams are written over the parcels by `stamp` or `put1` from a signed distance (negative inside). They get their own parcel ids.

**Border cells.** An 8 m cell that a parcel line crosses stores the straight line itself: its direction, its distance and the two parcels. The shader therefore draws razor-sharp borders from an 8 m raster.

### Ground shader (`look.js`)

`uRur` is a single `R32UI` texture of width `n`, read with `texelFetch`:

| Rows | Content |
|---|---|
| `0 .. n-1` | Parcel raster, unpacked 32-bit form (section 3) |
| next 58 (`PROWS`) | Parcel table, 8 floats each, stored as raw bits |
| the rest | Border table, 2 texels per entry |

- `rurAt(p)` returns the parcel id, distance to the border, border kind and wood.
- `ruralLook(p, fw)` returns albedo and roughness and sets `gCls` (the class that chooses the detail texture). `fw` is the pixel footprint in metres. Every pattern must converge to its mean as `fw` grows; `rRow` does this for rows. It uses no derivatives, because the far bake calls it too.
- `ruralFar(p, fw)` paints similar country without any raster, for the backdrop beyond the map edge.

### Renderer (`render.js`)

Every material name starts with `r-`. Instances sit in compact master arrays. When the camera moves, the visible ones are copied into dynamic buffers (`Layer`).

A rebuild has five tasks: trees; hedges with towers, wires and water; canopy; items; crops. The first call of `update` runs all five. Later, one to five tasks run per frame, for up to 60% of `ctx.slice` milliseconds, and always at least one.

Distances below are multiplied by `lk` = quality factor (`k0`, 0.72 at med) × triangle governor (`gov`) × the square root of the frame-rate governor (`env.lod.particles`), unless noted.

| Piece | Near version | Far version and limit |
|---|---|---|
| Trees | full model to 75 m, middle model to 230 m | single blob or cone: open trees to 2100 m, wood trees thinned out by 950 m |
| Woods | trees plus canopy | canopy mesh over the raster in 64 m patches: 8×8 grid to 900 m, 4×4 to a fixed 2600 m, then 2×2 |
| Hedges and fences | detailed hedge to 60 m | simple tube to 1000 m; fences to 260 m; beyond that only the painted line |
| Crops | 3D patches around the camera: grain 42 m, corn 72 m, vines 170 m, lavender 110 m, each times `ck` (0.8 at med) | painted rows only |
| Items | one model each | own limit in `ITEMS` |
| Pylons | full model to 420 m × `k0` × `gov` | crossed flat lattice (`pylonFar`) to 4000 m; beyond that only when the camera is not more than 60 m above the middle of the tower; nothing past 9000 m |
| Turbines | one model | nothing past 9000 m |
| Wires | camera-facing ribbons, faded when thinner than a pixel | 3200 m |
| Streams, ponds | one mesh | 9000 m |

**Culling.** Trees, hedges and items are sorted into 192 m chunks and tested by chunk. Towers and canopy patches are tested one by one. Wires and water are static meshes whose index buffer is rewritten with only the parts in view (`_ranges`, `_see`).

**Triangle governor** (`_govern`). After each full rebuild the visible `r-` triangles are counted. Over budget, `gov` shrinks and a new rebuild follows at once. Under 70% of the budget it grows back slowly. A camera jump can therefore exceed the budget for a few frames.

**Shadows.** Rural pieces cast only into the near cascade.

### Damage

A 960×960 raster on mega (768×768 on metro), about 12–14 m per cell, holds R = how flattened, G = fall direction, B = how charred. Every vertex shader samples it at the instance position.

| Flattened value (plus or minus a random part per instance) | Effect |
|---|---|
| over 0.15 | crops disappear |
| over 0.42 | hedges, fences and items disappear; trees lie down |
| over 0.78 | trees disappear |

Pylons and turbines keep a time of fall instead (0 = standing). The shader animates the fall from it, and wires next to a fallen pylon drop to the ground. Farm and village buildings are ordinary city buildings, destroyed by the structure system.

## 3. Interfaces

### Plan

`ruralPlan(city, R, { free, urban, wd })`

- `R()` returns 0..1. `free(x, z)` is true where the plan may build. `urban(x, z)` is urbanity. `wd(x, z)` is the distance to water, positive on land.
- **Needs on `city`:** `seed`, `terrain`, `mask.kind` with roads, sidewalks, decks, water and buildings final, `look`, `roads`, `baseSites`.
- **Must run** after streets and building masks, and before props and the final building arrays.
- **Writes:** `terrain.h` on free land (never under or next to roads); `mask.kind` (`PARK` open, `HILL` under trees, `LOT` yards and retail, `WATER` in ponds and the reservoir); `look = 11`; `city.rural`.
- **Returns** `{ buildings, paths, props, objectives, stats }`:
  - `buildings`: `{ x, z, y, rot, nx, ny, nz, style, seed }`, sizes in building cells
  - `paths`: flat, stride 6: `x0, z0, x1, z1, halfWidth, kind`
  - `props`: `{ type, x, z, rot, scale, seed }`
  - `objectives`: `{ x, z, name, w }`

### `city.rural`

| Field | Format |
|---|---|
| `n`, `cell` | raster size; 8 |
| `idx`, `canLen`, `canVal` | parcel raster, packed (below) |
| `edges` | `Uint16` × 4: parcel A; parcel B (13 bits) with the `EDGE` kind in the top 3 bits; angle of the line's normal × 65536 / 2π; distance from the cell centre × 4096 |
| `parcels` | `Float32` × 8 (`PSTRIDE`): kind, row angle, seed, tint, centre x, centre z, half length, group. Entry 0 is unused |
| `trees` | `Uint16` × 4: x, z, `type << 13 \| wood << 12 \| seed`, scale × 16384 |
| `hedges` | `Uint16` × 4: x, z, yaw, `EDGE kind << 12 \| seed`. Includes fences |
| `items` | `Float32` × 5: type, x, z, yaw, scale |
| `turbines` | `Float32` × 4: x, z, yaw, scale. The renderer currently uses only x and z |
| `pylons` | `Float32` × 4: x, z, yaw, 1 if wired to the previous one |
| `streams` | array of `Float32` polylines: x, z |
| `waters` | `{ x, z, y, yaw, poly, dam }`; `dam` is null for ponds |
| `villages`, `farms`, `quarry`, `stats` | positions; plan timings and counts |

16-bit positions decode as `v / 65535 * WORLD - HALF`, about 0.2 m on mega.

### The parcel raster has three forms

| Form | Where | Layout |
|---|---|---|
| Packed | plan output, baked files | `Uint16`: `0x8000` = border cell, otherwise the parcel id. Border entries are implied: the k-th border cell in scan order owns `edges[k]`. Canopy (0–127) is run-length coded in `canLen` / `canVal` |
| Unpacked | GPU texture | `Uint32`: bit 31 border, bits 24–30 canopy, bits 0–23 parcel id or border entry |
| `Cells` | main thread, `city.rural.cells` | 16×16 tiles, only where there is countryside: bit 15 border, bit 14 canopy, low 14 bits parcel id. `at(i, j)` gives the cell, `border(i, j)` the entry index |

`unpackRural` also accepts a raster that is already `Uint32`, which older baked files used.

**Freed on the main thread.** `ruralUniforms` sets `idx`, `canLen` and `canVal` to null. The renderer's constructor does the same with `wood` and `items`. `once(texture)` drops a texture's pixel data after its upload; this relies on the page reloading after a lost graphics context. `trees`, `hedges`, `edges` and `parcels` stay. So `ruralUniforms` and `RuralRenderer` can each run only once per city object.

### Ground and renderer

- `Object.assign(ground.u, ruralUniforms(city))`, before the first ground draw.
- `RURAL_GLSL` needs the noise functions, `ln`, `lookCol` and `gCls` in scope. The backdrop material supplies small stand-ins.
- `new RuralRenderer(ctx, city, ground, props)`, after the ground. It reads `ground.u.uH`; `props` is unused.
- `.onEvents(ev, n)`, `.update(dt, camera)`. The city renderer queues events and passes most of them one at a time, up to a few frames late. Blast waves pass at once.

| Event | Effect |
|---|---|
| `EXPLOSION` (size 3 or more) | marks ground near the burst, fells towers in reach |
| `CRATER` | marks fully, fells towers |
| `BLASTWAVE` | expanding ring that flattens and chars, fells towers |
| `ORBITAL` | marks fully |

The countryside emits no events. A falling tower calls `ctx.fx` for dust and fire and `env.addLight` for sparks.

### Other readers

- Landmark placement reads `rural.trees`, `hedges`, `quarry` and `waters` to find clear ground. The generator then removes rural trees that stand under landmarks.
- Street props are rare on look 11: 5,184 of 655,053 props in the mega file. They are vehicles and containers, partly placed by the plan itself, and poles and trees beside lanes. Field vegetation is never a prop.

## 4. Tuning knobs

Knobs marked **P** change the plan: they need a re-bake (section 5) before players see them.

| What | Where | Now | Notes |
|---|---|---|---|
| Field size **P** | `target` in `plan.js` | 62000 / 21000 / 13000 m² | Smaller means more parcels. Stay under 8191 ids |
| Crop mix **P** | crop chain in `plan.js` | wheat 27%, stubble 10%, plough 11%, corn 10%, rape 6%, green 11%, pasture 13%, lavender 2.5%, orchard 3.5%, meadow 2.5%, wood 3.5% | Cumulative thresholds, in that order |
| Round and striped fields **P** | same line | 8%, 15% | Only on large parcels. At 11% and 30% they dominated the view |
| Share of woodland **P** | quantile `.79` in the woods stage | about a fifth | Lower means more woods. More woods cost triangles |
| Wood tree spacing **P** | `sp` | 7.4 m, wider above 17 km² of woods | Bounds the size of `trees` |
| Villages **P** | `villages.length` limit, minimum gap 1050 m | 13 metro, 22 mega | Add names to `NM` as well |
| Farms **P** | `farms.length` limit, gap 340 m | 80, 130 | |
| Rural buildings **P** | limit in `put` | 1480, 2200 | The whole map must stay under 65535 |
| Streams, ponds **P** | `want`, `ponds` | 18 and 5, 34 and 9 | |
| Turbines **P** | `turb.length >= 64` | 16 turbines (4 numbers each) | |
| Triangle budget | `budget` in the renderer constructor | low 130k, med 235k, high 420k, ultra 700k | Excludes shadow passes |
| View distance | `k0` | .5, .72, 1, 1.25 | |
| Tree distances | `_trees`: `d1`–`d4` | 75, 230, 950, 2100 m | `d2` matters most for cost. Keep `uShellNear` (200 × `lk`) in step, or a gap or overlap appears between trees and canopy |
| Canopy detail | `_shells`: `near`, 2600 | 900 × `lk`, 2600 m | |
| Crop distances and heights | `_crops` | see section 2 | |
| Blast strength | `_wave` | flattened capped at .66 outside the inner 10% | Above .78 woods vanish instead of falling |
| Colours, rows | `ruralLook`, one branch per kind | | No re-bake needed |

## 5. How to extend

### Re-bake after any plan change

1. Generate: `SKY_MAP=mega node tools/bake.mjs 7`. This writes `dist/city-mega-7.bin` and verifies the round trip.
2. Copy that file to `assets/`.
3. Refresh stored landmark positions: `SKY_MAP=mega node src/landmarks/bake.mjs 7`. Stored positions carry a stamp of the city; when it no longer matches they are recomputed at load.
4. Repeat with `SKY_MAP=metro` if metro should change too.

The plan draws from one shared random stream. **Any extra `R()` call moves everything after it, including the city's own later steps.** For a decision that must not disturb the rest, use `hash2i(id, salt)`.

### Add a crop or field kind

1. Add an id to `RK` in `kinds.js`. Only append: ids are stored in baked files.
2. Give it a share in the crop chain, or assign it to chosen parcels as `SOLAR` does.
3. Add an `else if(K==...)` branch in `ruralLook`. Work in the row frame: `u` along the rows, `b` across, `bw` across with slight drift. Use `rRow(x, spacing, width, fw)` for lines. Set `gCls`.
4. Check `PASTY`, `open` and `urb` for the right borders, and `NOW` if no trees may grow there.
5. Optional 3D crop: add the kind to a `kinds` table in `_crops` as `[spacing across, spacing along, height]`. The spacing must match the painted rows and the size of the patch model. The colour branches in `lf` test `ki`, the kind number.
6. Optional objects: add a case to the `switch` in "things in fields", using `inPar(leaf, margin, stepAcross, stepAlong, jitter, callback)`.
7. Colour changes work with an existing baked file. New parcels need a re-bake.

### More woods or villages

- Woods: lower the `.79` quantile. For woods in one place, raise `F` there. Watch `woodKm2` and `trees` in the stats, then check triangles in a view inside a wood.
- Villages: raise the limit and add names to `NM`. If the count does not rise, crossroads are the limit: candidates need urbanity under 0.1, slope under 0.16, mostly free land within 160 m and 1050 m to the next village. Then relax the gap, or have the city generator add country lanes.

### Add a rural structure

- **A destructible building** (mill, chapel): push it through `put(style, x, z, rot, nx, nz, ny, gap)`. It needs a building style from the structure system. The simulation then handles it like any building.
- **A field object** (haystack, trough): add an id to `IT`, a model with `[builder, max distance]` to `ITEMS`, and place it with `item(...)`. Drawing, culling and damage then work without further code. Each new type costs one draw call when visible.
- **A tall single structure** that topples: follow the turbine. Keep a master array `{ a, n }` with x, z, yaw, time of fall; add a `Layer`; add it to the lists in `_towerSee`, `_hit` and `_wave`.
- **A large site** (airstrip, second quarry): use `pick` to find a place, `edT` to shape the terrain, `stamp` with a signed distance for its outline, then push to `sites` so that nothing else lands on it, and to `objectives` for a name on the map.

### Change where the countryside starts

This is decided by the city, not by the plan:

- `FALL` in `src/city/metro_shape.js` maps distance from downtown to urbanity. Move its outer entries to grow or shrink the city.
- `EDGE` (0.23) in the same file is the urbanity where streets give way to country.
- `release` in the same file frees some blocks above `EDGE` for fields, over a band of 0.24, so that the edge is ragged.
- The generator marks land below `EDGE + .06` as `LOOK.WILD`. Only wild land more than 15 m from water, and outside military bases, is offered as `free`.
- Inside the plan, the `U(...)` thresholds decide how far allotments, golf and villages reach towards the town.

## 6. Invariants and traps

**Must stay true**

- Parcel ids must stay at or below 8191: a border entry has 13 bits for the second parcel. **The plan does not check this.** Mega uses 4432. The parcel table also has room for only 58 rows of the texture.
- `edges` must stay in scan order of the border cells. The packed raster and `Cells` depend on it.
- Do not renumber `RK`, `EDGE`, `TT` or `IT`; baked files contain them.
- The GLSL must work for map sizes that are not powers of two.
- One extra sampler on the ground material is the agreed limit; the material is close to the phone limit.
- Loop events to `n`, never to `ev.length`, and keep no references to event buffers.

**Bugs already hit**

| Symptom | Cause | Rule |
|---|---|---|
| A black pit at the end of a stream | The stream circled in a hollow and lowered the same terrain points again on every step | Lower each point once (`cut`), and end a stream that circles |
| A pond like a well in a slope | The water level is the lowest point of the rim | Reject rims that differ by more than 3.5 m |
| Woods covered nearly all hills on the real terrain | A fixed noise threshold tuned on test terrain | Use a quantile |
| Streams broke into glints from afar | The ribbon is finer than the distant ground mesh and fights it | The ribbon is pulled a little towards the camera |
| Streams glared white | Broad sun highlight on narrow water | Streams have roughness 0.62, lakes 0.06 |
| Streaks across foliage | 2D noise of a projected 3D position is constant along one direction | Pick the projection plane from the dominant normal axis |
| Woods became bare ground after a blast | The flattened value passed the "gone" threshold | Cap it outside the core |
| Everything damaged turned black | A fixed minimum char | Scale char with the damage |
| Pylons cost 64k triangles in every view, even downtown | One instanced mesh with culling switched off | Compact visible instances into `Layer`s |
| Shader does not compile after adding a variable | Names clash with the shared material's own names | Search the material before naming a variable |
| "Redefinition" errors in a test page | The city GLSL already includes `RURAL_GLSL` | Include it once |
| Measured triangles did not settle | The test set the camera and took too few frames for the governor | Step at least 25 updates before measuring |

**Tried and rejected**

- Alpha-discarded wires looked dashed. They are blended ribbons now.
- The street tree's far model looked like a lollipop across whole fields, so the countryside has its own (`roundFar`).
- Shortening the fine canopy range did not save triangles. The cost was in thousands of patches kilometres away, hence the third, coarser grid.

## 7. Performance

**Budgets:** up to 30 rural draw calls; 235k triangles at med for the governor (250k agreed); about 0.4 ms of CPU per frame. The plan's targets were 1.5 s for metro and 2.5 s for mega.

**Plan output in the current baked files**

| | Metro | Mega |
|---|---|---|
| Free land | 27 km² | 58 km² |
| Parcels | 2,128 | 4,432 |
| Border entries | 70,698 | 158,124 |
| Trees when planned | 120,708 | 268,565 |
| Hedge and fence pieces | 34,441 | 71,584 |
| Rural buildings planned | 635 | 1,312 |
| Plan time recorded in the file | 1.05 s | 1.46 s |

**Rendering** (software renderer on a shared four-core machine, med quality; no phone or real GPU was measured)

- 6 to 25 rural draw calls. Close-to-mid views settled at 148k–234k triangles.
- 0.1 to 0.5 ms per rebuild task (median), with single updates of 5 to 27 ms while the machine was overloaded. The canopy task is the slowest.
- Wood trees at the far detail level are the largest item, up to 187k triangles inside a wood.

**Main-thread memory** on mega: about 6 MB in `city.rural`, down from about 19 MB before the raster was freed. The damage raster adds 3.7 MB.

**Ideas not tried:** billboards for far trees; a two-byte damage raster; skipping canopy patches hidden behind hills; building the renderer in slices (its constructor runs in one block).

## 8. Testing

Screenshots go to `shots/`. City generation is slow, and with software rendering a run takes minutes.

| Command | Shows |
|---|---|
| `SKY_MAP=metro node test/i_plan.mjs out.ppm` | The plan on simple test terrain: timings, counts and a top-down map. About 1.2 s when the machine is idle |
| `SKY_MAP=mega node test/i_plan.mjs out.ppm real` | The same with the real generator |
| `node tools/shot.mjs test/i_rural.js shots/i_x --at 1,2 --q "map=metro&v=farm,130,0,0,.8,.4;wood,420,0,0,.8,.5"` | Rural pieces on test terrain |
| `node tools/shot.mjs test/a_city.js shots/i_y --at 1 --timeout 500 --q "map=mega&b=1&v=900,-3300,-4300,.8,.4"` | The real generator with buildings |
| `node test/e_cost.mjs "map=mega&quality=med" "edge:-3300,-600,900,2.2,.4"` | Triangles and draws per material in the real game |
| `node test/i_mem.mjs` | Main-thread buffers on mega, rural ones listed separately |

**`test/i_rural.js` views.** `v=` takes one view per `--at` entry, separated by semicolons: `spot,distance,offsetX,offsetZ,yaw,pitch`. Spots are `village`, `farm`, `wind`, `pylon`, `pond`, `stream`, `dam`, `quarry`, or a kind name in lower case such as `corn`. Without a spot, the numbers are `distance,x,z,yaw,pitch`.

**Damage.** Add `&ev=` with a JSON list of 12-number events. Positions are relative to the first view and heights to the ground. Example: `[[8,0,0,0,420,1.5,1,0,0,0,0,0]]` is a blast wave of 420 m over 1.5 s.

**A good result:** no straight grid; crisp field borders at every distance; no moiré in rows; no visible ring where trees turn into canopy; rural triangles at or under 235k once settled.

**Expected oddities:** `i_rural.js` shows plain boxes for buildings, hard map edges and very high total triangle counts, because its ground mesh is not optimised. Read its "rural tris" figure instead. A view placed inside a hill shows a dark band.

## 9. Known gaps

- There is no rural railway or airstrip.
- Round and striped fields have no 3D crops close to the camera.
- Golf, solar, allotment and greenhouse parcels were only checked from middle distance.
- Rural damage was checked on test terrain, not in a full battle. It was not re-checked after lookups moved to `Cells`.
- Wires and turbine blades look dashed from far away at low resolution.
- Woods and pylons beyond the near shadow cascade cast no shadow.
- Performance on a real phone is unmeasured.

**Small defects found while writing this document, not fixed**

- `place.js` reads `city.rural.sites`, which the plan never writes, so landmarks do not avoid farms, villages, golf or solar sites through that list. For `waters` it reads a radius `r` that does not exist and falls back to 120 m, although the reservoir reaches about 260 m.
- The parcel id limit of 8191 has no guard. Exceeding it would silently show wrong fields along borders.
- Trees under landmarks are removed, but hedges and field items there are not.
- The turbine yaw and scale in the plan are ignored by the renderer.
- Comments are out of date in `index.js` (building limits, memory, freed arrays) and above `ITEMS` in `geo.js` (it mentions a third field that does not exist). `EDGE.WALL` is never produced, and `uShellCam` is declared but unused.
