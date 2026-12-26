# People, cars and loose bodies
Part of Disaster mode. Contract and hub: `docs/DISASTER.md`.
Two halves that never talk to each other: people and moving cars are simulated in the worker (`actors.js`), loose things (parked cars, trees, roofs, boats, junk) live on the page only (`bodies.js`). Both know no particular disaster. They ask the shared fields: `hub.sample()` in the worker, `D.sample()` on the page.

| File | Side | Holds |
|---|---|---|
| `src/disaster/actors.js` | worker | `Actors`: states and motion of people and cars, houses as shelter, counts |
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

### Loose things
Squares of 64 m near the viewer and round funnels are probed in turn. Where the fields are strong enough, props are taken from `PropRenderer` (state 3, gone) and go on as bodies with the same paint; about a quarter of the trees only fall over. Yards and broken houses add planks, sheets, beams, furniture. When the pool is full, what sank, drifted off or lies far away makes room first, then old small litter. Squares nobody looks at are only remembered (strongest wind and flow), and are treated when the camera gets there.

Thousands of `Specks` are GPU quads that keep their last velocity in the shader; the script refreshes some hundred per frame.

**Trap: the drawn water is not the reported water.** The surface mesh adds up to about 2.7 m of chop and rises with distance. Everything flat on `lv` vanished under it. `afloat()` (in `bodies_kit.js` and `units/render.js`) moves floating things a few metres towards the eye along the line of sight: same place in the picture, in front of the waves.

### Knobs
Behaviour: `LAW`; share that hides: `_begin`; breath: `br` in `_take`; people in the danger zone: `want` in `_fill`; reach of the alarm: `Plan._one`; how long it lasts: `Plan.span`. Bodies: `TIER` = [bodies, specks, reach]; `KIND`; time held by a tornado: `_lift`.

### Tests
- `SKY_MAP=classic node test/dis_actors.mjs flood|tornado|quake [seconds]` invented fields (`test/dis_mock.mjs`); `REAL='{"kind":"tsunami",...}'` uses the real module. Counts over time, cost, NaN.
- `SKY_MAP=classic node test/dis_bodies.mjs flood|tornado [seconds] [quality]` bodies without a picture; fails when they vanish or trees float upright.
- `node test/dis_act.mjs <name> <map> '<start json>|mock:flood' "<query>" "t|x,z,dist,pitch,yaw;t|do:SWIM,16,.35,.7"` pictures; `do:STATE` goes to where most people of that state are (`CAR` for cars). The simulation runs inline, sound is left out.

### Known limits
Bodies differ from device to device and do not harm people or houses. Bodies and simulated cars pass through each other. Moving trains are not touched. People swim through bridge piers. Not measured on a phone.
