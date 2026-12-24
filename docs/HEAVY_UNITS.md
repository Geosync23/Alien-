# Heavy units and set pieces

The heavy units are the few, huge, individually simulated actors of the battle: the alien **Colossus** walker, the human **bombers**, the **fleet** in the bay and the **artillery** batteries. They live outside the normal unit arrays because each one has its own state machine, articulated model and choreography, while there are never more than 36 of them. The simulation half runs in the sim worker at 20 Hz; the rendering half interpolates, poses bones and draws everything in a handful of instanced draws.

Measurements in this document marked *(measured)* were taken while writing it, in Node or headless software rendering on a shared 4-core machine. Nothing here has been measured on a phone by the author of this document.

## 1. Files

| File | Responsibility | Main exports |
|---|---|---|
| `src/heavy/layout.js` | Slot map, field layout, state enums, sizes, flight path. Pure data, shared by worker, renderer, camera and audio. | `HV HT S0 SN slotType slotTeam CS EX extOff BS WS AS HRAD HLEN HBEAM HSHOT path CD` |
| `src/heavy/sim.js` | All behaviour, weapons and damage. Pure JS, no THREE, no DOM. | `Heavy` |
| `src/heavy/render.js` | Interpolation, LOD choice, posing, smoke, lights, shake. | `HeavyRenderer` |
| `src/heavy/kit.js` | Modelling kit: primitives in, one packed geometry out (normals, ambient occlusion, deduplication). | `Kit lerp clamp TAU V3 IDENT eulerYXZ` |
| `src/heavy/bones.js` | Allocation-free 3x4 bone matrices. | `Bones` |
| `src/heavy/rig.js` | Bone texture, instanced LOD meshes, the two surface shaders. | `BoneTex Rig rigMaterial ALIEN_SURF HUMAN_SURF HULL_PARS` |
| `src/heavy/models.js` | Registry: geometry, bone count, pose, material and demo state per model. | `MODELS BOWZ alienMat humanMat` |
| `src/heavy/colossus.js` | Colossus geometry and pose (leg IK). | `colossusGeo pose newState restState CB AM EYE PLATES` |
| `src/heavy/navy.js` | Carrier, cruiser, destroyer; human material ids. | `carrierGeo warshipGeo shipPose demoShip SHIP SB HM` |
| `src/heavy/air.js` | Bomber, rocket launcher, howitzer. | `bomberGeo bomberPose BB mlrsGeo howitzerGeo artyPose AB` |
| `src/heavy/ordnance.js` | Shells, rockets, missiles and bombs in flight, on the GPU. | `Ordnance` |
| `src/heavy/overlay.js` | Cutting rays, shield shells, ship wakes. | `Rays Shields Wakes` |

Related files elsewhere: `src/sim/heavies.js` (`Heavies`, the unit combat code's view of the heavies), `src/shared/const.js` (`MAX_HEAVY`, `HEAVY_STRIDE`, `EV.HEAVY`, the `MSG` callouts), `src/core/cinema.js` (camera shots) and `src/audio/audio.js` (footsteps, guns).

## 2. How it works

### Data flow

1. `World.command(c)` queues a command. `World.step()` hands `colossus`, `bombers`, `fleet` and `artillery` to `Heavy.command(c)` at the start of a tick.
2. Order inside a tick: director, queued commands, motherships, `Combat.tick`, `Heavy.tick`, then destruction. The heavies therefore see the unit state and the events emitted so far in the same tick.
3. `Heavy.tick(dt)` runs: blast-wave damage from this tick's events, target lists, delayed actions (`ripples`), one tick function per live slot, ordnance that has arrived, ground quakes, queued building hits, target lists again, `write()`.
4. `write()` copies the working objects (`Heavy.m[i]`) into `world.heavy`, which is posted with the snapshot as `snap.heavy`.
5. `HeavyRenderer.onSnapshot(prev, curr)` keeps both snapshots and reacts to changes (footfalls, lost armour, new states). `onEvents` turns `EV.HEAVY` into flying ordnance and muzzle effects. `update(dt, alpha)` interpolates, poses, culls and draws.

`Heavy.m[i]` (rich JS objects) is the truth. `world.heavy` is an export; writing to it from outside has no effect.

### Conventions

Metres, seconds, Y up. Forward is `(sin yaw, 0, cos yaw)`, models face +Z, and **+X is the left (port) side**. Rotation order is YXZ. Positive pitch is nose down. World to local for a unit at yaw with `c = cos`, `s = sin`: `lx = dx*c - dz*s`, `lz = dx*s + dz*c`; local to world: `x + lx*c + lz*s`, `z - lx*s + lz*c`.

### Colossus

States (`CS`): DROP, LAND, WALK, STAGGER, KNEEL, TOPPLE, WRECK.

- **Arrival** (`cmdColossus`). If a hovering or charging mothership is available it falls from the hull in 4 s, otherwise from 2500 m in 5.2 s. 26 candidate points are scored to avoid tall buildings, water and other Colossi. `landed()` emits the crater and explosions, damages the surroundings and starts a `quake` (a ring of damage running outwards).
- **Goals**. Every 18 s, or on arrival, it picks between the city objectives, the densest human force and random points, preferring about 420 m away, built-up ground and distance from other Colossi.
- **Steering**. Every 10 ticks it scores nine headings against building heights. Low buildings are cheap to walk through, towers above 118 m are expensive.
- **Gait**. `m.ph` is the gait phase; `OFFS` gives each leg its offset, and each leg swings for 26% of the cycle, so three feet are always planted. The cycle length follows speed so that a stride is `CD.STRIDE`. During the first 62% of a swing the landing point is re-predicted from speed and turn rate, then it is frozen. A planted foot never moves. On landing, `stomp()` damages buildings and units under it.
- **Body**. Height is a damped spring towards the mean foot height plus `CD.STAND`; pitch and roll follow the feet.
- **Leg IK** runs in the renderer (`pose` in `colossus.js`). The sim only sends foot positions and lift. It is a two-bone solve (`CD.THIGH`, `CD.SHIN`) with the knee pushed up and outwards.
- **Contact**. Every third tick it probes ahead; anything taller than its belly takes an impact, slows it (`m.plow`) and may trigger an arm strike.
- **Cutting ray** (`weapons`, `aimRay`). Idle, charge (at least 1.6 s), then a 3.4 to 5 s sweep. It prefers warships and artillery within 980 m, then dense troops, then tall facades within 640 m. The line starts in the street and climbs. The end point comes from `destruct.raycast`, then `rayHeavy` checks human heavies.
- **Volleys and mortars**. Six airburst bolts at jets, helicopters or bombers every 1.6 to 3.2 s; eight plasma mortars at heavies or dense troops every 7 to 12 s.
- **Shield and armour**. The shield absorbs damage first and refills over 70 s once it has not been hit for 14 s. Below it, six armour plates fall off as health passes the thresholds in `hurt()`.
- **Death**. Stagger 3.3 s, kneel 2 s, topple 3.1 s, then `crash()`. `killColossus` chooses one of four directions, favouring buildings up to 55 m tall and avoiding water. The wreck burns, stays up to 300 s, and may be recycled after 25 s if all slots are needed.

### Bombers

`cmdBombers` picks a target (a Colossus, dense aliens, a mothership's ground point, or an objective), then the approach direction with the lowest skyline. Five aircraft fly in echelon at 122 m/s. Altitude is 75 m above the highest building on the run, limited to 290 to 520 m. Each drops 30 bombs, one every second tick, timed so that the stick is centred on the target. The group follows a moving Colossus until the first release. A bomber that is shot down spins in (`BS.DYING`) and its slot empties on impact; `BS.WRECK` is defined but never used.

### Fleet

One carrier, two cruisers, three destroyers. Each follows a quadratic Bezier (`m.P`, evaluated by `bez`) from the open sea to its station, which takes 63 to 73 s *(measured)*. They fire while under way. Calling `fleet` again replaces sunk ships and makes the others fire at once.

- `navalTarget` chooses Colossi for most ships and motherships within 3600 m for every third slot; failing both, dense aliens.
- Deck guns fire bursts of five. Missiles are launched in ripples of ten (cruiser) or six (destroyer) every 12 to 18 s.
- Close-in guns shoot at alien fighters within 620 m and damage them through `combat.units.hurt`.
- Ships burn as health falls. Sinking takes 48 s: list, trim, then slide under.
- The carrier's catapult launches are a renderer-only loop. They are decoration, not simulated aircraft.

### Artillery

Four batteries of four: two of rocket launchers, two of howitzers. Each command deploys one free battery of each type. `battery()` scores the city's `spots` (parks, plazas, docks with radius 38 m or more that are not reserved), `route()` finds about 420 m of road leading to it, and the vehicles drive in, deploy and fire. After 70 s of driving they are placed at their position, so a blocked route cannot stall them. Rocket launchers fire 12 rounds at 0.3 s intervals and reload in 13 to 16 s; howitzers fire every 4.2 to 5.4 s.

### Ordnance

`Heavy.fire(kind, start, end, T, h, r, dmg, target, owner)` does two things: it emits `EV.HEAVY` for the picture, and it queues the effect for `T` seconds later. The two are independent, so the impact is decided at launch time.

Target codes in the queue: `-1` ground, `0..35` a heavy slot, `100 + i` mothership `i`, `200` an airburst. If a heavy target has moved away or died, the round becomes a ground hit.

The flight is a cubic Bezier. `path()` in `layout.js` documents the control points, but **no code calls it at present**: the shader in `ordnance.js` (`BEZ`) has its own copy. Change both together. Missiles use a time warp (`tw`) so that they accelerate off the rail.

`Ordnance` holds up to 420 live rounds in one packed instance buffer, uploaded only when a round is added or expires. One draw shows ribbons and head glows, another the solid bodies.

### Rig, bones and materials

- `HeavyRenderer` reserves a fixed bone range for every slot (`this.base[i]`), 680 bones in total, in one RGBA32F texture 256 texels wide with three texels per bone. Each vertex follows exactly one bone.
- A `pose` function writes matrices with `Bones.set` (root), `child` (relative), `aim` (point a bone along a direction) and `hide` (moves it below y = -5000, where the shader discards it).
- Geometry is authored **in the rest pose**. `Kit.build({rest})` takes the rest matrices so that parts are placed bone-local while ambient occlusion is baked for the assembled model.
- `Rig` is one instanced mesh per LOD. Instance data: `aI = (bone base, seed, burn, x)` and `aJ = (power, hit flash, charge, spare)`. For ships, `x` is the hull number's position along the hull (`BOWZ`).
- `ALIEN_SURF` and `HUMAN_SURF` branch on the material id baked in each vertex (`AM` and `HM`). Deck markings, hull numbers and camouflage are drawn in the shader. `burnt()` adds charring and embers from 0 to 1.
- `Rays`, `Shields` and `Wakes` each draw a fixed number of instances whose data comes from uniform arrays (4, 4 and 6 entries).

### Models per quality tier

Every model has three LODs, chosen by projected height in pixels (`SIZE` and `CUT` in `render.js`). On the `low` quality tier the Colossus uses LOD 1 in place of LOD 0. All other tiers build everything. If more instances want a LOD than `MAXN` allows, `Rig.add` moves them to the next coarser one.

## 3. Interfaces

### Commands

| Command | Extra fields | Notes |
|---|---|---|
| `colossus` | `x, z` | Lands within about 40 m of the point. Falls from a mothership if one hovers within 650 m. Ignored when all four slots are busy. |
| `bombers` | `x, z`, `n` | Default 5 aircraft, limited by free slots (10). |
| `fleet` | none | Position fields are ignored. |
| `artillery` | `x, z` | The point is a **preference**: the battery still goes to a suitable park or plaza, which can be some distance away. |

### `Heavy` (reached as `world.heavyCtl`)

- `damage(slot, dmg, x, y, z)`: entry point for unit weapons. Divides by `hs = clamp(world.q, .3, 1)`; see section 4.
- `hurt(slot, dmg, x, y, z)`: the same without scaling. Used by the heavies' own weapons.
- `targets(team)`: `{ n, slot, x, y, z, r, vx, vy, vz }`, arrays valid for the first `n` entries until the next tick. Team 0 is human, 1 is alien.
- `hitSphere(x, y, z, r = 0, team = -1)`: the slot touched by a sphere, or -1. Uses simple shapes (Colossus hull and legs, ship box, wing).
- `alive(slot)`: false once dying, sinking or wrecked.

`targets`, `hitSphere` and `alive` have no callers outside `sim.js` at present. Unit combat uses `src/sim/heavies.js`, which reads `world.heavy` through `layout.js` and calls only `damage`.

### `world.heavy`

`MAX_HEAVY` (48) rows of `HEAVY_STRIDE` (16) floats. State 0 means the slot is empty and the rest of the row is stale.

| Slots | Content |
|---|---|
| 0-3 | Colossi |
| 4-13 | Bombers |
| 14, 15-16, 17-19 | Carrier, cruisers, destroyers |
| 20-35 | Artillery in batteries of four: rockets, howitzers, rockets, howitzers |
| 36-47 | Colossus extension rows, three per Colossus (`extOff(i)`) |

| Field (`HV`) | Colossus | Bomber | Ship | Artillery |
|---|---|---|---|---|
| 0 STATE | `CS` | `BS` | `WS` | `AS` |
| 1-3 X Y Z | hull centre | centre | Y is the waterline | ground |
| 4-6 YAW PITCH ROLL | all types | | | |
| 7 HP, 8 SHIELD | 0..1 | shield 0 | shield 0 | shield 0 |
| 9 T | seconds in state | | | |
| 10 A | speed | speed | speed | launcher yaw |
| 11 B | head yaw | bay 0..1 | fore gun yaw | elevation |
| 12 C | head pitch | burning | aft gun yaw | recoil |
| 13 D | ray power | - | gun elevation | odometer |
| 14 E | ray charge | - | recoil | deployed 0..1 |
| 15 F | hit flash | - | burning | rounds left |

Extension offsets are in `EX`: four feet as `x, y, z, lift`, the ray's hit point, arm strikes, crouch, plate mask, topple progress and direction, muzzle flash. `EX.WET` is reserved and never written; the renderer does not read `CROUCH` or `TDIR`.

### Events

- **Consumed:** `BLASTWAVE` (sim: delayed damage as the front arrives), `HEAVY` (renderer).
- **Emitted:** `HEAVY`, `SHOT`, `EXPLOSION`, `CRATER`, `DUST`, `FIRE`, `SPARK`, `SPLASH`, `SHIELD_HIT`, `CALLOUT`.
- `EV.HEAVY` fields: start `x y z`, end `a b c`, `d` = `HSHOT` kind, `e` = flight time, `f` = arc height, `g` = launching slot.
- Callouts: `MSG.COLOSSUS`, `COLOSSUS_DOWN`, `BOMBERS`, `FLEET`, `ARTILLERY`, `WARSHIP_SUNK`, `BOMBER_DOWN`.

### What this code needs from others

`destruct.explode, raycast, topAt, walkHeight, blocked`; `combat.blast, densest, units.hurt`; `world.damageShip`; the city's `objectives, spots, roads, props, fleetZone`. The renderer needs `ctx.fx` and `ctx._fxUni`, so **FX must be constructed before `HeavyRenderer`**; without it the ordnance, rays, shields and wakes are silently missing.

## 4. Tuning knobs

| What | Where | Value now | Effect |
|---|---|---|---|
| Health | `HP` in `sim.js`, by `HT` order | 140000, 2400, 85000, 24000, 15000, 520, 640 | Colossus, bomber, carrier, cruiser, destroyer, rocket launcher, howitzer |
| Colossus shield | `COL_SHIELD` | 52000 | Added on top of health |
| Shield delay and refill | `tickColossus` | 14 s, 70 s | Lower values make it much tougher |
| Scaling with unit count | `this.hs` | `clamp(world.q, .3, 1)` | See below |
| Heavy weapons against a Colossus | `tickOrdnance`, `splash` | x0.55 direct, x0.35 splash | Raise to make bombers and fleet more decisive |
| Heavy weapons against motherships | `tickOrdnance` | x0.3 | At 1.0 the fleet and artillery alone killed one in under a minute |
| Blast wave damage | `tick` | 9000 Colossus, 13000 ships, 4000 others | Multiplied by `1.15 - distance/radius` |
| Colossus speed | `vmax` in `tickColossus` | 11 m/s, less when damaged, turning or firing | Above roughly 15 the feet may look rushed (not tested) |
| Stride, stance | `CD` in `layout.js` | 46 m, 84 m | Tied to the model; see traps |
| Ray damage | `weapons` | 300 to buildings, 520 to units per tick, 2100/s to heavies | |
| Ray pause, sweep | `R.cd`, `R.T` | 4.5-8 s, 3.4-5 s | |
| Bombs | `cmdBombers`, `tickBomber` | 30 each, radius 10.5, damage 270 | |
| Bomber run-in | `RUNIN` | 2500 m, 3600 m on the big maps | See known gaps |
| Fleet positions | `STN`, `FLEET` in `src/city/shape.js` | | See recipes |
| Naval gun, missile | `shell`, `vls` | damage 310, 640 | |
| Artillery | `tickArty` | rocket 190, shell 290 | |
| Building hits per tick | `tickXp` | 1.2 ms, 3 ms when over 60 are waiting | |
| LOD thresholds | `CUT`, `MAXN` in `render.js` | | |
| Shield visibility | `Shields` in `overlay.js` | rim .035, hit .6 | Much higher values hide the model |

**Damage scaling.** The number of ordinary units grows with quality (`world.q`: 0.4 on `low` up to 1.5 on `ultra`), so their total damage does too. `damage()` divides by `hs`, which has the same effect as multiplying health by `hs`, and keeps a Colossus alive for a similar time on weak and strong devices. The heavies' own weapons do not scale with `q`, so they use `hurt()`. `hs` stops at 1, so on `ultra` heavies die somewhat faster.

## 5. How to extend

**Change health or damage.** Edit `HP` or `COL_SHIELD`, run `SKY_MAP=mega node test/f_sim.mjs 200 1`, and read the health percentages printed every 10 s. In that output a fresh Colossus shows about 195%, because the printout divides by an older constant (980).

**Move the fleet.** `FLEET` in `src/city/shape.js` sets the zone the city keeps clear, exported as `city.fleetZone`. `STN` in `sim.js` holds each ship's station, written for a zone centred on (420, 1745) and shifted with it. The approach is built in `cmdFleet`: it starts about 560 m further along +X and 1250 m further along +Z, so for a bay that opens in another direction, change those offsets as well. Then check the bed depth along the whole route, including bow and stern, with `groundHeight`; stay below about -10.

**Change where artillery appears.** Adjust the scoring in `battery()`: size, distance to the target (best near 1500 m), distance to other batteries, and the pull towards a requested point (`* .2` per metre). To place a battery exactly, raise that weight or bypass the spot search. New site kinds must be added to the `s.kind` test.

**More than four Colossi.** The number is fixed in many places, and all must change together:
1. `layout.js`: `S0`, `SN`, `slotType`, `slotTeam` and the extension rows.
2. `const.js`: `MAX_HEAVY` (each Colossus needs one slot plus three rows).
3. `sim.js`: the size of the alien target list, `T(4)`. Typed arrays drop extra writes silently.
4. `render.js`: `this.cs`, `mask`, `lf`, the `i < 4` loop in `onSnapshot`, and `MAXN`.
5. `overlay.js`: the arrays of 4 in `Rays` and `Shields`, in both JS and GLSL.
6. `src/sim/heavies.js`: `SLOTS`.
7. `cinema.js` and `audio.js` use `S0` and `SN`; check them.

**Add a new heavy unit.**
1. `layout.js`: add an `HT` entry, slots, a state enum and entries in `HRAD`, `HLEN`, `HBEAM`. Many tests compare types by order (`m.k <= HT.DESTROYER`, `m.k >= HT.MLRS`), so search for them.
2. `sim.js`: add `HP`, a command, a tick function, and cases in `alive`, `kill`, `hitSphere`, `lists_` and `write`.
3. `src/sim/world.js`: route the command. `src/sim/heavies.js`: extend `live()` and `pos()`.
4. Model: a `Geo(L)` function using `Kit`, a bone enum and a `pose(B, state, base)`. Register it in `models.js`.
5. `render.js`: extend `NAMES`, `MAXN`, `SIZE` and `CUT` in `HT` order, and add a draw method.
6. Check it with `test/f_model.js`, then `test/f_heavy.js`.

**Add a new kind of ordnance.** Add it to `HSHOT`; in `ordnance.js` extend `LIFE`, the `LF[6]` array size and the width, colour and body cases; in `render.js` add its muzzle effect in `launch`; handle its impact in `tickOrdnance`. Audio also switches on `HSHOT`.

## 6. Invariants and traps

**Must stay true**
- `sim.js` and `layout.js` must not import THREE or touch the DOM; they run in the worker and in Node.
- `NAMES`, `SIZE`, `CUT`, `MAXN`, `HP`, `HRAD`, `HLEN` and `HBEAM` are all indexed by `HT`.
- Use `HALF` and `WORLD`, never fixed map limits, and never bit tricks that assume a power-of-two grid.
- Send building damage through `Heavy.xp()`, not `destruct.explode()` directly.
- Keep `HeavyRenderer.update` free of allocations.

**Traps already hit**
- *One building hit can cost many milliseconds.* `destruct.explode` may trigger a whole collapse. Salvos calling it directly gave ticks of up to 40 ms. `xp()` and `tickXp()` spread the calls over ticks, but a single call cannot be split. The queue holds 1024 entries and drops the rest.
- *Water counted as buildings.* `topAt - groundHeight` is about 26 m over the bay, because the bed is at -26. The dying Colossus kept falling into the river. Clamp the ground to 0 first.
- *Near the shore, `groundHeight` is the sea bed.* Promenades and piers are deck cells. Use `destruct.walkHeight` in the sim and `surfaceHeight` for cameras.
- *Mothership damage.* Fleet and artillery fire very many rounds; without the 0.3 factor they decide the battle on their own.
- *Slots are reused.* `read()` refuses to interpolate when a unit jumped more than 60 m sideways or 80 m vertically, or when the previous state was empty.
- *Interpolate angles with `la()`*, which takes the short way round.
- *Trails need matching ends.* Wingtip trails broke into a comb on rolling aircraft because the start point ignored roll while the end point came from the bone.
- *Smoke noise must follow distance, not time.* Otherwise fast rockets stretch it into flat streaks.
- *Additive glow and short lights add up.* The first exhaust looked like a laser and lit a whole battery white.
- *The shield shell needs a high rim exponent.* With a low one it fills the view.
- *`CD` is shared.* The thigh and shin meshes are modelled for `CD.THIGH` and `CD.SHIN`, and the IK clamps the reach. Changing the stance alone makes legs overstretch.
- *Hull numbers* are mirrored on one side if the sign in `HUMAN_SURF` is changed.

**Tried and rejected**
- Reading footfalls from events: the renderer detects them from foot lift instead, which needs no extra events.
- Straight pipes for legs and bright flesh bands: they read as machinery and noise. Bowed, tapered limbs and few glowing lines work better.

## 7. Performance

Budgets: at most 2 ms per sim tick on average, 40 draw calls and 250k triangles.

**Sim** *(measured, `test/f_sim.mjs 200 1`, seed 7)*: `classic` 0.62 ms average, 3.5 ms p95, 37 ms worst; `mega` 0.33 ms, 0.74 ms, 16 ms. These vary by a factor of several with load on the machine. The peaks are building collapses. An `artillery` command costs 5 ms on `classic`, 19 ms on `metro` and 55 ms on `mega`, once, because `route()` and `trees()` scan the road graph and props.

**Triangles per model** *(measured, `test/f_geo.mjs`)*

| Model | LOD 0 | LOD 1 | LOD 2 |
|---|---|---|---|
| Colossus | 61444 | 22204 | 6410 |
| Carrier | 18330 | 7406 | 3022 |
| Cruiser | 13300 | 4164 | 1582 |
| Destroyer | 12376 | 3948 | 1366 |
| Bomber | 1684 | 784 | 288 |
| Rocket launcher | 2540 | 1592 | 1196 |
| Howitzer | 1368 | 524 | 384 |

The heaviest scene photographed during development, with four Colossi, the fleet and bombers, used 12 draws and 108k triangles, not counting shadow passes. Building all models took about 0.85 s at start-up in one headless run; the Colossus is most of it.

Not yet tried: a binary heap in `route()`, a cached tree grid built at load, building LOD 0 on first use or in a worker, a lighter LOD 0 for the `med` tier, baking models to files.

## 8. Testing

The map is chosen with `SKY_MAP=classic|metro|mega` in Node or `map=` in a page query. The default is `mega`, so name the map when comparing numbers.

- `SKY_MAP=mega node test/f_sim.mjs 200 1`: the full battle. Good: `bad 0`, average under 2 ms, Colossi alive for roughly 80 to 170 s. With the second argument 0, unit combat is switched off.
- `node test/f_geo.mjs`: triangle counts, build times and a NaN check.
- `node tools/shot.mjs test/f_model.js shots/f_name --at 1 --size 960x540 --q "m=cruiser&sea=1&d=130&yaw=-.7&p=.12&h=14"`: one model. `m` is the model, `l` the LOD, `burn` and `hit` 0 to 1.
- `bash test/f_shots.sh name "cmd=0:colossus@620_-420&see=0&yaw=.45&p=-.27&d=215&warm=9" 17,24`: heavies in the real city. Commands are `time:name@x_z`, separated by commas. The separator is an **underscore**; the comment at the top of `f_heavy.js` shows a colon, which is wrong. `see` is the slot the camera follows, `kill=20&ks=0` destroys slot 0 at 20 s, `light=1` is night, `ql` the quality, `warm` the seconds of effects rendered before the shot.

Headless rendering is slow; allow one to several minutes per scene and run one browser at a time. A good Colossus shot shows planted feet, a readable silhouette and a thin shield rim.

## 9. Known gaps

- **Bombers can appear inside the big maps.** They start `RUNIN` metres from the target, not at the map edge. With default targets, 75% start inside the map on `mega`, 55% on `metro` and 19% on `classic` *(measured, 20 commands each)*. The start distance should be computed from the map edge.
- **On `mega` the carrier touches the shore when it appears.** At its starting point near (984, 3609) one end of the hull is over ground about 5.6 m above sea level. The ships' centres stay in water at least 7 m deep on all routes *(measured, seeds 7 and 21)*.
- **Default Colossus landings without a mothership stay central.** `cmdColossus` still clamps the objective to 1400 m from the centre (1100 m to the south), a leftover from the small map.
- **Fleet range.** The fleet only engages motherships within 3600 m; on `mega` a more distant one is ignored.
- **Command spikes.** See the artillery cost in section 7.
- Howitzers can park among trees; the tree grid is coarse (8 m).
- Combat keeps shooting at a Colossus while it staggers and kneels; those hits do nothing.
- Ships do not avoid each other or react to moving Colossi, and they do not leave.
- The carrier launches and close-in guns were never checked close up, and no phone measurements exist for this subsystem.
- With both sides at full strength the fleet usually loses: in the runs above every ship had sunk by about 170 to 180 s.
