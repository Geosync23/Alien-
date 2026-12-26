# People, cars and loose bodies
Part of Disaster mode. Contract and hub: `docs/DISASTER.md`.
Two halves that never talk to each other: people and moving cars are simulated in the worker (`actors.js`), loose things (parked cars, trees, roofs, boats, junk) live on the page only (`bodies.js`). Both know no particular disaster. They ask the shared fields: `hub.sample()` in the worker, `D.sample()` on the page.

| File | Side | Holds |
|---|---|---|
| `src/disaster/actors.js` | worker | `Actors`: states and motion of people and cars, houses as shelter, counts |
| `src/disaster/actors_crowd.js` | worker | `Crowd`: ten thousand and more light people besides the full ones |
| `src/disaster/crowd.js` | page | `CrowdView`: draws the light people; `PEOPLE` = how many per graphics preset |
| `src/disaster/actors_plan.js` | worker | `Plan`: raster of risk (64 m) over all items, shortest ways out over the road graph |
| `src/disaster/actors_law.js` | both | `LAW` thresholds, `treeFalls`: when wind and water take something along |
| `src/disaster/bodies.js` | page | `Bodies`: pool, taking props out of the city, floating, flying, piling up, `TIER` |
| `src/disaster/bodies_kit.js` | page | `KIND` table (size, draught, fall speed, height a tornado carries it), models, draw calls, `Specks` |

### People and cars
**Who owns whom.** Calm people and cars belong to `sim/civ.js`. From the alarm on, or as soon as wind, water or shaking reach them, `civ.own[slot] = 1` and `Actors` moves them, until they have been calm for a while (`_home`). Cars that only flee stay with `civ.js`: they get panic mode and `civ.goal` (cost to safety per crossing), so lanes, spacing and jams come from the ordinary traffic. The other hooks are `civ.hold` (no crowd follows the viewer into danger) and `civ.gate(x, z, car)` (nobody appears there).

**Before it strikes.** `Plan` gives risk 0 to 1: near the sea and low for a tsunami, along the way still ahead for a tornado, round ground zero for a nuke. An earthquake has none, it is only felt. People stop and look (`ALERT`), one in six much too long. Then they run for a solid house nearby (`HIDE`; a wave needs 6 floors, wind 2) or along the streets the shortest way out (`FLEE`). People from far outside are moved into the threatened streets (`_fill`), so that there are streams to see on a 13 km map; their number stays below the slots there are.

**When it is there.** Only fields count: over .12 m of water people wade, over about .8 m (or depth times speed over .75) they are swept and swim. Swimmers look for a roof edge at the water line, shallow ground, a trunk or pole, a floating car, each with its own state (`ROOF`, `CLING`, `RIDE`). Breath is 55 to 150 s, less in fast water and after hitting walls. Those who go under disappear quietly, there are no bodies in the water. Sheltered people come up to the roof when the street floods. Wind over 35 m/s knocks down, over 60 lifts, cars over about 74. In a whirl the velocity turns with the wind (`_turn`): with plain inertia everybody would be thrown out within a second. Letting go is a timer. Shaking over .26 g: crouch or fall, then out into the open.

**Counts.** `hub.actors.stats`: `safe` (includes calm, sheltered and roofs), `fleeing`, `inWater`, `airborne`, `lost`, and as parts `sheltered`, `roofs`, `cars` (taken along). Once every 10 ticks, plain numbers.

**Snapshot.** Civilians: `FL.OPEN` with `aimPitch` = pose (1 swims, 2 treads water, 3 waves, 4 crouches, 5 clings); `FL.FLUNG` = lies; `FL.FLUNG | FL.DYING` = tumbles alive. Cars: `FL.FLUNG` = `aimYaw` is roll and `aimPitch` is pitch, plus `FL.OPEN` while afloat.

### The crowd
**Two kinds of people.** Full people are the slots of `CIV_PED` (5000 times army size), with every state of `actors.js`. The crowd fills the city up to `PEOPLE` (min 6000, med 14,000, ultra 24,000), whatever the army size. Why not more slots: 14,000 full people cost 1.5 ms more per tick, which was affordable, but every battle would have carried the empty slots through each snapshot, texture and cull. The crowd does not exist outside this mode.

**How it stays cheap.** A tick looks at one eleventh of them. Each gets a straight course (`_go`) and only this eleventh goes to the page through `bulk()` as `crowd: {data, at, n}`, 8 floats each: x, y, z, clock, vx, vy, vz, and `SHOW` + share of the course left / 41 s. The shaders move them on by the clock. `CrowdView` takes a record over when the picture's clock reaches it, otherwise people would jump.

**Lending.** A light person in water or strong wind becomes a full one when a slot is free (`_lend`), so swimming, clinging and flying look the same as ever. Full people far from the viewer go the other way (`_apart`, `adopt`). Without a free slot they drift, hold on or get onto a roof in a simpler way. Nobody is invented or forgotten: alive + sheltered + lost stays at the total.

**Where they are.** Before anything happens: sidewalks, parks, and groups round stops, kiosks, benches, fountains and on squares (`SPOT`). They are kept where the viewer looks (`_look`, `wantN`) and in the streets in danger (`wantZ`), by moving people nobody sees; after a jump of the camera within a quarter of a second. Struck squares (`hit`) get nobody new, and shortly before a wave or a burst the refilling stops, otherwise it would pull fleeing people back.

**Fright.** Explosions, collapses and craters of a tick are entered into 64 m squares (`_hits`, `scare`): a deadly and a frightening radius. The fright travels at 45 m/s, so one sees a wave of people turning. `crowd.scare(x, z, r, s)` is open to every module. Streets get slower the fuller they are (`load`), which makes crushes at bridges. People point at what is in the sky (`Actors.sky`). Afterwards up to five kneel by somebody who is hurt.

**Drawing.** Far: one card each, two triangles, never smaller than about 6 pixels up to 3.4 times life size, a little brighter than the light allows. Near: the jointed low model, at most `NEAR[0]` of them; the radius follows from the count in the same pass, because whoever is inside and not in the list would be missing.

**Meteor and ember.** Meteor: the strewn field is half dangerous, most look up and look for a door, hits scatter them. Ember: danger is distance to the nearest flame, stretched down the wind, so the ways out lead across it; made anew every 15 s.

### Loose things
Squares of 64 m near the viewer and round funnels are probed in turn. Where the fields are strong enough, props are taken from `PropRenderer` (state 3, gone) and go on as bodies with the same paint; about a quarter of the trees only fall over. Yards and broken houses add planks, sheets, beams, furniture. When the pool is full, what sank, drifted off or lies far away makes room first, then old small litter. Squares nobody looks at are only remembered (strongest wind and flow), and are treated when the camera gets there.

Thousands of `Specks` are GPU quads that keep their last velocity in the shader; the script refreshes some hundred per frame.

**Trap: the drawn water is not the reported water.** The surface mesh adds up to about 2.7 m of chop and rises with distance. Everything flat on `lv` vanished under it. `afloat()` (in `bodies_kit.js` and `units/render.js`) moves floating things a few metres towards the eye along the line of sight: same place in the picture, in front of the waves.

### Knobs
Behaviour: `LAW`; share that hides: `_begin`; breath: `br` in `_take`; people in the danger zone: `want` in `_fill`; reach of the alarm: `Plan._one`; how long it lasts: `Plan.span`. Bodies: `TIER` = [bodies, specks, reach]; `KIND`; time held by a tornado: `_lift`.

### Tests
- `CROWD=14000 UNITS=.65` in front of `dis_actors.mjs` sets crowd and army size; `CROWD=0` is without. In `dis_act.mjs`, `do:c4,30,.35,.7` flies to the densest place of crowd state 4 (`C` in `actors_crowd.js`), `HIDE=1` adds each picture without the far crowd.
- `SKY_MAP=classic node test/dis_actors.mjs flood|tornado|quake [seconds]` invented fields (`test/dis_mock.mjs`); `REAL='{"kind":"tsunami",...}'` uses the real module. Counts over time, cost, NaN.
- `SKY_MAP=classic node test/dis_bodies.mjs flood|tornado [seconds] [quality]` bodies without a picture; fails when they vanish or trees float upright.
- `node test/dis_act.mjs <name> <map> '<start json>|mock:flood' "<query>" "t|x,z,dist,pitch,yaw;t|do:SWIM,16,.35,.7"` pictures; `do:STATE` goes to where most people of that state are (`CAR` for cars). The simulation runs inline, sound is left out.

### Known limits
Bodies differ from device to device and do not harm people or houses. Loose bodies make way for simulated cars, not the other way round. Moving trains are not touched. People swim through bridge piers. Not measured on a phone.
