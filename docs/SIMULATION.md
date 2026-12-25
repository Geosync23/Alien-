# Simulation (battle, motherships, automatic battle)
This subsystem decides everything that happens in a battle: up to about 31,000 unit slots at full scale (aircraft, soldiers, vehicles, civilians), the motherships with their city-killing beam, the human orbital laser, and the script that runs both sides in automatic mode. It is plain JavaScript with no Three.js and no page access, so the same code runs in a web worker, inline on the page, and in Node for tests. It advances in fixed steps of 50 ms (20 per second) and hands the renderer flat arrays: positions, events, ships, set-piece units and a small battle report.

Contents: [1 Files](#1-files) · [2 How it works](#2-how-it-works) · [3 Interfaces](#3-interfaces) · [4 Tuning knobs](#4-tuning-knobs) · [5 How to extend](#5-how-to-extend) · [6 Invariants and traps](#6-invariants-and-traps) · [7 Performance](#7-performance) · [8 Testing](#8-testing) · [9 Known gaps](#9-known-gaps)

Words used here: a **kind** is a unit type (`K` in `src/shared/const.js`). A **slot** is a unit's fixed index in the arrays. **caps** are the slot counts per kind after quality scaling. **q** is that scale (`world.q`). A **group** is a ground company, a **squad** is a flight of fighters or jets, a **battle** is a named place where armies meet, and a **deployment** is one delivery of reinforcements the page can follow.

## 1. Files
| File (`src/sim/` unless given) | Responsibility | Main exports |
|---|---|---|
| `world.js` | Owns all state, the tick order and command routing | `World` |
| `worker.js` | Worker entry: init, commands, ticks, buffer reuse | none (messages) |
| `host.js` | Page side: starts the worker or runs inline, paces ticks, feeds snapshots | `createSim` |
| `combat.js` | Builds and orders the combat modules, handles combat commands, statistics | `Combat` |
| `units.js` | Unit store, allocation, spatial hashes, danger heat, delayed effects, area damage, shock-wave casualties | `Units`, `rnd`, `rr`, `srnd`, `HP`, `RADIUS`, grid constants |
| `nav.js` | Passability grids, windowed flow fields, road routes | `Nav`, `Field`, `Routes`, `NN`, `N4`, `WIN` |
| `air.js` | Squads, dogfights, attack runs, launches, helicopters, gunships, dropships, missiles, crashes | `Air`, `MODE` |
| `ground.js` | Companies, front lines, soldiers, vehicles, gunnery, road convoys | `Ground`, `GT` |
| `theatre.js` | Battles, landing zones, bases and FOBs, deployments, setup placement, `ops()` | `Theatre` |
| `lift.js` | Transport helicopters, paradrops, drop pods | `Lift`, `HELI_LOAD`, `CARGO_LOAD`, `POD_LOAD` |
| `scramble.js` | Jets taking off: hangar, taxi, runway roll, carrier lift and catapult | `Scramble`, `TAXI`, `DASH` |
| `civ.js` | Pedestrians and traffic | `Civ` |
| `heavies.js` | How combat sees the set-piece units | `Heavies` |
| `ships.js` | Mothership state machine, city beam, crash, orbital laser | `Ships` |
| `director.js` | Automatic battle script | `Director` |
| `src/shared/const.js` | The contract: kinds, capacities, layouts, flags, events, enums, map size | constants |
| `src/shared/emit.js` | Per-tick event buffer | `EventBuffer` |

Neighbours that the simulation calls: `src/structures/destruct.js` (building damage and spatial queries), `src/heavy/sim.js` (colossi, bombers, fleet, artillery), `src/landmarks/bases.js` (`militaryBases`, `blockedCells`), `src/shared/cityutil.js` (terrain height, mask lookup) and `src/city/streets.js` (`streetTrims`).

## 2. How it works
### 2.1 Coordinates, time and scale
- Units are metres and seconds. Y is up. The map runs from `-HALF` to `+HALF` in x and z.
- `yaw` means forward = `(sin yaw, 0, cos yaw)`. The right-hand vector used for formations is `(-cos yaw, 0, sin yaw)`, written in code as `(-hz, hx)`.
- `MAP` (`classic`, `metro`, `mega`) is fixed when the module loads, so `WORLD`, `HALF`, `MASK_N` and all array sizes are constants for the life of the process. The default is `mega`.
- `caps = max(8, round(CAP × q))` per kind. The quality presets in `src/render/env.js` set q to 0.4 (low), 0.65 (med), 1 (high) and 1.5 (ultra).

### 2.2 One tick
`World.step()` runs in this order:
1. Reset the event buffer, then advance `time` and `tickNo`.
2. `director.tick` may add commands.
3. All queued commands are applied. `world.command()` only queues, which guarantees that the events a command emits reach the next snapshot.
4. `shipCtl.tick`: motherships, beam, orbital laser.
5. `combat.tick`, described below.
6. `heavyCtl.tick`: set-piece units.
7. `destruct.tick`: collapses, waves, rubble. Results of `explode()` calls can appear here or on later ticks.
8. `craters()` applies this tick's CRATER events to the simulation's own terrain.
9. Every fifth tick (4 Hz) `ops()` is rebuilt.
10. `stats` is filled in.

`Combat.tick(dt)` runs in this order: `units.begin`, `heavies.refresh`, ground hash, air hash, delayed effects, shock waves, falling masonry (`destruct.crush`), `nav.tick`, `nav.run(5000)`, `air`, `theatre`, `lift`, `ground`, `civ`, a heat top-up under motherships every 20 ticks, statistics.

Decisions are staggered. Movement is integrated every tick, but thinking happens every few ticks, spread by slot number so the cost is even:

| What | Every | Time step used in the decision code |
|---|---|---|
| Fighter and jet `brain` | 3 ticks | 0.15 s |
| Transports, gunships, dropships | 4 ticks | 0.2 s for timers |
| Helicopters | 5 ticks | 0.25 s |
| Ground group `tickGroup` | 5 ticks | 0.25 s |
| Enemy `scan` of a group | 20 ticks | – |
| `soldier` | 5 ticks | 0.25 s |
| Vehicle `driver` and `gunner` | 4 ticks | 0.2 s |
| Pedestrians, car decisions | 8 ticks | 0.4 s |
| Influence map and fronts | 10 ticks | – |
| `Theatre.update` (battles, deployments) | 10 ticks | 0.5 s |
| FOB defence and aura | 8 ticks | 0.4 s |
| Squad pursuit counts | 8 ticks | – |

If you change a stagger you must change the matching time constant, otherwise timers run at the wrong speed.

### 2.3 Worker, page and pacing
`createSim(opt)` starts the worker from a blob that first sets `self.__skyMap`, so both sides agree on the map. If the worker fails, or `opt.inline` is set, the same `World` runs on the page and `client.world` is available (this is how the browser tests look inside).

Messages to the worker are `{t:'init', opt}`, `{t:'cmd', c}` and `{t:'tick', buf?}`. Replies are `ready` (city and caps), `snap` and `err`. Four buffers per tick (units, events, ships, heavy) travel back and forth and are refilled, so a running battle does not create garbage. The page keeps 2 to 4 ticks in hand and slows display time slightly when the worker falls behind. **A snapshot's arrays are valid only while it is `curr` or `prev`**; after that they are overwritten.

### 2.4 The unit store (`Units`)
Every unit lives in a structure of arrays indexed by slot. Each kind owns the contiguous range `off[kind] … off[kind+1]-1`. `alloc(kind)` returns a slot or -1, and `release(i)` frees it and clears its snapshot flags.

| Field | Meaning |
|---|---|
| `st` | 0 free, 1 alive, 2 dying (tumbling, corpse or wreck; still drawn, no longer a target) |
| `kind`, `tm` | Kind, and 1 if alien |
| `gen` | Increased on both `alloc` and `release`. Compare with a stored `tgen` before trusting a remembered target |
| `fresh` | 1 until first written to the snapshot; becomes `FL.NEW` |
| `x y z vx vy vz hp yaw` | State. For vehicles `vx, vz` is only the sideways push from neighbours; their drive speed is `ground.speed` |
| `aim`, `pitch` | Turret or gun yaw in world space, and gun pitch. For pedestrians `pitch` holds walking speed |
| `mode`, `sub` | State numbers whose meaning depends on the kind (table below) |
| `tmr`, `cd`, `t2` | General timers: state, main weapon, second weapon |
| `ph` | Random phase for soldiers, desired turret yaw for vehicles, manoeuvre direction for evading fighters |
| `fire` | Seconds of muzzle flash left; becomes `FL.FIRING` |
| `hurtT` | Set to 3 when damaged and counted down by pedestrians. Only civilians use it (panic) |
| `stun`, `run`, `rx`, `rz` | Soldiers only: seconds knocked down, seconds sprinting away from an impact, and the direction of that sprint in m/s |
| `tgt`, `tgen` | Target slot and its generation. Helicopters and gunships store a ground **group** number instead. Values below -1 encode special targets (missiles: section 2.7; helicopters: `-10 - set-piece slot`) |
| `grp`, `gi` | Group or squad, and the member number inside it |
| `dep` | Deployment slot, for carrier craft only (units inherit it through their group) |
| `ammo` | Missiles left, or soldiers aboard, or dropship cargo type |
| `hero` | Sets `FL.HERO` when 1. Nothing sets it today; it is reserved for a player-controlled unit |

`mode` and `sub` by kind:

| Kind | `mode` | `sub` |
|---|---|---|
| Fighter, jet | `MODE`: 0 formation, 1 pursue, 2 evade, 3 extend, 4 launch, 5 `TAXI` (on the ground, moved by `Scramble`), 6 `DASH` (taken off, racing to the battle alone) | Evasion type 0–5; when dying, 1 = bursts in mid-air |
| Helicopter; gunship and dropship | Helicopter 1 = lifting off its pad. Gunship and dropship 9 = falling from orbit | – |
| Missile | 0–2 guided, 3 cruise, 4 lost lock | 1 = alien |
| Dropship | 0 fly in, 1 descend, 2 unload, 3 climb home | Sorties left |
| Transport | 0 fly in, 1 let down, 2 unload, 3 leave | 1 lands, 0 fast ropes |
| Cargo plane | – | Load at start (sets the length of the drop) |
| Drop pod | 0 falling, 1 landed, 2 opening, 3 emptied | – |
| Soldier | 0 normal, 1 under a canopy, 2 on a rope | 3 = path to its place is blocked; when dying, 1 = thrown through the air, 2 = bounced once |
| Walker | 3 = falling from orbit, otherwise 0 | When dying, 1 = thrown |
| Pedestrian | 1 = panicking | 1 = crossing a junction |
| Car | 1 = panicking, 2 = abandoned | – |

Bookkeeping per kind: `counts` (alive), `lost` (total killed), `nfree` (free slots) and `pend`. **`pend` is the number of units promised to craft, queues or trucks that have not yet appeared.** Always size new orders with `combat.avail(kind)`, which is `nfree - pend`.

### 2.5 Spatial hashes and rasters
- **Ground hash**: 512 × 512 cells of 8 m (`GN`, `GC`), rebuilt every tick, linked through `next[]`. It holds alive ground kinds, civilians, trucks and pods.
- **Air hash**: 64 × 64 × 18 cells of 64 m (`AN`, `AC`, `AY`). It holds alive aircraft but not missiles.
- **Both hashes wrap every 4096 m**, so their size does not depend on the map. Two units 4096 m apart can share a cell. Every user must check the real distance, and all of them do.
- **Heat** (`HN × HN`, 64 m cells, not wrapped): recent danger. Explosions and firefights add to it, it fades by 4.5% every 10 ticks, and it is capped at 12. Civilians flee from it.
- **Influence** (`ground.inf[team]`, same 64 m cells): sum of group strengths, half as strong in the eight neighbouring cells. It drives surges, retreats, landing-zone choice and target choice.

### 2.6 Damage
- `hurt(i, dmg, vx, vy, vz)` lowers health. `kill` sets the dying state, counts the loss, emits `UNIT_DEATH` and calls the module's `onKill`, which decides how the unit falls.
- `later(seconds, type, target, x, y, z, dmg, r, a, b, c)` schedules an effect so that damage lands when the visible shot arrives. Types: 0 direct hit on a unit (ignored if its generation changed), 1 explosion (`r` radius, `a` building damage, `b` explosion kind, `c` visual radius), 2 spark (`r` size, `b` material), 3 mothership hit, 4 set-piece hit. The pool has 16,384 entries. The longest delay is 6.3 s, and longer ones are shortened to that.
- `boom` is an explosion with visuals, unit damage, optional building damage and heat. `blast` is unit damage only. `chip` is building damage only, limited to a budget of about 26 calls per second with bursts of 10.
- `blast` damage falls linearly to 25% at the rim. It uses the ground hash up to 160 m. **Aircraft are only affected when the radius is 40 m or more.** Above 160 m it checks every unit. Every `blast` also reports to `theatre.hitBase`.
- **Infantry in a blast** (`_inf`) has its own rules. The lethal reach is larger than `r` (`reach()`: about 1.45 r + 1.2 for small shells, 1.4 r up to 14 m, 1.22 r up to 40 m). Damage falls to 15% at that reach. The dead are thrown away from the centre, survivors are knocked down for 0.9–3 s (`stun`: they neither move nor shoot), and men up to 5–26 m beyond the reach drop or sprint away (`run`).
- **Thrown bodies** carry `FL.FLUNG | FL.DYING`: ballistic flight at 16 m/s² gravity, `aimPitch` is the tumble angle, walls stop them, they bounce once and become ordinary corpses. The spin is chosen so that the angle on landing is a whole number of turns plus the angle at which the renderer lays that slot's corpse (`lieOf` in `ground.js` repeats the renderer's rule; change both together).
- **Vehicles** that survive a heavy hit are shoved, twisted a little and hop. Wrecks are thrown up to about 3 m high and turn while flying. They have no pitch or roll in the snapshot, so they cannot be shown upside down.
- `wave(x, z, maxR, dur, strength)` starts the city-killer front. As the ring passes, each unit dies with probability `strength × (1.25 − 0.75 × distance/maxR)`, reduced for walkers and aircraft. High aircraft are spared.

### 2.7 Air war
**Squads.** Fighters fly in squads of up to 28 (smaller at low caps) and jets in tens. A squad has an invisible *guide* that steers on smooth curves and records its last 64 positions, one every 3 ticks. Members fly to slots placed along that recorded trail (`slot()`): jets in a V, aliens in a rotating double helix. That is what makes ribbons and flocks flow like birds. Squads can also follow another squad's trail as *wings* (`join`, up to 5 followers for aliens and 6 for jets). Depleted squads merge, and aircraft without a squad are adopted.

**Missions** (`ms`, chosen in `mission()`): 0 transit, 1 hunt a squad, 2 swirl around a point, 3 strafe ground units, 4 raze a building, 5 assault a mothership, 6 attack a set-piece unit. Attack missions have three phases (`mph`): approach, run, break away. When a mission ends, a squad has an 82% chance of trying to join a wing before choosing a new mission of its own.

**Dogfights** (`brain()`). In formation, a member may acquire a target from the hunted squad or a nearby enemy ahead of it. At most two pursuers take one target, and only part of a squad may be engaged at a time.
- *Pursue* leads the target inside gun range and lags when overshooting. It fires when within 400 m and pointing within about 14 degrees.
- *Evade* is one of six moves: break turn, barrel roll, jink, dive between towers, high yo-yo, scissors.
- *Extend* runs away for speed, then the aircraft rejoins its formation.
- Every aircraft also separates from neighbours, looks ahead over the skyline, tries both sides of an obstacle, and avoids mothership hulls.

`fighters()` integrates flight every tick with limits on turn rate and acceleration. Roll is never wrapped, because the renderer interpolates it.

**Launches.** Alien fighters pour out of mothership bays one after another once the bay is at least 35% open. Without a ship they dive from 4300 m, from all sides, as ingress formations.

**A wave of jets** (`cmdJets`) has three parts, each with its own deployment record:
- `carrier`: up to 10 (8% of the wave) ride a deck lift and leave the two catapults, one every 0.95 s, when the carrier is alive.
- `scramble`: up to 24 (12%) leave the hangars of the nearest airfield that is not lost, taxi out in pairs and roll with afterburner, a pair about every 0.5 s. In the air both groups fly as `DASH` until 1000 m from the goal, then join a squad.
- `ingress`: the rest starts in V formations 6000 m from the fight (4600 m on classic), on the bearing that lies furthest outside the map, at 640 m/s. The guide brakes at 84 m/s² to 215 m/s and the formation breaks up 900 m from the goal (mission `INGRESS`; members sit exactly on their slots, see `ride`).
With `x, z` the wave goes to that point, otherwise to a focus of the war.

**Damage and crashes.** Below 34 health an aircraft burns and slowly dies. A shot-down craft spirals (`fall`) until a ray hits a building or the ground, then `crash` calls `destruct.explode`. About 30% of small craft burst in mid-air instead.

**Other aircraft.** Helicopters stay low, orbit a ground group at 150–225 m and use a machine gun and guided rockets. Gunships skim the rooftops and fire a ray at ground groups and bolts at aircraft. Dropships fly up to 3 sorties to landing zones chosen by `Theatre.spot`. `dropBrain` picks a cargo type per sortie: 0 troops (62%), 1 hover tanks with troops (22%), 2 walker with troops (16%).

**Missiles** use `tgt` as a code: 0 or more is a unit slot, -1 is a point stored in `air.dx/dy/dz`, -2 to -4 is mothership 0 to 2, and -100 and below is set-piece slot `-100 - tgt`. A fighter that is evading can break the lock.

**Shared scratch arrays.** `air.ax, ay, az, dx, dy, dz, ds, per, rr, roll` cover all slots and mean different things per kind. For example `dx, dz` is the wanted direction for fighters, the landing zone for dropships and transports, and the target point for missiles. For helicopters `dz` doubles as the wanted yaw.

### 2.8 Ground war
**Battles** (`theatre.js`). There are 8 battle slots, each with a stable increasing `id`. A battle has a centre that drifts with the fighting (at most 480 m from where it began), a name taken from the nearest objective, a direction `ux, uz` towards the human rear (nearest base), strengths, heat and trend. It also owns its navigation fields and a road route tree.
- A command with a point uses a battle within 380 m, or creates one there.
- A command without a point goes to the battle that most needs that team, and only creates one (`site()`) when none exists.
- `update()` opens further battles by itself when both sides have troops and there are more than about `3200 × q` per existing battle, up to 3 (2 when q is 0.45 or less).
- A battle closes after a quiet period (14 to 45 s) once one side has nearly nobody there and nothing is on its way.

**Arena and foci.** `foci` lists every live ship and battle with a weight, and `arena` is the hottest one with some stickiness. Aircraft, traffic and new battles gather around these. This keeps the war concentrated on big maps.

**Groups** (`ground.js`). Up to 1400 groups hold up to 64 members each: companies of 48 soldiers, tank platoons of up to 5, and so on. A group has an *anchor* that moves, and members keep their place relative to it. The anchor leaves a trail of 48 points every 4 m, so columns bend around corners like real columns. States:

| State | Behaviour |
|---|---|
| 0 MARCH | Follow the enemy field if an enemy is near, otherwise the battle field, otherwise the road route |
| 1 ENGAGE | Deploy into a line 17 wide, exchange fire, and advance, assault or stand by local strength |
| 2 RETREAT | Fall back away from the enemy for 4–8 s, when outnumbered about 2.5 to 1 |
| 3 HOLD | Wait at the objective, then look again |
| 4 FORM | Still landing (parachutes, ropes, falling walkers) |
| 5 DUG | Placed or guarding. Does not advance. Setup units (`dug` = 2) later join a fight within 750 m |
| 6 HOME | Empty trucks drive back and disappear away from the fighting |

In ENGAGE every 2.5–5 s the group compares own and enemy influence and sets `adv`: 0 stand, 1 advance, 2 move to get line of sight, 3 assault. That comparison is why front lines surge and shift. Half the line covers while the other half moves.

**Soldiers** walk to their place in the formation, separate from neighbours, slide along walls, and shoot at members of up to four nearby enemy groups. Every ninth member carries a launcher. **Vehicles** follow the trail as a road column with the turret turning independently, and deploy side by side in combat. Shells that miss hit the buildings behind the target.

**Reinforcements never simply appear**, except in setup:

| Method | How it works | First arrival after the order |
|---|---|---|
| `fob` | Squads leave the doors of a forward base within 560 m of the target | 1.5 s |
| `paradrop` | Cargo planes start 3500 m out at up to 518 m/s, slow to 118 m/s, sink to drop height and fly one straight pass, 96 soldiers each | 11 s |
| `airlift` | Transports lift off from base pads within 3800 m, otherwise start 2700 m out over the lowest skyline; up to 318 m/s far away, 88 m/s near, 48 soldiers each | 19–21 s |
| `convoy` | Vehicles start on the road at the base gate, or 860–920 m along the route, using up to 3 approach roads. Trucks unload 24 soldiers each | 29–48 s |
| `pods` | Alien pods fall for about 3.4 s and open about 2 s later, 22 troops each | not timed separately |
| `dropship` | From a mothership, 60 to 108 troops per troop sortie | not timed separately |

The arrival times are the first sign of landing in `test/c_ops.mjs` across several runs on all three maps.

`cmdTroops` splits an order: 28% from a FOB if one is near, then 44% by airlift and 32% by paradrop (both rounded up to full loads), and the rest by road.

**Landing zones.** `Theatre.spot` tries 26 candidate points and scores open sky, distance from other recent landing zones and local enemy strength. The result's `ob` is the number of obstructed directions; transports land when it is 1 or less and use ropes otherwise.

**Forward bases (FOBs).** `cmdFob` asks `destruct.convertible(x, z, 60)` for a suitable building, puts a guard at the doors and adds a base of kind `fob`. It fires from its windows, heals nearby human ground units and is a preferred alien target. Health follows how much of the building still stands: it falls to 0 when 40% of the starting share is left. At most 6 may exist.

**Setup phase.** While `theatre.setup` is true, `place` creates whole battalions at once, already in line. Artillery is placed as two deployed batteries at the point itself. `clearPlace` removes battalions, artillery and forward bases (with their guards) made during setup.

**Bases under fire.** `bases[].hp` of army bases and airfields falls with every explosion inside the base (at most 5% per second; about 9000 damage units for an army base, 13000 for an airfield, scaled by q), with shock waves (a city beam nearby destroys it), and by 0.8–2.8% per second while aliens hold the ground. At 0 the base is `lost` for good: `nearBase` skips it, nothing takes off or departs there. With every base lost, convoys come from the nearest highway entry (`edge()`). Setting `hp = 0` from outside has the same effect. Alien fighters do not aim at bases on purpose.

### 2.9 Navigation
- `b4` is a 4 m raster with 2 bits per cell: 0 open, 1 building, 2 water or outside, 3 landmark (never opens). `blocked()` reports 3 as 1.
- `ci` and `cv` are 8 m cost grids for infantry and vehicles; 255 is impassable. Roads are cheapest, so armies prefer streets.
- A `Field` covers a window of 264 × 264 cells (about 2.1 km) centred on a battle, with one direction per cell: 0–7 a neighbour, 254 the goal, 255 unreachable. Fields are solved with Dial's algorithm, 5000 cells per tick, one at a time from a queue.
- Each battle has six fields: two that lead to the battle and four "enemy" fields (per team and vehicle class) that lead to the nearest enemy group and also store distance.
- `Routes` keeps shortest-path trees over the road graph for marches outside a window. It is also solved a little per tick and refreshed because bridges fall.
- When buildings fall, `destruct.navDirty` lists rectangles. `nav.tick` refreshes them and raises `nav.ver`, and battles ask for new fields later.

### 2.10 Civilians
Pedestrians walk along sidewalks and wander in parks. Cars follow lanes with spacing, signals and curved turns. Both panic when local heat is high, and cars may be abandoned or burn. On the big maps `roam()` moves a few civilians per tick from places where nothing happens to the area around the arena. New civilians are only added while no alien fighters or troops are alive.

**Street life follows the viewer.** The page sends `{cmd:'eye', x, z, d}` twice a second (point looked at, distance to it; not queued, not a battle command). `Civ.crowd()` keeps up to 1,500 pedestrians and 330 cars (70 % and 45 % of the caps at most, about half that in wartime) within about 125 to 380 m of that point and fills it from civilians far out of sight, 12 to 32 per tick. Low cameras only get new people at the rim of the view (`unseen`). The totals do not change, so the cost does not either. Test: `lead_streets`, pictures: `lead_street_view`.

### 2.11 Set-piece units
Colossi, bombers, the fleet and artillery live in `world.heavy` and are simulated by `src/heavy/sim.js`. `Heavies` is a thin adapter: `refresh()` lists live targets per team each tick, `pos(i)` and `aim(i)` return points **through `this.x, y, z, r`**, `near` and `pick` choose targets, `shoot` fires a visible shot with delayed damage, and `hit` forwards damage to `heavyCtl.damage`.

### 2.12 Motherships and the orbital laser (`ships.js`)
Up to 3 ships exist (`MAX_SHIPS`). States are in `SHIP_STATE`:

| State | What happens |
|---|---|
| ARRIVING | 24 s glide from `HALF + 3150` m away at 1900 m altitude down to hover height. Bays begin opening at 80% |
| HOVER | Stays at least 560 m up and 210 m above the highest roof below. Slides to a new target at up to 62 m/s. In automatic mode it picks a new place after 70 s |
| CHARGING | 7.5 s of opening, then 0.4 s |
| FIRING | 7 s beam. At 1.25 s the shock wave starts: 680 m radius over 9.5 s, plus a crater and a huge explosion. A cooldown of 28 s follows |
| CRASHING | Starts when hull reaches 0. The ship tilts, burns, sinks and destroys roofs below it. On impact a 610 m wave follows |
| WRECK | Stays; its place can be reused by a new ship after 40 s |

A ship has 42,000 shield and 62,000 hull points. The shield recharges over 120 s once the ship has not been hit for 12 s. Hits from combat are multiplied by 0.4 in `Air.shipHit`. `pick()` scores targets by how much still stands (`value()`), avoids other ships by 1080 m and favours the centre for the first ship.

The orbital laser warns for 2.6 s, then burns for 3.4 s. Without a point it targets the weakest hovering ship and removes 30% of a full ship's combined shield and hull, spread over the burn. If there is no ship it targets the densest alien ground force. With a point it always strikes the ground. At most 6 strikes can be active.

**Nuke.** `nuke()` aims at the ground, unless a mothership hangs above the target (within `SHIP_R`): then the warhead follows its hull (`onHull`) and strikes it. No shock wave reaches the city; aircraft within 260 m die. Energy, from the existing values: E = 0.34 x (42,000 + 62,000) = 35,360. The shield always breaks and absorbs the share of E that it has of the ship's full strength, so the hull loses `E x (1 - shield / 104,000)`: 21,080 through a full shield (34 %), 28,220 through half (46 %), 35,360 without (57 %). In Defense mode every strike is one of three hits instead. Test: `lead_nuke_ship`, pictures: `lead_nuke_ship_view`.

### 2.13 The director
`Director` only sends commands. `setAuto(true)` builds a timed opening, then keeps both sides supplied. If a mothership is already present the opening is compressed: orders start at once and the last one follows after 30 s.

Opening from an empty sky, in seconds: mothership 2; anti-air 9; jets 10 and 15; fighters 21 and 26; laser 30; fighters 32; armor 38; troops 44; helis 44; gunships 49; alien landing 45; pods 53; troops 55; artillery 55; jets 58; fleet 64; colossus 80; bombers 108.

After the opening:
- Every 5 s it tops up any side below a share of its cap: fighters, jets and both infantries below 55%, tanks below 50%, helis and gunships below 40%, anti-air below 30%.
- City beam: first about 125 s after the opening ends, then every 85–130 s. Orbital laser: first after 75 s, then every 38–68 s, with a 40% chance of a pair. A random set-piece: first after 60 s, then every 28–52 s. Another mothership: first after 110 s, then every 130 s while fewer than 3 are active.
- With no ship left it announces a human win once and calls the next ship within 45 s.

## 3. Interfaces
### 3.1 World
`new World({ seed, units, city?, bin? })`. `units` is q. `city` is a ready city object and `bin` a packed one; otherwise the city is generated.

Call `world.command(object)` and `world.step()`. Read `U`, `ships`, `heavy`, `events.data` with `events.n`, `ops`, `stats`, `time`, `tickNo`, `off`, `caps`. Modules are `destruct`, `combat`, `shipCtl`, `heavyCtl` and `director`. `world.damageShip(i, dmg)` damages a mothership.

### 3.2 Commands
Send `{ cmd, n?, x?, z?, ... }`. `n` is a count and `x, z` a point in metres; a point counts only if both are finite. Defaults are shares of the caps and are limited by what is free.

| Command | Arguments | Effect |
|---|---|---|
| `fighters` | `n` | Alien fighters, default 32% of cap. Ignores a point |
| `gunships` | `n` | Default 20%, at least 4. Ignores a point |
| `alienGround` | `n`, `x, z` | Dropships (default 40%, at least 2) plus pods (6%, at least 3) and falling walkers (2.5%, at least 1). `n` counts dropships only |
| `pods` | `n`, `x, z` | Pods, default 11%, at least 6 |
| `jets` | `n`, `x, z` | Default 32%. With a point the wave goes there |
| `helis` | `n`, `x, z` | Default 22%, at least 4 |
| `troops` | `n`, `x, z` | Default 30%. **Without a point it is ignored while more than 35% of the cap is already on its way** |
| `armor` | `n`, `x, z` | Tanks (default 16%, at least 5) and APCs (18%, at least 4). With `n`, APCs are half of `n`, at least 4 |
| `aa` | `n`, `x, z` | Default 20%, at least 3 |
| `missiles` | `n`, `x, z` | Cruise missiles, default `round(28 × min(1, 1.3q))`, at least 10. Without a point they go to the densest alien force |
| `fob` | `x, z` required | Convert a building within 60 m. Fails silently if there is none or six already exist |
| `setup` | `on` | Start or end the planning phase |
| `place` | `what, x, z, yaw?` | Only during setup. `what` is `infantry`, `armor`, `aa`, `mech` or `artillery`. `yaw` defaults to facing the map centre |
| `clearPlace` | – | Only during setup. Removes placed battalions, artillery and forward bases |
| `mothership` | `x, z` | Next free ship, optionally to a point |
| `laser` | `x, z` | City beam from the best or nearest ship. Calls a ship if none can fire |
| `orbital` | `x, z` | Orbital laser |
| `colossus`, `bombers`, `artillery` | `x, z` | Set-piece units, handled by `heavyCtl` |
| `fleet` | – | Naval group, handled by `heavyCtl` |
| `auto` | `on` | Director on or off. `{cmd:'auto'}` without `on` turns it **off** |

Unknown commands are ignored. Battalion sizes for `place`, with counts multiplied by `max(0.3, q)`: infantry 10 × 48; armor 4 × 5 tanks and 2 × 4 APCs; aa 4 × 4 vehicles and 2 × 48 soldiers; mech 4 × 4 APCs and 5 × 48 soldiers.

### 3.3 Snapshot
`world.U` has 8 floats per slot (`STRIDE`):

| Layout | 0–2 | 3 | 4 | 5 | 6 | 7 |
|---|---|---|---|---|---|---|
| Air (fighter, jet, cargo, missile) | x, y, z | roll | vx | vy | vz | flags |
| Hover (heli, transport, gunship, dropship) | x, y, z | yaw | vx | vy | vz | flags |
| Ground (including pods) | x, y, z | aim yaw | body yaw | speed | aim pitch | flags |

Flags are in `FL`. A slot with `ALIVE` not set must not be drawn. `NEW` means "do not interpolate from the previous snapshot". `y` is the feet or wheels for ground units. A landed transport sits 2.1 m above ground, and a pod's `y` is ground level.

`world.ships` uses the `SH` indices, 16 floats per ship. Its `STATE` uses `SHIP_STATE`.

### 3.4 Events
Twelve floats each: `[type, x, y, z, a, b, c, d, e, f, g, delay]`. Every type and its fields are documented beside `EV` in `const.js`. `EV_MAX` is 24,000 per tick and extra events are counted in `events.dropped`. Per-tick limits inside the combat code: 1500 shots, 260 explosions from `boom`, 260 deaths, 200 sparks, 60 shield hits.

Combat emits SHOT, MUZZLE, EXPLOSION, SPARK, UNIT_DEATH, FIRE, SPLASH, DUST, CRATER, SHIELD_HIT and CALLOUT. Ships emit SHIP_STATE, BLASTWAVE, ORBITAL, CRATER, EXPLOSION, DUST, SHIELD_HIT and CALLOUT. Building events come from `Destruct`.

### 3.5 `ops()`: what the page needs to find the fighting
```
{ setup: bool,
  battles: [{ id, name, x, z, r, humans, aliens, heat 0..1, age s, trend -1..1 }],   // up to 8, hottest first; trend > 0 = humans winning
  deploys: [{ id, team 0|1, what, method, x, z, tx, tz, n, state, eta s }],           // up to 24, newest first
  bases:   [{ id, kind 'army'|'airfield'|'fob', name, x, z, r, b, hp 0..1 }] }         // b = building index of a FOB, otherwise -1
```
`what` is `troops`, `armor`, `aa`, `helis`, `jets`, or a `place` type. `method` is `convoy`, `airlift`, `paradrop`, `pods`, `dropship`, `fob`, `placed`, and for jets `scramble`, `carrier` or `ingress`. `state` is `inbound`, `landing`, `moving`, `fighting` or `done`; `landing` means "taking off" for jets. `x, z` is where the deployment is now and `tx, tz` where it is going. Ids are never reused. A deployment disappears about 15 s after it is done, or after 300 s once it is on the ground. In the worker, `ops` is sent only on ticks where it was rebuilt, and `host.js` repeats the last one in between.

### 3.6 Statistics
`world.stats`: `humans, aliens, air, ground, civ` (alive), `humanLost, alienLost` (soldiers and craft; transports, cargo planes and trucks count for humans, pods do not count), `razed, cellsDead, deadFrac` (buildings), and `ms, msCombat, msDestruct`. `msCombat` includes the set-piece units.

### 3.7 `Combat` methods for other modules
| Call | Use |
|---|---|
| `wave(x, z, maxR, dur, strength)` | Casualties of a shock wave. Pair it with `destruct.startWave` and an `EV.BLASTWAVE` event |
| `blast(x, y, z, r, dmg)` | Area damage to units plus heat |
| `heat(x, z, amount)` | Frighten civilians |
| `alive(kind)`, `reserve(kind)`, `avail(kind)` | Counts; use `avail` to size orders |
| `densest(team)` | `{x, z, s}` of the strongest concentration, or null |
| `front()` | `{x, z, s}` of a random contact point, or null |
| `fieldDensity(team, x, z)` | Strength at a point (1 = one human soldier) |
| `launching` | Alien fighters still queued in the bays |
| `counts`, `lost` = `killed`, `prof` | Arrays per kind (`killed` is the same Int32Array as `lost`: deaths since the start, never reset, soldiers aboard lost craft included), and milliseconds per stage |
| `theatre.outcomes` | Queue of finished battles `{id, name, winner, x, z}`; `winner` 0 humans, 1 aliens, -1 undecided. Only battles where both sides fought. The reader empties it; it holds at most 32 |
| `theatre.bases[]` | `hp` 0..1 and `lost`, see "Bases under fire" |
| `theatre.nearBase(x, z, kind?)` | Nearest usable base, or the highway entry when none is left |

### 3.8 What the simulation needs from `Destruct`
`topAt(x, z)` (highest roof or ground), `walkHeight(x, z)`, `blocked(x, z)`, `at(x, z)` (building index or -1), `raycast(...)` (result in `destruct.hit`, overwritten by the next call), `explode(x, y, z, r, dmg, dx, dy, dz, cause)`, `beam`, `startWave`, `convertible`, the lists `navDirty` and `crush`, and the arrays `alive`, `hp` and `off`.

## 4. Tuning knobs
### 4.1 Size of the war
| Knob | Where | Now | Effect and range |
|---|---|---|---|
| `CAP` | `const.js` | see file | Slots per kind at q = 1. The total times the largest q must stay below 65,536, a renderer limit. Today ultra uses about 46,700 |
| `units` per preset | `src/render/env.js` | 0.4 / 0.65 / 1 / 1.5 | Overall scale and main cost |
| Default order sizes | `cmd*` in `air.js`, `ground.js`, `lift.js`, `combat.js` | section 3.2 | How much one tap brings |
| Director top-up shares | `director.js`, end of `tick` | 0.3–0.55 | How full both sides are kept |
| `want` and `3200` | `theatre.js` | 3 battles (2 at small scale) | More battles spread the armies thinner |

### 4.2 Unit strength
`HP` in `units.js`:

| Humans | HP | Aliens | HP |
|---|---|---|---|
| Soldier | 40 | Trooper | 120 |
| Tank | 520 | Walker | 3400 |
| APC | 300 | Hover tank | 520 |
| Anti-air | 240 | Fighter | 150 |
| Truck | 130 | Gunship | 1500 |
| Jet | 95 | Dropship | 1800 |
| Helicopter | 420 | Pod | 700 |
| Transport | 620 | | |
| Cargo plane | 1000 | | |

Pedestrians have 10 and cars 45. Tables at the top of `ground.js`, indexed by group type (`GT`): `GSPD` speed, `GRNG` range at which a group engages, `GSTR` strength per unit used for surge and retreat decisions, `YRATE` turn rate, `VACC` acceleration. **If you change a unit's real strength, change `GSTR` too**, otherwise armies misjudge their chances.

### 4.3 Weapons
| Weapon | Where | Damage | Hit chance | Rate and range |
|---|---|---|---|---|
| Human rifle | `rifle` | 24 | 0.15 near, falling with distance | every 0.8–1.7 s, 82 m |
| Alien rifle | `rifle` | 26 | 0.115 near; halved against dug-in groups | same, 88 m |
| Launcher (every 9th soldier) | `rifle` | 95 / 150 vehicle / 260 walker, 3–4 m | explosion | every 8–15 s |
| Vehicle machine gun | `gunner` | 32 soft, 9 hard | 0.34 × (1.2 − d/140) | every 0.35–0.9 s, 125 m |
| Tank gun | `gunner` | 175, 6 m | 38% aimed to miss | every 3.6–6 s |
| Hover plasma | `gunner` | 85, 4.2 m | 38% aimed to miss | every 1.6–2.8 s |
| Walker ray | `gunner` | 170, 7.5 m | 38% aimed to miss | every 2.2–3.8 s |
| Anti-air gun | `flak` | 48 | 0.13 | every 0.2–0.4 s, about 620 m |
| Jet cannon | `gun` | 38 | 0.27 × (1 − d/700) | every 0.16–0.32 s, 400 m |
| Fighter bolts | `gun` | 34 | 0.20 × (1 − d/700) | every 0.22–0.4 s, 400 m |
| Homing missile | `missiles` | 100 air; 170 in 7 m ground | guided | 4 per jet, 200–800 m |
| Cruise missile | `missiles` | 460 in 17 m, building 330 in 12 m | always near the point | command |
| Helicopter gun | `helis` | 34 | 0.4 | every 0.25–0.6 s, 330 m |
| Gunship ray | `gunBrain` | 150, 6.5 m | explosion | every 3–6 s, 330 m |

Jet and fighter hit chances are multiplied by 0.55 against an evading target and by 1.15 otherwise. Rifle fire is weaker against vehicles and while running.

### 4.4 Other
| Knob | Where | Now | Effect |
|---|---|---|---|
| `CRUISE, VMAX, VMIN, TURN, GTURN, ACC, KA` | `air.js` | per team | Speed and agility. The turning difference is what makes aliens feel superior |
| `HELI_LOAD, CARGO_LOAD, POD_LOAD`, `TRUCK_LOAD` | `lift.js`, `ground.js` | 48 / 96 / 22, 24 | Soldiers per craft |
| Troop split 0.28 / 0.44 / 0.32 | `cmdTroops` | – | FOB, airlift, paradrop shares |
| Flak against transports | `flakFrom` and its callers | 0.07 per decision, 0.4 hit, 130 damage | A chance of 0.16 destroyed about half of all transports |
| Corpse and wreck time | `onKill` in `ground.js` | 12–22 s, vehicles 30–50 s, walkers 60 s | Shorter frees slots faster. It speeds up automatically when slots run low |
| `WIN` | `nav.js` | 264 cells | Larger windows cost memory and time |
| `nav.run(5000)` | `combat.js` | cells per tick | Lower smooths the tick, higher refreshes fields sooner |
| `SHIELD, HULL, ARRIVE, CHARGE, FIRE, WAVE_R, WAVE_T` | `ships.js` | 42000, 62000, 24, 7.5, 7, 680, 9.5 | Mothership toughness, pacing and destruction |
| Cooldown after a beam | `ships.js`, `m.cool = 28` | 28 s | Minimum gap between beams of one ship |
| Orbital strike | `orbital()` | 2.6 s warning, 3.4 s burn, 24 m, 30% | Four strikes at full effect bring down a fresh ship |

## 5. How to extend
### 5.1 Change army sizes or balance
1. For more units, raise the `units` value of a preset first, then `CAP` for one kind. Check the 65,536 limit and tick time (section 8).
2. For a different balance, prefer hit chances and rates over health, because health also changes how long corpses occupy slots. Keep `GSTR` in step.
3. Run `c_sim` in automatic mode for at least 240 s and compare the `lost H … A …` numbers over time. The design is that aliens win one to one and humans win by numbers.

### 5.2 Change arrival times
- Transports: `HELI_FAR`, `PAD_R` and the speed curve `heliV` in `lift.js`, the approach slope `d * .62`, and unloading at 11 soldiers per second in `transports`.
- Jets: `FAR`, `VIN`, `DEC`, `REND` in `air.js`; take-off timing in `scramble.js`. Helicopters: 2900 m and the dash speed in `cmdHelis` and `helis`.
- Paradrop: `CARGO_FAR` and `cargoV` in `lift.js`, 28 jumps per second in `cargo`, and descent speeds in `dropIn`.
- Convoys: 860 m in `tickSpawn`, `GSPD` for trucks, and the 1.7 road factor in `tickGroup`. Moving the start closer makes vehicles appear in view.
- Pods: `T = 3.4` in `tickPods`.
- Update the `eta` passed to `newDep`, because the page shows it. Measure with `c_ops`.

### 5.3 Add a command
1. Handle it in `Combat.command`. For ship or set-piece commands, also add its name to the routing in `World._command`.
2. If it brings units, reserve them: raise `U.pend[kind]`, create a deployment with `theatre.newDep`, and lower both `pend` and `dep.board` as the units appear **and on every failure path**.
3. Add a button in `COMMANDS` and an icon in `I` in `src/ui.js`. If it takes a point, add it to the tap menu too. If it brings ground forces, add it to `COMMAND` in `src/core/track.js` so the camera can offer to follow it.
4. For a message, add an `MSG` number and its text in `TEXT` in `src/ui.js`.
5. Optionally let the director use it. Test it with `test/r_cmd.mjs` or `test/lead_cmd.mjs`.

### 5.4 Add a weapon
1. Add a `SHOT` number at the end of the list in `const.js`. Reuse an existing one if the look is close.
2. In the firing code: choose hit or miss, call `U.shot(from…, to…, kind, speed, hits)`, and schedule the effect with `U.later(distance / speed, …)`. Add `EV.MUZZLE` for large guns.
3. If the shot can hit buildings, call `destruct.raycast` first and shorten the shot to `destruct.hit`. Pass building damage through `later` type 1 so the budget applies.
4. Draw it in the SHOT and MUZZLE cases of `src/fx/fx.js`, and add a sound to `GUN` in `src/audio/audio.js`. That file loops over 10 shot kinds, so raise the limit.
5. Measure the number of events per tick with `c_sim`.

### 5.5 Add a unit kind from end to end
1. **`const.js`**: append to `K` and `KIND_NAME`, raise `KIND_COUNT`, and append to `CAP`, `TEAM` and `IS_AIR`. Always append; other files use kind numbers directly.
2. **`units.js`**: append to `HP` and `RADIUS`. Make sure `buildGround` or `buildAir` covers the new slot range, otherwise nothing can hit it.
3. **Behaviour**: for a ground unit add a `GT` type and a value to **every** table at the top of `ground.js` (`GKIND, GTEAM, GSPD, GRNG, GSTR, YRATE, VACC`), then call `troops` or `vehicles` for it in `Ground.tick` and add its weapon to `gunner`. For an aircraft write an update loop like `helis`, write the snapshot layout from section 3.3, and call it in `Air.tick`.
4. **Death**: check `onKill` in `air.js` or `ground.js`, `fall` and `crash` (aircraft count as large by kind number), and the wreck flag list in `corpse`.
5. **Arrival**: a command, a deployment and `pend`.
6. **Statistics**: `Combat.stat` lists kinds by hand.
7. **Drawing**: add an entry to `SPEC` in `src/units/models.js` (model function, size, animation class `CLS`, far model, tint, joints). `src/units/render.js` builds its buckets from `SPEC`.
8. **Effects and sound**: the vehicle dust and track list in `src/fx/fx.js` and engine loops in `src/audio/audio.js`.
9. **Page**: the count list of a button in `src/ui.js`, and `CARRIER` and `_scan` in `src/core/track.js` for tracking and the map.
10. **Tests**: `c_viz.mjs` needs a colour in `col`. Then run section 8.

### 5.6 Give the player direct control of a unit
This does not exist yet. The structure allows it, and the following is a suggestion that has not been tried.
1. Add commands `possess {slot}`, `input {…}` and `release`. Send input as the latest state, at most once per tick, not as single key events.
2. In the simulation store the slot **and its generation**, and drop control when `gen` differs or `st` is not 1. Set `U.hero[i] = 1`; the snapshot then carries `FL.HERO`.
3. Skip the unit's own decisions and write what they would have written, so physics and collision stay shared. For fighters replace `brain` by setting `air.dx, dy, dz` and `ds`. For soldiers replace `soldier` by setting `vx, vz, yaw, aim` and keep the wall test from that function. For vehicles replace `driver` by setting `ground.wspd, ground.wyaw` and `U.ph`.
4. Take the unit out of its formation with `air.leave(i)` or `ground.leave(i)`. Check the code that follows: `brain` adopts fighters without a squad, and `driver` stops vehicles without a group.
5. Run the hero's step every tick instead of every third to fifth.
6. Expect at least 100 ms of delay, because the page keeps 2 or more ticks in hand. For good handling, predict the hero's movement on the page and correct it gently from snapshots.
7. For a street-level character, `nav.blocked` is a 4 m raster and too coarse. Collide with `destruct.raycast` and `destruct.solidAt`.

## 6. Invariants and traps
**Must stay true**
- No imports of Three.js and no page access anywhere under `src/sim`.
- Slots never move. Renderer, camera and sound remember slot numbers.
- Never trust a stored target without comparing `gen` and `st`.
- Commands are applied only inside `step()`.
- `counts` changes only in `alloc`, `kill` and `release`.
- Every rise of `pend` needs a matching fall on success, on loss and on failure. A leak permanently shrinks that side.
- Positions and velocities must be smooth. After a teleport set `fresh[i] = 1`. Roll and yaw must not jump by more than half a turn between ticks.

**Traps already hit**
- **Map size.** `MASK_N` is 3328 on mega and not a power of two, so `& 1023` and `>> 10` are wrong. The old code assumed 1024 in many places.
- **Wrapped hashes** return units 4096 m away. Check the distance.
- **`Uint16` distances use 65535 as "unreachable".** Compare with `< 65000`, never with a larger number such as 1e9.
- **`Heavies.near()` leaves `x, y, z` at the last slot it looked at**, not at the result. Call `pos(h)` afterwards. The same style of output variables is used by `nav.ox/oz`, `air.sx/sy/sz`, `air.lx/ly/lz` and `destruct.hit`; copy them before calling anything else.
- **Craters.** `World` applies CRATER events to the terrain. Applying them in combat as well digs twice.
- **Line comments in long lines.** Much code is written as long single lines. Use `/* */` inside them; `//` silently disables the rest of the line.
- **`auto` needs `on: true`.**
- **Order without a point** must reuse existing battles. When each order created its own, armies scattered into empty places.
- **Transports crashed into towers** on the big maps: 21 were lost over two troop orders in one test, against 1 to 3 after the fix. `lift.ahead()` now looks 4 s along the path, the approach over the lowest skyline is chosen from six directions, and a transport close to its landing zone climbs instead of crashing.
- **Full-map enemy fields caused large time spikes.** Windows around battles replaced them. A bounding box around the armies was an intermediate step and is no longer in the code.
- **One war centre as the average of all ships and battles** lies in the middle of nowhere on a large map. The hottest focus is used instead.
- **The renderer packs the slot into 16 bits**, hence the 65,536 limit.
- **Battle slot numbers are reused, ids are not.** Groups store both `bt` and `bid` for that reason.


**Rehearsal exception:** `main.js` passes `rehearse: false` on touch devices that do not report `deviceMemory` (iPhones) when the map is Capital or Megacity, because the practice battle needs about 100 MB while the page is loading.

## 7. Performance
**Compiled code and long ticks (release 4).** Most spikes were not extra work. The browser compiles the hot functions for the branches and object layouts it has seen, and throws the result away when a new one appears; that happened 398 times in the first 2000 ticks of a mega battle. Two measures, neither changes a result (same unit hash for the same seed with a frozen clock):
- `rehearse.js`: after sending `ready`, the worker fights a small throwaway battle (seed 3, 15 % units, 1200 ticks, scripted so that every weapon and craft appears), one step per message round, resting as long as each step took; ticks and commands go first, and the first command other than `setup`, `place` or `clearPlace` ends it. It has its own `World` and copies of `terrain.h` and `mask.kind`, the only city arrays a battle changes, and swaps the state of the shared generator in `units.js` around every step. It needs about 100 MB until it ends and is skipped when `navigator.deviceMemory` is below 4. **A new weapon or craft belongs in its `SCRIPT`.**
- `shared/shape.js`, `doubles(this, ...)`: declare every field in the constructor, decimals through `doubles`. A field added in mid-battle invalidates all code that touches the object.
Any new random generator or module-level state in the simulation must be swapped in `rehearse.js` too, or the rehearsal changes the battle.

**Budgets** agreed for the project: combat tick p95 of 16 ms or less at full caps, worker memory 260 MB or less on metro and 300 MB or less on mega, and no new objects per tick in hot paths.

**Measured** with `test/c_cpu.mjs 1300 1 2`: q = 1, a scripted maximum battle, the last 650 ticks, on a 4-core cloud machine with Node 22 and other jobs running. Values are CPU time of the simulation thread for `Combat.tick` alone, keeping the lower of two identical runs per tick. Set-piece units, ships and building destruction are not included.

| Map | Units alive | p50 | p95 | p99 | max | p95 of single runs | Process memory |
|---|---|---|---|---|---|---|---|
| classic | 22,700 | 8.0 ms | 10.5 | 12.0 | 12.8 | 12.0, 12.0 | 188 MB |
| metro | 23,200 | 7.9 ms | 9.5 | 12.0 | 12.1 | 12.0, 11.6 | 193 MB |
| mega | 21,800 | 11.8 ms | 15.4 | 16.1 | 20.3 | 16.3, 16.0 | 250 MB |

The machine load changed between these runs, so **do not read the difference between maps as real**. An earlier session gave metro a p95 of 15.9 ms and mega 13.9 ms. Elapsed time on a busy machine is higher: an earlier mega run had a p95 of 23.8 ms. The simulation has not been profiled on a phone.

**Where the time goes** (profile of an earlier mega run with a smaller city, so treat it as a guide): fighter flight 11%, cars 7%, fighter brains 6%, soldiers 5.5%, flow fields 4%, pedestrians 4%, helicopters and squads a few percent each, garbage collection 3%. Work is even across ticks, with no periodic spike.

**Memory.** Fields for 8 battles take about 8 MB. The mega cost grids take 5.5 MB and the blocked raster 2.8 MB.

**Ideas not tried**: move distant cars every second tick; skip separation for aircraft far from any focus; remove the small array created per shot in `gunHeavy` and the objects built in `spot` and `ops`; SharedArrayBuffer for snapshots where the page's hosting allows it.

## 8. Testing
All tests run in Node from the project folder. Prefix with `SKY_MAP=classic`, `metro` or `mega`; without it the default map is used. Generating a big city takes 20–40 s. `CITY_CACHE=file` makes `c_sim` and `c_cpu` reuse a serialized city, and the first run with `c_cpu` creates the file. Delete it after the city generator changes.

| Command | Checks | Good result |
|---|---|---|
| `node test/c_sim.mjs 240 .65 auto` | Long battle: validity, counts, timings, events | Last line `{ bad: 0, below: 0, jump: 0, rollJ: 0 }`, `dropped 0`, losses rising on both sides |
| `node test/c_arrive.mjs` | Arrival of jets, helicopters, transports, bombers, and aliens without a ship | `PASS`; first jets near the fight in under 9 s, 80% within about 12 s |
| `node test/c_round.mjs 150` | Base health, outcomes, clearing the plan, soldiers aboard, blast casualties, thrown bodies | `PASS`; use at least 100 s so that the infantry has met |
| `node test/c_ops.mjs 1` | Every ground order as a player would give it | Setup troops appear and `clearPlace` returns them to 0; arrival times near section 2.8 |
| `node test/c_cpu.mjs 1300 1 3` | Tick cost at full caps | `deterministic true`, p95 within budget |
| `node test/c_heavy.mjs` | Both sides attack set-piece units | Damage grows for several slots |
| `node test/c_viz.mjs out "30,60" 1` | Top and side pictures without a browser | Ribbons and flocks; two facing lines on the ground |
| `node test/c_dog.mjs out.png` | Paths of one dogfight | Curved, crossing tracks |
| `node test/lead_clear.mjs` | Planning phase | `PASS` |
| `node test/lead_cmd.mjs`, `test/r_cmd.mjs` | Events of commands reach the snapshot | No `NOTHING` |
| `node test/lead_beam.mjs` | When the automatic beam fires | A BLASTWAVE line |
| `SKY_MAP=mega node test/r2_pend.mjs 120` | Reservations match what is aboard | `pend` equals the parts, apart from soldiers in trucks, which this test does not count |
| `SKY_MAP=mega node test/r2_stuck.mjs 300` | Leaks, endless battles, stuck convoys | No growing leak |

The `r2_*` tests listed here need `assets/city-<map>-7.bin`, which exists for metro and mega only. `test/c_near.js` is a page entry that flies the camera to a front, dogfight, landing transport, parachutist, pod or truck (`?look=front|dog|lift|para|pod|truck`).

To see the time per stage read `combat.prof`. For a profile run `C_CHILD=1 FROM=650 node --cpu-prof test/c_cpu.mjs 1300 1`.

Expected oddities: `c_sim` prints high maximum times on a busy machine because it measures elapsed time. `c_cpu` is deterministic because it freezes the simulation's clock. Ordinary runs are not fully repeatable, since building destruction and some set-piece work stop at a wall-clock limit.

## 9. Known gaps
- Convoys take 30–48 s to reach a fight, longer than the 20 s the other methods aim for, and can be mauled on the way.
- Convoys start on the road about 900 m from the fight. A zoomed-out camera can see them appear.
- `fob` gives no reason when it fails. The page watches whether a base appears.
- `fighters` and `gunships` ignore a target point.
- One-sided battles can stand idle: in a mega test several hundred aliens held a battle with no humans there for about a minute, because human reinforcements were sent elsewhere.
- Soldiers use only the ground floor. They do not enter buildings, take cover individually or climb.
- Vehicles do not reverse out of dead ends well. A stuck timer lets them push on.
- Helicopters, transports and jets on the carrier lift appear at rest on their pads or lift; a camera already looking at the pad sees that.
- Performance on real phones is unmeasured.
- With q = 1 the tick was 22 ms p95 on a busy shared machine, the same as before the heavier blasts; at q = 0.65 it was 12 ms.
