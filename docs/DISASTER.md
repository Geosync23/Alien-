# Disaster mode
A second product on the same city: no aliens, no armies, only the city and what happens to it. The owner wants each disaster to be a **simulator** in its own right (depth, stages, run-up, long aftermath), a little larger than life where it is fun to watch, freely **combined**, with the interactivity in setting it up: a few meaningful controls, never a wall of sliders. Disasters are thrown in at any time from buttons at the bottom of the screen, also while others run; planning a scenario beforehand is optional. Kinds: `nuke`, `tsunami`, `tornado`, `quake`, `meteor`, `ember`. The alien game's nuke is separate.

## The hub
`src/disaster/sim.js` (worker) owns clock, items, fires (`fire.js`), people and cars (`actors.js`) and the shared fields; the interface of a kind's module is described at the top of that file. `src/disaster/view.js` (page) owns the state `S` and loads the parts (`PARTS`) of a kind when it is first chosen. Time: an item's `t` is negative during its run-up (`lead` seconds), 0 = it strikes. `{cmd:'skip'}` jumps the run-up to 4 s before.
| Kind | Start command, besides `x, z, lead?, delay?` |
|---|---|
| nuke | `W` kilotons, `hob` 'air' or metres. x, z = target |
| tsunami | `height` 3 to 60 m at the shore, `waves` 1 to 5, `wide` 0 (focused on x, z) to 1 (the whole coast). x, z = where on the coast it hits hardest (any point: nearest shore is used) |
| tornado | `ef` 0 to 5, `x2, z2` end of the path, `speed` m/s of travel, `twins` 1 to 3 funnels. x, z = touchdown |
| quake | `mag` 5 to 9.5, `freq` 0.3 (slow roll) to 5 Hz (fast rattle), `dur` seconds of strong shaking, `after` aftershocks 0 or 1. x, z = epicentre |
| meteor | `ax, az` unit vector of the direction of flight over the ground, `angle` 15 to 80 degrees above the horizon, `amount` 0 to 1 (a handful to a storm), `big` 0 none, 1 warehouse, 2 stadium, 3 mountain, `dur` seconds of the shower. x, z = middle of the strewn field and target of the big one |
| ember | fire line from `x, z` to `x2, z2`, `wx, wz` wind in m/s (length 3 to 30), `dry` 0 to 1 |

**Acts**, what the player does while a disaster runs, `{cmd:'act', id, act, ...}`, handled by the module's `act(it, c)`: meteor `more` (x, z: one more rock there), `break` (x, z near a falling rock: it bursts into small ones); ember `wind` (`wx, wz`: the wind turns within half a minute), `plane` (x, z to x2, z2: water drop along a line), `break` (x, z to x2, z2: firebreak).

| Read next | |
|---|---|
| `docs/disasters/TSUNAMI.md` | shallow-water solver, wave, breaker, water picture, damage |
| `docs/disasters/TORNADO.md` | vortex, storm, damage by wind |
| `docs/disasters/EARTHQUAKE.md` | ground motion, resonance, fault, aftershocks |
| `docs/disasters/NUKE_RUNUP.md` | silo, missile, its camera shots; fires without a burst |
| `docs/disasters/METEORS.md` | rocks as pure functions of the clock, the big one, thrown earth |
| `docs/disasters/WILDFIRE.md` | front on 8 m cells, embers, houses, wind, water plane, firebreak |
| `docs/disasters/PEOPLE_AND_DEBRIS.md` | actors in the worker, loose bodies on the page |
| `docs/disasters/SOUND.md` | sirens, recordings, mixing |
| `docs/PITCHES.md` | designs for twelve more disasters, not built |

**Fields** tie the kinds together: `hub.sample(x, z, o)` in the worker and `D.sample(x, z, o, y)` on the page give wind, water depth, level and velocity, and shaking at a place, summed over everything that runs. People, cars, fires and loose bodies only ask the fields, never a particular disaster. Water puts fires out, shaking breaks gas lines, wind drives flames and bends smoke, a tornado over water becomes a waterspout, a shaken building falls to a smaller wave.
**Buildings** are damaged through `w.destruct` (docs/STRUCTURES.md): `explode`, `_shear`, `collapse(b, fail, topple, dx, dz, delay)`, `vaporise`, `hurtSeg`; `D.alive[b]`, `D.orig[b]`. Landmarks through `w.landmarks.hit(x, y, z, r, power)`. Keep under 6000 events and about 6 ms per tick on this machine; spread work over ticks.
**Bulk data** (water surface and the like): the module's `bulk(out)` puts `{data: TypedArray, ...}` into `out`; it is transferred with the snapshot and handed to every part's `bulk(o)`. At most 2 MB per update and 10 updates a second.
**Shared graphics cost** on medium for one kind at its worst: 25 draws, 400k triangles, 5 ms, 40 MB; two kinds at once must still run.

# The nuclear burst
## Parts
| File | Side | Role |
|---|---|---|
| `src/disaster/nuke/physics.js` | both | every law: overpressure, front, wind, heat, fireball, cloud, crater. From Glasstone & Dolan 1977, checked by `test/dis_physics.mjs` |
| `src/disaster/nuke/burst.js` | both | `burstOf()`: all derived numbers of one burst; registers its shock front |
| `src/disaster/nuke/sim.js` | worker | `NukeSim`: damage by overpressure and building type, heat, gas explosions |
| `src/disaster/fire.js` | worker | `Fire`: fire grid, firestorm, burning buildings; used by every kind |
| `src/disaster/view.js` | page | `DisasterView`: shared state `S`, loads and drives the parts |
| `src/disaster/nuke/cloud.js` | page | `Cloud`: fireball, condensation, mushroom cloud, light on the scene and sky |
| `src/disaster/nuke/ground.js` | page | `Ground`: heat, shock front on the ground, fires, smoke, fallout, rain |
| `src/disaster/nuke/sound.js` | page | `NukeAudio` |

## A part
`constructor(D)`, optional `async prepare()`, `detonate(b)`, `update(dt, S)`. `D`: `ctx` (scene, camera, renderer, quality, rig, `makeWorldMaterial`), `env` (uniforms `env.u`, `addLight`, `stamp`, `addShock`, `exposure`), `fx` (particles: `fx.big`, `fx.small`, `fx.fires`...), `city`, `audio`, `q` (quality), `sim`, `E`. Rebuild nothing per frame, allocate nothing per frame.
`S`: `t` clock of the latest burst, `dt` clock seconds this frame, `rate` clock seconds per shown second (0 paused, up to 30 in time-lapse), `phase` (`PHASE`), `storm` 0..1, `burning`, `burnt`, `bursts` (newest last, each with its own `t`), `last`, `wind` [x, z] m/s, `grid`/`gridTex` (128 x 128 over the map, R = sqrt(burning), G = burnt out), `half`, `world`.
A burst `b`: `x, y, z` (point of burst), `g` ground, `W` kt, `hob` m, `t`, `front(t)`, `arrival(d)`, `fireball`, `tMax`, `dirt` 0..1 (1 = touches the ground), `crater` [r, depth], `top`, `radius`, `burnR`, `far`, `edge`.
**Every visible size and time comes from `physics.js` and the clock `S.t`, never from a private timer**, so slow motion, pause and time-lapse stay right. Quick particles may live in displayed seconds, but their number must not explode at rate 30.

## What really happens (the script)
| Clock (100 kt; scales with energy) | Seen |
|---|---|
| 0 to 10 ms | First pulse: blue-white, brighter than the sun, no sound |
| 10 ms to 0.1 s | The shock front hides the fireball for a moment: a dip in the light |
| 0.1 to 3 s | Second pulse, white to yellow to orange, 99 % of the heat. Paint, wood and tar facing it smoke and flame **before** the blast arrives. Shadows are razor sharp and point away from the burst |
| from about 0.3 s | The front leaves the ball, races over the ground faster than sound, lifting a wall of dust; in humid air a white condensation dome flashes up 1 to 2 s behind it, opens into a ring and is gone |
| after the front | Wind outwards at hundreds of km/h, then for longer a pull back **inwards** |
| 3 to 60 s | The ball rises like a balloon, cools to red, turns into a rolling ring (toroid, up in the middle, down outside). Afterwinds suck dust into a stem; stem and head may start apart and join. Colours: white-hot, orange, red-brown (nitrogen oxides), then white from condensing water |
| 1 to 10 min | It climbs and widens, thin ice caps and skirts may form, hits the tropopause near 11 km and flattens into an anvil. Bends with the wind |
| 2 to 20 min | Thousands of fires join. Large area burning at once: firestorm, wind from all sides, one huge leaning column |
| 20 min to 2 h | Black rain, fallout ash downwind, brown haze over the sun, fires die, embers glow |

## Look
Real test films are the reference, not game explosions. Scale is what must be felt: slow, huge, detailed, dense shadows inside the cloud, light from the sun on one side, glow from within. The city keeps golden-hour, night or overcast light.

## Budgets
Phone, medium quality: all disaster drawing at most 5 ms of graphics time, at most 25 draw calls, 350k triangles, 40 MB. Ray marching only into a small target of fixed size, never at screen resolution. Shader rules of `CLAUDE.md` apply. Presets below medium must cut steps and resolution, not the effect.

## Commands
`{cmd:'disaster'}` starts the mode, `{cmd:'start', kind, x, z, ...}` starts a disaster, `{cmd:'detonate', x, z, W, hob:'air'|metres}` is a nuke without run-up, `{cmd:'skip'}`, `{cmd:'warp', v}` with 0 = automatic, 1, 4, 12, 30.

## Tests
- `node test/dis_physics.mjs` model against the book.
- `SKY_MAP=classic node test/dis_nuke.mjs 15 air 60` destruction by distance, tick times.
- `node test/dis_shot.mjs <name> <map> <kt> <air|hob> "<query>" "t@warp|x,z,dist,pitch,yaw;..."` real pictures.


## The cloud (`src/disaster/nuke/cloud*.js`)
| File | Role |
|---|---|
| `cloud.js` | class `Cloud`: when to draw, white-out, exposure, light and shadow on the city |
| `cloudshape.js` | `shapeAt(o, b, t, wind)`: all sizes from `physics.js` and the clock. `SHAPE_GLSL`: distance field, turning noise, density. No THREE |
| `cloudgpu.js` | noise volume, light volume, ray march, joining of frames, the quad in the scene |
| `clouddome.js` | condensation dome, then ring. `S.humid` 0..1, default .8 |

**How a picture is made.** A box that grows with the cloud holds two small 3D textures: density with heat, then light (sun, sky, inner glow, ground). A few slices are redrawn per frame, more while the cloud changes fast. The march draws a quarter of the picture's pixels per frame; `cloud-resolve` joins them with earlier frames, moved by camera and by the cloud's own rise, growth and drift. The picture lies on a rectangle in the world that stays put while the camera does. The quad writes its own depth per pixel, so towers stand in front of the cloud, and it ignores the near and far planes.

**Shape.** A tube bent to a ring joined with a dome; stem, skirt. The tube's noise turns as a solid body (up in the middle, down outside), so it never winds up and any clock time can be drawn directly. After an air burst the stem starts late and catches up; with `b.dirt` near 1 it is there at once and everything is browner. The foot of the stem thins out after some minutes.

| Preset | Picture | March per frame | Steps | Light volume |
|---|---|---|---|---|
| min | 256² | 128² | 30 | 32x40x32 |
| vlow | 320² | 160² | 34 | 32x40x32 |
| low | 384² | 192² | 40 | 40x48x40 |
| med | 512² | 256² | 48 | 48x56x48 |
| high | 640² | 320² | 60 | 48x56x48 |
| ultra | 768² | 384² | 60 | 48x56x48 |

Draws per frame, one burst: 2 passes, the quad, up to one dome, 2 per slice (8 at rest, at most 20 on med; 96 once in the first two frames of a burst). Two bursts take turns. Memory for both, computed: about 7 MB min, 23 MB med, 37 MB high.

**On the city.** Uniforms in `env.js`, used in `shade()` in `material.js`: `uBurst`, `uBurstC` = the burst as a lamp, its shadows marched through the city height raster; `uPlumeA/B/C[2]` = shade of stem and head along the sun, less sky under the head. All zero outside this mode.

**Knobs.** `cloudshape.js`: `rollTime`, `coolTime`, `driftTime` (lean: deliberately weaker than the true wind), `o.crust`, `o.clear`, `o.fade`. `cloudgpu.js`: `hot()` colours of heat, `dust`, `wet`, `nox`, `sg` (hardness of the edge). `cloud.js`: `far` (reach of the white-out), `_light` (strength of the lamp), `LIFE`.

**Tests.** `bash test/c_cloud.sh name "W=100&hob=air&cz=9000&ly=4000&noflash" 5,20,60 3` draws the cloud alone at any clock time (`light`, `ql`, `two`, `run=36&rate=30` for real frame joining). `node test/c_dis.mjs` = `dis_shot.mjs` without drawing the frames in between, much faster for late times. With `?test` in the address the cloud is only marched when `dt` is 0.


## Ground effects (`src/disaster/nuke/ground*.js`)
| File | Holds |
|---|---|
| `ground.js` | `Ground`: which columns stand where, scorch stamps, haze and light over the city, camera shake, uniforms |
| `groundgl.js` | `BurstTable`: arrival, peak pressure, heat, push time against distance, baked per burst into one 256 x 3 float texture; the GLSL that reads it (`bt`, `dustOf`, `gridAt`, `fieldAt`); `dustAt` is the same dust law in JS |
| `groundmesh.js` | the seven draw calls below |

Nothing is simulated per particle on the CPU. Place, age and look follow in the shaders from the burst table, the fire grid and the clock. `uVT` ("visible time") runs with the clock, at most 5 times faster than displayed time, so smoke rolls instead of flickering at rate 30.

| Mesh (order) | What it is | Triangles, med |
|---|---|---|
| `dis-flames` (8.5) | cards on three nested grids round the view, present where `S.gridTex` burns and cluster noise allows; wide cells hold a dozen separate fires per card; the first 48 x 48 are block glow. Also the flash fires before the front | 28k |
| `dis-front` (9) | dust wall with a back that runs out into the dust, draped; never thinner than 2.6 pixels | 7k per burst |
| `dis-sheet` (9.3) | the dust blanket: one draped surface over the struck area, buildings stick out | 22k |
| `dis-columns` (9.4, 10.5 in the storm) | smoke columns as ribbons shaded round; the last three slots are the firestorm | 7k |
| `dis-deck` (9.45, 10.6) | layered smoke at 330 to 790 m, to leeward of the fires | 12k |
| `dis-dust` (10) | soft puffs near the camera, streets; heat smoke before the front | 1k |
| `dis-air` (15) | black rain, ash, embers, blast grit in a box round the camera | 5k |

Soft meshes use the material names `fx-wave` and `fx-fires`, so `softfx.js` draws them at half size; `Ground` raises `env.fill` to ask for that.

**Order in time.** Heat: faces towards the burst smoke, glow and char (`uDis0`, `uDis1` in `material.js`), flash fires to `b.burnR`. Front: wall, refraction ring, scorch stamps released as it passes, shake and grit at the camera, power fails behind it. The blast blows out most flash fires; the grid's fires come up over 45 s. Dust is pushed out, pulled back, drawn to the stem and hangs for minutes. Then columns, deck, firestorm (`S.storm` bends all columns together), black rain and wet ground, ash, slow clearing.

**Light.** `Ground._light` dims sun, sky and fog by the burning and burnt share, and round the eye inside dust. It remembers the untouched values and notices when somebody else (time of day button) writes new ones. `env.smokeAuto` is off in this mode; `Ground` sets `env.smoke`. The battle's small fires and pillars (`fx.fires`, `fx.pillars`) are hidden.

**Knobs.** `TIER` in `ground.js`: blanket cells, dust puffs, flame cards (per side), columns, things in the air, scorch stamps. Dust thickness and life: `dustOf` / `dustAt` (keep both the same). Dust opacity: `den` in `Sheet`. Fire clustering: `nz` in `Flames` (vertex) and the matching line for the glow. Column sizes: `S0` in `_columns`. Lean: `.115` (columns) and `.045` (storm) in `path()`. Haze: `hz`; dimming: the call of `_light`.

**Known limits.** The blanket cuts buildings in a hard line. The smoke is not self-shadowing and casts no shadow. Charred sides ignore shadows of other buildings and follow only the newest burst. The refraction ring starts at the first drawn frame, so test pictures that skip frames show it late, as rings near ground zero. Not measured on a phone.


## Sound of the burst
`src/disaster/nuke/sound.js` (`NukeAudio`) plays what the camera would hear, timed by the clock of the burst. **Nobody has listened to it**: it was built and checked with rendered files, levels and spectrograms only.

**Files.** `sound.js` logic and mix. `sound_synth.js` sounds that are always synthesised (the front by energy, the trembling, the spark) and stand-ins for every recording. `sound_map.js` table of contents, written by the tool. `assets/disaster-sound.mp3` 19 pieces from 17 CC0 recordings, 181 s, mono, 24 kHz, 56 kbit/s, 1.21 MB (credits in `SOUND_CREDITS.md`); loaded when the mode starts, about 22 MB of memory once decoded. `tools/disaster_sound.py` cuts it from the originals.

**What is heard**
| When | What |
|---|---|
| before | the game's city bed; `siren(true)` adds three distant motor sirens, synthesised, each with its own pitch and pace |
| flash | city, sirens and all game effects are cut within some 30 ms; only a faint spark. Then digital silence until the front arrives |
| `b.arrival(d)` | crack, push and a real demolition shot. `d` is the ground distance with the same slant way as the listener (`audio._listen()`), so height counts. For a burst in the air the reflection from the ground follows after (way via the ground minus straight way) / 340 m/s when that is over 60 ms; otherwise only a weaker second shock |
| after it | thunder, then echoes: burst to reflector at front speed, reflector to listener at 340 m/s, for nine assumed ridges 2.6 to 11 km from the centre and the five tallest towers that stand outside 5 psi |
| above 0.3 psi | glass. Above 1.2 psi metal, masonry, rubble. Wind outwards for `pushTime`, then the pull back. Above 2 psi ringing ears and a low-pass, gone after 15 s |
| later | trembling under the cloud, collapses near and far, crackle and roar from the fire grid around the listener, howl with `S.storm`, rain in `PHASE.RAIN`, wind over ruins, about -40 dB in `PHASE.ASHES` |

**Energy and distance.** `v` (level) and `br` (brightness) follow the logarithm of the overpressure at the listener; pitch falls and length grows with energy (`pr`, `h.tail`, `hold`, `tau`).

**Time.** Arrival, long rumble, fire and rain follow the clock. The thunder that is already in the air runs in shown seconds times at most 2, so time-lapse does not chop it. Loops never change speed with the clock, slow motion lowers single sounds a little, pause holds them. Above rate 3 late echoes are thinned at random; late collapses come at most every 3.2 shown seconds.

**Mix.** Two gates and one low-pass are inserted into the chain of `audio.js`: `slowF -> sfxG`, `bedD -> cityG`, both and the burst's own buses `-> earF -> fxv`. Volume, mute, limiter and clip are therefore the game's own. The game's collapse sounds are shut off from the flash until the front arrives, then play at 85 %, lower in time-lapse. The score is kept silent after the flash (`score.silence`). At most 12 one-shots of its own and 24 together with the game (`audio.voices`); at most 6 loops on top, which exist only while heard.

**Interface.** `siren(on)`, `ready` (promise), `onArrival = (psi, burst) => {}` for shaking the camera, `dispose()`. View parts are filed under their class name, which the minified build changes, hence `static name = 'NukeAudio'`; any other part reached as `dis.d.<name>` needs the same line.

**Tuning.** Levels at the hit: `_hit`. Levels of the beds: `_mix`. Echo strength: `_echoes`. Hearing: `this.ear` in `_hit`, 15 s in `_ears`. Pieces and cut points: `SHOTS` and `LOOPS` in `tools/disaster_sound.py`; keep new sources CC0 or public domain and list them.

**Traps.** Decoders shift mp3 by up to 50 ms: the file starts with a click at 0.2 s that the loader measures. A continuous tone in a looped recording is easy to miss in numbers and plain in a spectrogram: look at one before shipping. A missing file or an HTML answer in its place switches to the stand-ins without an error.

**Checks**
```
node tools/disaster_sound_test.mjs <dir> a '{"W":100,"d":3000,"sec":50}' b '{"W":1,"d":800,"sec":30,"noFile":1}'   # offline render of the real classes
python3 -I tools/disaster_sound_look.py <dir> a b        # levels, bands, spectrogram look.png
node tools/disaster_sound_game.mjs classic 20 [muted]    # in the real game: two bursts, time-lapse, mute; must end with PASS
```
Measured for 1, 100, 1000 kt at 0.8, 3, 9 km, burst at best height, listener 60 m up: heard within 0.03 s of the calculated arrival, highest peak of all renders -1.1 dB (5 Mt), silence before the front complete. First three seconds some 13 dB quieter for 1 kt at 9 km than for 1 Mt at 0.8 km.

**Release.** `tools/build.mjs` copies `disaster-sound.mp3` next to `index.html`; publish it with the page.

**Known gaps.** Not judged by ear, not tried on a phone. No genuine recording of a nuclear test is used. The ridges behind the echoes are assumed, not read from the terrain. Rain is heard everywhere, not only under the cloud.

## Simulation (`src/disaster/sim.js`)
- **Entry:** `World._command` offers every command to `Disaster.command` first; while the mode is on, battle commands are swallowed. `World.step` calls `tick` after everything else, so its events reach the same snapshot.
- Damage lives in `nuke/sim.js`, fire in `fire.js`, clock in `sim.js`.
- **Front:** `burstOf` stores `front(t)` in `FRONTS` (`shared/const.js`) under the duration as a 32-bit float. `blastRadius(t, R, dur)` looks there first, so trees, bridges, landmarks, people and camera all follow the physical front without knowing. `EV.BLASTWAVE` carries `d = 1`; the battle effects, sound, lens effect and film camera skip such waves.
- **Damage:** `STRONG` = pressure in psi at which half the buildings of a style fall, times 0.72 to 1.28 by chance. Ratio r = pressure / strength: above 4.2 (or inside the fireball) gone; above 1 falls, away from the burst; above 0.46 loses its near side and may fall within 40 s; above 0.2 scars. Below an air burst stout frames are 1.6 times stronger.
- **Fire:** grid of 128 x 128. Heat above `ignition(W)` and broken gas lines light it, it grows with an e-folding of 95 s, eats its fuel in about 20 minutes, jumps to neighbours downwind. `storm` rises when more than about 1 km2 burns after 7 minutes. `_gut` lets burning buildings lose floors and fall.
- **Clock:** `warp` is 1 until the front has left the map, then 4, 12, 20 (automatic) or the chosen rate. Real time to the end of the fires is about an hour of clock.
- **State:** `stats.dis` every tick, `ops.disaster.grid` 4 times a second.

## Interface
- `src/disaster/kinds.js`: everything the player can set, in words: sliders, choices, rings, scenarios, stage texts (`STAGES`, `LAUNCH`), run-up lengths (`leadOf`). **Rule: at most two sliders and three choices per kind.** A new kind starts here.
- `src/disaster/panel.js`: bottom bar (one button per kind, camera, time, more), the sheet above it, handles and shapes on the map, the plan list, the readout top left (tap it to follow the next disaster). Body class `dis`; `quiet` hides the interface after 6 s in filmed views.
- `src/disaster/cameras.js`: `Cams`. Views `film`, `wide`, `roof`, `street`, `free`; a touch frees the camera. The nuke has its own poses and, before the strike, `Launch.shots`. Everything else is built from `subject(it, o)` of the kind's view: place, size, height, heading. Special cases: `storm_` (tornado from under its own ceiling), `bore_` (tsunami from the street ahead of the water).
- Sending: `{cmd:'start', kind, x, z, lead, delay, ...}`; planned items only add `delay`.

**Gestures.** `path` two ends on the map; `coast` snaps to the shore; `pull` slingshot (flight away from the pull, longer pull = flatter angle); `wind` a third handle from the middle of the line. Handles call `aim()`, which writes the meaning into the settings.
**Acts.** `KINDS[k].acts`: buttons above the bar while such a disaster is followed; one is armed, every tap on the city uses it (`doAct`), the simulation gets `{cmd:'act', id, act, ...}`. Test: `node test/dis_acts.mjs 390x844`.

**Daylight has one owner.** Parts may tint `uSunColor`, `uSkyColor`, `uGroundColor`, `uFogColor`, `uFogSun` and `uFogDensity` in their `update`, once per frame, starting from the value they find. `DisasterView._day` restores the true values before every frame. Before that rule two tinting disasters at night drove the picture to red and then white. Test: `node test/dis_light.mjs`.

## Order inside a tick
`World.step`: battle parts, then `disaster.tick`, then buildings, craters, landmarks. Events emitted by a disaster must exist before `destruct.tick`, `craters()` and `landmarks.onEvents`; until release 6 the order was wrong and nukes left no crater and no landmark damage in the simulation (`test/dis_order.mjs`).

## Reviewing
`node test/dis_views.mjs <map> '<JSON start command or list>' air WxH "wide@20;street@45"` films any disaster with the player's cameras at clock times of the LAST item. `node test/dis_live.mjs min tsunami,quake` runs the built page live. On this machine a second of clock takes several seconds, so damage may not have happened yet.

## More tests
- `node test/dis_ui.mjs 390x844` real buttons; `node test/dis_live.mjs min` built page, live loop, sound file.
- `node test/dis_views.mjs <map> <kt> <air|0> WxH "wide@20;street@5;roof@400" "<query>"` the player's cameras at clock times.

## Next disasters
Add `src/disaster/<kind>/` with its own physics, parts and panel section; `DisasterView.create` picks parts by kind, `Disaster` in the worker gets a branch per kind. Tsunami, tornado and earthquake are the owner's list.
