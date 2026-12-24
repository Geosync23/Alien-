# Landmarks and military bases
Landmarks are the unique, authored, code-built set pieces of the city: statue, Ferris wheel, cathedral, cooling towers, refinery and so on. Military bases are the army bases, air bases and field camps that reinforcements come from. Placement is a pure function of the city, so the simulation (worker) and the page (main thread) agree without exchanging messages. The models and their destruction exist only on the page. The simulation knows landmarks as solid footprints, spawn points and key sites. `LandmarkFall` gives it deterministic landmark damage (section 3, "Landmark damage in the simulation").

## 1. Files
All in `src/landmarks/` unless stated otherwise.

| File | Responsibility | Main exports |
|---|---|---|
| `place.js` | Pure placement for all maps, cached per city object | `placeLandmarks`, `computeLandmarks` (always computes), `stamp` |
| `placed.js` | **Generated.** Stored placement of the frozen cities (seed 7 of each map) | `PLACED` |
| `bake.mjs` | Node script that writes `placed.js` | none |
| `layout.js` | Pure layouts of the army base and the air base, in local metres | `armyLayout`, `airLayout`, `armySites`, `airSites` |
| `bases.js` | Pure base list and solid footprints | `militaryBases`, `baseSites`, `landmarkBlocks`, `blockedCells`, `armySolid`, `airSolid` |
| `sites.js` | Key sites of defense mode | `keySites` |
| `fall.js` | Pure landmark damage for the simulation, and the event-to-damage rules shared with `render.js` | `LandmarkFall`, `eventHits` |
| `kit.js` | Geometry kit: primitives, parts, detail tiers, deferred detail. Imports THREE | `Kit`, `MAT`, `F`, `C`, `MID`, `N`, `TAU`, `smin`, `capsule`, `ell` |
| `models.js` | Registry from kind to builder function | `MODELS` |
| `m_leisure.js` | wheel, funpier, fountain, media; shared helpers | builders, `burn`, `lampPost`, `stall`, `railing` |
| `m_civic.js` | statue, arch, clock, conservatory, observatory | builders |
| `m_industry.js` | refinery, power, site, cruise | builders |
| `m_field.js` | mast, dish, base (field camp), airfield (classic strip) | builders, `jet`, `heli` |
| `m_metro.js` | the 12 landmarks made for the big maps | builders |
| `m_base.js` | the seven sectors of the large army base and air base | builders, `cargoPlane` |
| `material.js` | One procedural material, plus the transparent glass material and the depth pass | `landmarkMaterials`, `PW` |
| `phys.js` | Quaternion helpers and the rigid-body step for broken pieces | `S`, `stepBody`, `qaxis`, `qmul`, `qrot`, `qirot` |
| `spray.js` | GPU sprites: fountain jets, steam, stack smoke, flames; one draw call | `Sprays` |
| `render.js` | `LandmarkRenderer`: lazy building, detail levels, damage, collapse, events | `LandmarkRenderer` |
| `test/h_land.js` | Screenshot test page | none |

`layout.js`, `place.js`, `placed.js`, `bases.js`, `sites.js` and `fall.js` must stay free of THREE and of the DOM, because the simulation worker imports them.

## 2. How it works
### Conventions
Metres, Y up. Local to world: `X = x + lx*cos(yaw) + lz*sin(yaw)`, `Z = z - lx*sin(yaw) + lz*cos(yaw)`. A yaw of 0 faces +Z. A builder works in local coordinates whose origin is the site at `site.y`; `env.gh(x, z)` gives the ground height relative to that.

### Catalogue
Coordinates are the stored seed 7 positions of an earlier bake, rounded: use them as orientation only. `placed.js` is the authority. Capital has the same set as mega, at shorter distances. A dash means absent.

| Kind | What it is | classic | metro | mega | Rule in `place.js` |
|---|---|---|---|---|---|
| wheel | Ferris wheel on the pier | 780,1665 | same | same | reserved `pier` spot |
| funpier | amusement pier with coaster | -1330,1630 | same | same | scans the beach westward for a stretch with open water |
| statue | harbour statue on a star fort | -250,1580 | same | same | fixed candidates, needs a disc of water |
| cruise | docked liner | 1606,1600 | same | same | fixed point, needs water and no dock crane nearby |
| arch | triumphal arch on the capitol axis | -906,-62 | same | same, plus 3 | closest open spot on the axis |
| conservatory | glass-domed greenhouse | -18,-798 | same | same | open ground in the central park |
| mast, dish, observatory | hill complex | -1540,-1502; -1437,-1436; -1590,-1478 | same | same, plus 4 masts and 3 observatories | open ground near the hilltop |
| media | square with animated screens | 73,-582 | 26,-381 | 1730,175, plus 3 | best plaza near downtown |
| fountain | fountain plaza | -574,-195 | -97,-1335; 3248,1849 | -195,-2365, plus 4 | best large plaza |
| clock | clock tower | -752,787 | -135,767 | -1128,390, plus 6 | plaza near (-650,300) |
| site | tower crane and building shell | 514,-347 | 1731,367; -163,-2338 | 2625,126; 17,-2913; -3912,370, plus 3 | plaza; crane jib shortened to miss tall neighbours |
| refinery | refinery with chain explosions | 1340,1136 | 4056,3176 | - | classic: largest dock spot; big maps: bare rural ground |
| power | small power plant | 1610,1252 | 1431,1195 | 1344,1108 | second largest dock spot |
| base | field camp | -1778,602 | - | 7 camps | classic: Fallow Common; mega: see bases below |
| airfield | short strip | 1760,-1330 | - | - | classic only, Northgate Fields |
| shipyard | hull on a slip under a gantry crane | - | 1206,1021 | 1804,1208 | largest dock spot |
| obelisk | obelisk, pool and colonnade | - | -223,-3001 | -323,-3021, plus 2 | table `T` |
| cathedral | twin-spired cathedral | - | -2346,-124 | -2161,-62 | table `T` |
| themepark | coaster with a running train, castle, drop tower, carousel | - | 3371,2084 | 3401,2134 | table `T`, shrinks to 70% if needed |
| pagoda | seven-tier pagoda | - | 412,-2243 | 402,-2188, plus 2 | table `T` |
| ring | standing ring sculpture | - | 3496,235 | 3592,37, plus 3 | table `T` |
| tvtower | TV tower with a pod, about 270 m | - | 1,-2898 | -510,-3349 | table `T` |
| opera | concert hall with shell roofs | - | 1460,259 | 1389,310 | table `T` |
| raceway | banked oval with grandstands | - | 3016,-4382 | - | table `T`, bare rural ground |
| coolers | cooling towers, boiler house, stack | - | 4470,848 | 4950,224 | table `T`, bare rural ground |
| castle | hill castle | - | -4176,-3992 | -4208,-3528 | highest open point in the north-western hills |
| lighthouse | lighthouse on a rock | - | 2560,3000 | same | fixed candidates, needs a disc of water |
| army_wall, army_motor, army_hq, army_log | sectors of an army base | - | 3 bases | 5 bases | derived from `city.baseSites` |
| air_strip, air_west, air_east | sectors of an air base | - | 1 base | 2 bases | derived from `city.baseSites` |

If no room is found, a landmark is silently left out. Since the bake of 24 December 2026 every kind is present on all big maps.

### Placement
`placeLandmarks(city)` returns the cached list, else the stored list when the stamp matches, else `computeLandmarks(city)`. Computing works like this:

1. Every mask cell that is not LOT, PARK, PLAZA or HILL is bad, and so are strips under elevated roads and rails. A two-pass distance transform then gives the open radius anywhere (`clearR`). Cells are 4 m on classic and 8 m on the big maps.
2. On the big maps, base sites, the quarry and rural waters are reserved in `used` first.
3. Classic landmarks are placed by fixed rules around known coordinates.
4. `metroSet` (metro and mega) goes through table `T`: `[kind, x, z, clear radius, search reach, yaw or null, options]`. A null yaw means "face the closest street". Normal entries first look for a plaza or park in `city.spots`, then for open ground (`near`). Entries with `wild: 1` look for ground with few rural trees and hedges, accepting more in steps (0, 5, 14, 40, any).
5. On mega only, field camps are added near named places farther than 2300 m from any base (up to 9). Then minor landmarks from `MINOR` go to parks and plazas beyond 3200 m that have no landmark within 850 m (up to 34).
6. Base sectors are appended from `city.baseSites` by `sectors`.

The city generator for the big maps also calls `computeLandmarks` and `landmarkBlocks`, to remove props and rural trees from landmark footprints.

### Stored placement
`placed.js` maps `<map>-<seed>` to `{stamp, list}`. The stamp is the counts of buildings, props, road edges, spots and base sites. If it does not match, placement is computed instead. This is safe but costs time in both threads. Base sectors are not stored; they are derived.

### Bases
`layout.js` is the single source for both the models and the spawn data. Local +z is the gate side.
- **Army base:** gate and spine road at x = 0, motor pool and helipads on the left, barracks, headquarters, tents, fuel and magazines on the right.
- **Air base:** runway along x at the back, taxiway, apron, then hangars, tower, terminal and gate at the front.

A base is split in sectors so that culling, detail levels and damage stay local. Each sector site has `off` (sector centre in base coordinates) and `lay` (the layout object). The `sector()` wrapper in `m_base.js` lets the builder keep using base coordinates.

### Geometry kit
A builder has the form `(k, env) => hooks`. `k` is a `Kit`; `env` holds `site`, `gh`, `bed` (height of the sea or river bed), `glass` (a second Kit for transparent glass), `sprays`, `rnd` and `low`.

- `k.part(options)` starts a rigid part and returns its index. All geometry emitted next belongs to it.
- `k.mat(MAT.X, r, g, b, {emi, gloss, v, metal})` sets the surface. Colours are linear. `v` depends on the material: for GLASS it is the pane size (`v*12 + 0.6` m) and `emi` is the share of lit panes.
- Primitives: `quad`, `box`, `beam`, `lathe`, `cyl`, `dome`, `sphere`, `torus`, `tube`, `prism`, `sheet`, `lattice`, `heap`, `sdf`. Transforms: `push`, `pop`, `at`.
- `k.lod(tier, f)` emits into a tier: `F` far only, `C` common (default), `MID` mid and near, `N` near only. The index buffer is ordered F, C, MID, N, so each detail level is one contiguous draw range.

Part options:

| Option | Meaning |
|---|---|
| `hp` | hit points, default 200. At 500 or more the part does not glow from heat |
| `on`, `need` | indices of supporting parts, and the share that must survive (default .5) |
| `k` | debris type: stone, steel, wood, glass, thin, leaf, white |
| `tower` | the unsupported group topples as a whole |
| `tough` | does not break apart while toppling |
| `shatter` | overkill ratio above which the part is destroyed instead of thrown (default 3.2) |
| `small` | vanishes instead of falling |
| `pile`, `of`, `thr` | rubble heap that grows once `thr` (default .3) of the parts in `of` are gone |
| `kill(lm, part, dx, dz)` | called on death, for example to explode |
| `piv` | pivot, default the centre of the bounds |
| `whip` | cable or guy wire handled by the model |

A part with no `on`, `hp` of 500 or more and neither `shatter` nor `kill` is `solid`: it cracks and burns but is never removed. Use it for foundations and ground sheets.

Hooks (all optional): `init(lm)`, `anim(lm, dt, t, distance)`, `tick(lm, dt, t)` while active, `kill`, `hurt(lm, x, y, z, power)`, `fallen(lm, hinge)`, `floor(lm, x, z)`, and `lights: [[x, y, z, radius, r, g, b]]` for night floodlights.

### Material
All opaque landmarks share one material. Each vertex carries a part index. The vertex shader reads the part transform from a float texture: `PW` = 64 parts per row, 5 texels (20 floats) per part:

| Texel | Content |
|---|---|
| 0 | position, scale (0 hides the part) |
| 1 | rotation quaternion |
| 2 | pivot, broken flag |
| 3 | power, burn, heat |
| 4 | burn centre in local space, radius (900 or more means the whole part) |

The fragment shader draws a procedural surface per `MAT` id and one detail layer from the texture library.

### Destruction
`onEvents` turns simulation events into damage: EXPLOSION directly, ORBITAL, COLLAPSE and CRATER through a delayed queue, and BLASTWAVE as a moving front with `blastRadius()`. `blast()` lowers `hp` by distance to each part's box. States are `S.OK`, `HINGE`, `FREE`, `REST`, `GONE` (`ANIM` is declared but unused).

1. **Scorch:** `mark` grows one burn sphere per part; heat fades.
2. **Break:** `kill` throws the part or removes it, with debris and dust.
3. **Support:** `support` finds parts that lost their footing. Groups with a `tower` part go to `topple` (a hinge that also falls by gravity across a gap); others drop one by one.
4. **Physics:** `stepBody` simulates loose boxes against `floor()` until they rest. Coaster cars, cables and the wheel use their own motion.
5. **Aftermath:** `piles` raise rubble, `fire` starts fires, `boom` triggers further explosions that damage every landmark in reach.

Damage uses `Math.random()`, so it differs between runs and devices. Never feed it back into the simulation.

### Lazy building
- The constructor places everything and builds light geometry (tiers F and C) of the nearest sites until `START` ms have passed. The static `create()` continues for up to `START * 2` ms, yielding to the loading screen.
- The remaining sites (`todo`) are built one per frame from `_lazy()`.
- MID and N closures are recorded by the Kit and run later by `refine()`, in slices of `ctx.slice` ms, for the nearest unfinished landmark within `1300 * quality factor` metres. The geometry is then rebuilt and swapped.
- `need(x, z, r)` immediately builds sites that are about to be hit.
- CPU copies of the vertex data are dropped after upload. The part texture uploads only changed rows.

## 3. Interfaces
- `placeLandmarks(city)` -> `[{kind, x, y, z, yaw, r, clear: [[x, z, r]], ...}]`. Extra fields: `jib` (site), `len` (airfield), `shore` (funpier), `off`, `lay` and `base: true` (sectors). Treat it as read-only; it is cached per city object.
- `militaryBases(city)` -> `[{kind: 'army' | 'airfield', name, x, y, z, yaw, r, gate: {x, z}, pads: [{x, z, yaw}], muster: [{x, z}], runway: {x0, z0, x1, z1} | null}]`. Large bases also have `w` and `d`. Used by `src/sim/theatre.js` (reinforcements) and `src/core/track.js` (map markers).
- `landmarkBlocks(city)` -> `[{x, z, yaw, hw, hd, r, round}]`. Boxes have half sizes `hw` and `hd` in their own yaw; `r` is the bounding radius. When `round` is true it is a circle of radius `r`.
- `keySites(city)` -> `[{kind, name, x, z, y, r, b, lm}]`, 12 on classic and 14 on the big maps. `kind` is a key of `SITE` in `src/shared/defense.js`; `b` is the building index or -1; `lm` lists the indices into `placeLandmarks(city)` that belong to the site (empty for buildings). Always present: capitol, spire, station, one uplink and every permanent base. Then port, power station and hospital, chosen for distance from all other sites, with second ones while the total stays at 14 or below. Because mega and capital have seven bases, they get one port, one power station and one hospital, and their field camps are **not** key sites. Classic has no hospitals, so two civic buildings take that role, and warehouses stand in for the second power station and port. Pure and cached; the first call took 8 to 15 ms on an idle machine and up to 45 ms on a busy one, so make it at start, not in a frame.
- `landmarkBlocks` entries also carry `id` (index into `placeLandmarks`; for base parts the closest sector). `blockCells(city, block, f, grow)` is `blockedCells` for one block.
- `blockedCells(city, f, grow = 1)` calls `f(maskIndex)` for each 4 m mask cell whose centre lies in a footprint grown by `grow` metres. Cells can repeat. Thin walls get at least 2.1 m so they cannot leak. `src/sim/nav.js` calls it with `grow` .5.
- `LandmarkRenderer`: `create`, constructor `(ctx, city, caps)`, `onEvents(ev, n)`, `update(dt, alpha)`. For tests: `finish()`, `make(site)`, `L` (built landmarks), `todo`, `stats`, `nParts`, `ms`.
- Read from outside: `city.mask`, `segs`, `roads`, `spots`, `objectives`, `buildings`, `props`, `baseSites`, `rural`; `ctx.fx`, `env`, `cityRenderer.props`, `slice`, `quality`, `tex`. `ctx.landmarksOnly` (array of kinds) limits what is built.
- Event buffers are pooled: loop to `n` and copy the values you keep.

### Landmark damage in the simulation
`new LandmarkFall(city)` cuts every solid footprint into tiles of about 26 m. Each tile has the median hit points of the model parts standing on it (table `HP` in `fall.js`), and events cause the same damage as in the renderer, because both use `eventHits`. No random numbers. Building it takes 5 to 45 ms; 300 explosions cost about .15 ms, a blast wave at most 3 ms in one tick.

Hook for the simulation (not wired by the city engineer; check `src/sim` for the current state):
```
// World constructor, after Nav exists
this.landmarks = new LandmarkFall(city);
// end of World.step(), when all events of the step are in the buffer
this.landmarks.onEvents(this.ev.data, this.ev.n);          // the EventBuffer of the step
const r = this.landmarks.tick(TICK, i => nav.b4[i >> 2] &= ~(3 << ((i & 3) * 2)));   // landmark cell -> open
if (r) destruct.navDirty.push(r);                          // Nav.tick recomputes costs, water and buildings there
```
- `tick` calls the function once for every 4 m cell that no standing tile covers any more, and returns the changed rectangle in metres or null.
- `health(i | [i, ...])` is 1 (intact) to 0 (flattened): use `health(site.lm)` for key sites with `b === -1`. Fences count a tenth of their area.
- `fallen(i)` is true below .35. `ver` rises whenever something opens.
- Call `onEvents` exactly once per step: the class keeps no memory of what it has seen.
- The footprint radius .5 matches `blockedCells(..., .5)` in `nav.js`; change both together.

## 4. Tuning knobs

| Knob | Where | Now | Effect and guidance |
|---|---|---|---|
| `START` | `render.js` | 90 ms | constructor budget; `create` adds twice this. Higher means fewer late pop-ins but a longer load |
| visibility distance | `update`, `render.js` | `(1500 + 7*r + 20*h) * quality` | lower saves draw calls |
| detail distances | `update`, `render.js` | 1000 m and 230 m, times quality | quality factor is .55 low, .8 medium, 1 above |
| refine range | `_lazy`, `render.js` | 1300 m times quality | keep above the 1000 m switch |
| part table rows | constructor, `render.js` | 16 / 40 / 88 | 64 parts per row. If it is full, further landmarks fail with "part table full" |
| explosion damage | `onEvents`, `render.js` | radius `1.2a + .5`, power `1.7a² + 7a` | how easily landmarks break |
| chain explosions | `bang`, `m_base.js` | 9 per 3 s window, then thinned | higher looks wilder and costs CPU |
| camp spacing | `metroSet`, `place.js` | 2300 m, at most 9 | mega and capital |
| minor landmarks | `metroSet`, `place.js` | 34, spacing 850 m, same kind 3600 m | mega and capital |

Any change in `place.js` needs a re-bake.

## 5. How to extend
### Re-bake the stored placement
Do this after any change to placement rules, and after a frozen city file changes. Run it once per map from the repository root:

```
node src/landmarks/bake.mjs 7
SKY_MAP=metro node src/landmarks/bake.mjs 7
SKY_MAP=capital node src/landmarks/bake.mjs 7
SKY_MAP=mega node src/landmarks/bake.mjs 7
```

It reads `assets/city-<map>-<seed>.bin` when present, otherwise generates the city, and keeps the other entries of `placed.js`. To replace a frozen city itself, first use `tools/bake.mjs` (writes to `dist/`), copy the result into `assets/`, then re-bake here. Props and rural trees are cleared from footprints inside the generator, so moving a landmark on a frozen map leaves the old clearing in the city file until the city is regenerated.

### Add a landmark
1. Write `export function thing(k, e)` in the fitting `m_*.js`. Start with a foundation that reaches below the lowest ground (`slab()` in `m_metro.js` does this). Split the body into parts with `on`, `need` and `hp`, and add a `pile`.
2. Put fine detail in `k.lod(MID, ...)` and `k.lod(N, ...)`. Keep the silhouette in the default tier.
3. Return hooks. `H(chance, fireSize, {...})` in `m_metro.js` gives a sensible `hurt`.
4. Register the kind in `MODELS` in `models.js`.
5. Place it: a row in `T` (big maps), an entry in `MINOR` (repeatable on mega), or a rule of its own for classic.
6. Add its footprint to `SOLID` in `bases.js`, and one `[hit points, height]` per solid to `HP` in `fall.js`: `[x, z, halfX, halfZ]` for a box, `[x, z, r]` for a circle, or a function of the site if it scales.
7. Check that the part table still has room, re-bake, run the checks in section 8 and look at screenshots, intact and wrecked.

### Move a landmark
Change its x, z in `T`, or its rule in `place.js`, then re-bake. For a one-off nudge on a frozen map you can edit the entry in `placed.js`: update `x`, `z`, `y` (ground height there) and `clear` together. The next re-bake overwrites such an edit.

### Add a base
- **Large base:** add an entry to the base list of the city generator (`BASES` in `src/city/metro_shape.js`, which holds a separate list for mega and for metro), so that `city.baseSites` gets `{x, z, yaw, w, d, kind}`. About 420 x 320 m for an army base, 900 x 260 m for an air base. The generator must level the ground, keep streets out and connect the gate, so the city has to be regenerated and frozen again. Models, spawn points and footprints follow automatically. Check the part table: an army base needs about 270 parts, an air base about 225.
- **Field camp:** needs no city change. Emit a site with kind `base` and r 74 in `metroSet`, then re-bake. `militaryBases` picks it up.
- Names come from `names` and `CAMPS` in `bases.js`, or from `name` on the base site.

### Unblock navigation when a landmark is destroyed
Use `LandmarkFall`, see section 3. In `src/sim/nav.js`, `b4` value 3 means "landmark" and `updRect` skips such cells, so the hook has to clear them first. Do not use the renderer's state for this: it is random, and it is missing for sites that are not built yet.

## 6. Invariants and traps
- **Detail closures run later.** Code in `k.lod(MID or N, ...)` must not create parts, and must not read a `let` that changes afterwards: copy it into a `const` first. The pagoda once had all its roof ornaments at the top for this reason. A colour set inside such a closure does not carry over to the code after it.
- **Random numbers in detail closures:** use `k.R`, which has its own stream per closure. `env.rnd` inside a closure changes the order of draws.
- **`min` and `max` on a part are its bounds.** An option called `min` is overwritten; this is why the pile threshold is called `thr`.
- **Winding decides visibility.** `quad` computes its normal from the winding. The raceway track was invisible until its corner order was swapped. Use `two: 1` for thin sheets.
- **Texture row uploads:** update ranges may be added only after the first full upload (`this.up`), otherwise three.js uploads only the listed rows of a new texture.
- **Geometry arrays are gone after upload** (`free`). Do not read vertex positions back from a mesh.
- **Never use bit tricks for map sizes.** The mask is 2304 or 3328 cells wide on the big maps, not a power of two.
- **Classic seed 7 placement must not change.** It is the shipped original map.
- **Missing landmark:** no error is shown when no site is found. Compare the placed list with the catalogue after changes.
- **Overkill on foundations:** a foundation needs `hp` of 500 or more and no `on`, `shatter` or `kill`, or a large blast throws it away and the rest hovers.
- **Toppling groups** need an accurate gap to the ground; an earlier version left them hanging in the air. Guy wires are excluded through `whip`.
- **Ground sheets** lie .1 to .25 m above the terrain. Smaller offsets flicker from a distance.
- **Fires** are moved to the ground when nothing is left standing at their height (`fire`).
- **Event ids:** EXPLOSION is 2 and BLASTWAVE is 8. Test scripts with a wrong number simply do nothing.

## 7. Performance
Design budget: at most 50 draw calls, 200k drawn triangles and .5 ms of CPU per frame on a phone. **Nothing here has been measured on a phone.** The numbers come from a busy shared machine with software rendering, so treat times as upper bounds.

- **Triangles:** about 280k are built for classic, 595k for metro and 1.13M for mega if every tier of every site is generated. At most 82k landmark triangles were in view in the measured shots, without the shadow pass.
- **Parts:** metro about 1900 of 2560, mega about 3550 of 5632.
- **CPU per frame:** usually .1 to 1 ms. A blast wave crossing a whole army base cost 3 to 4 ms, before chain explosions were thinned; not measured again since.
- **Startup:** light builds for all metro sites took .2 s of CPU warm and .47 s cold in one run. Stored placement takes about 1 ms; computing it took .1 to 1.2 s.
- **Where it goes:** the statue is by far the slowest model, because its body is a sculpted distance field. Its detail pass yields between slabs (`sdfG`).
- **Ideas not tried:** merging far landmarks into one draw call, precomputed geometry for the statue, sleeping parts in `tick`, sharing geometry between identical bases.

## 8. Testing
Placement, bases and footprints, from the repository root. Prefix with `SKY_MAP=metro` or `SKY_MAP=mega`:

```
node --input-type=module <<'X'
import fs from 'fs'; import zlib from 'zlib';
const at = f => import(process.cwd() + '/src/' + f);
const { MAP, HALF, M } = await at('shared/const.js'), { unpack } = await at('shared/pack.js'), { generateCity } = await at('city/gen.js');
const { placeLandmarks, computeLandmarks } = await at('landmarks/place.js'), { militaryBases, blockedCells } = await at('landmarks/bases.js');
const f = `assets/city-${MAP}-7.bin`, c = fs.existsSync(f) ? unpack(new Uint8Array(zlib.gunzipSync(fs.readFileSync(f)))) : generateCity(7);
const key = l => l.kind + '@' + Math.round(l.x) + ',' + Math.round(l.z), L = placeLandmarks(c), S = new Set(L.map(key));
console.log(MAP, 'placed', L.length, 'not in stored list:', computeLandmarks(c).filter(l => !S.has(key(l))).map(key).join(' ') || 'none');
const cells = new Set(); blockedCells(c, i => cells.add(i)); const ix = p => ((p.z + HALF) / 4 | 0) * c.mask.n + ((p.x + HALF) / 4 | 0);
let bad = 0; for (const b of militaryBases(c)) for (const p of [b.gate, ...b.pads, ...b.muster]) if (cells.has(ix(p)) || [M.WATER, M.BUILDING].includes(c.mask.kind[ix(p)])) { bad++; console.log('blocked', b.name, p); }
console.log('bases', militaryBases(c).length, 'blocked points', bad);
X
```

Good result: nothing missing from the stored list and 0 blocked points. Current counts are 17 landmarks and 2 bases (classic), 43 and 4 (metro), 83 and 14 (capital), 91 and 14 (mega). `test/a_bases.mjs` checks the base grounds of a baked city. The landmark counts include base sectors.

Screenshots, one browser at a time:

```
node tools/shot.mjs test/h_land.js shots/land --at 0,3,8 --size 900x560 --timeout 200 \
  --q 'map=metro&views=[["army_motor",150,2.4,.35,0]]&ev=[[1,2,20,2,20,14,0,0,"army_motor"]]'
```

- `views` holds one `[kind, distance, yaw, pitch, height, dx, dz]` per `--at` time; the last one repeats.
- `ev` holds `[time, eventType, dx, dy, dz, a, b, c, kind]`, relative to the landmark.
- Other parameters: `only=kind,kind`, `night=1`, `quality=low|med|high`, `fx=0`, `lazy=1` (keep lazy building, otherwise everything is built at once), `dt`, `seed`, `bare=1` (no city).
- The page generates the city itself, so big maps take a while to start, and it draws no ordinary buildings.
- The log shows draw calls, landmark triangles and CPU per frame. Look for intact shapes, parts that come to rest on the ground, and no floating pieces or holes.

In the full game with `test=1`, the renderer can be found through `window.G.parts`.

## 9. Known gaps
- **Simulation and picture are close, not equal.** Tiles use median hit points and ignore toppling and chain explosions, so a landmark can look worse than its `health`. Its cells open only when the simulation says so.
- **Weapons ignore landmarks as cover.** Footprints block navigation only.
- **Rural trees:** on mega about 65 trees lie within the site radius of the cooling towers, although outside their solid footprints.
- **Not checked by eye:** most of the big-map landmarks and the air base have not been viewed in their wrecked state, and most mega sites have not been viewed at all.
- **Dock cranes** may clip the funnels of the cruise ship.
- **Broken masonry** can show hollow undersides at close range.
