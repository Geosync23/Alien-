# Interface, camera, cinema and audio
This subsystem is everything between the simulation and the person: the page and its styles, buttons and messages, the opening and planning flows, finding and following ground battles, the free camera, the automatic film director, and all sound. It exists as one unit because these parts share state: the camera follow is started by the interface, the director and the camera use the same height raster, and slow motion changes the sound. Nothing here changes the battle except by sending commands.

## 1. Files
| File | Responsibility | Main exports |
|---|---|---|
| `src/index.html` | Page skeleton, all CSS, loading artwork (inline SVG), opening screen. `<!--SCRIPT-->` is replaced by the bundle in `tools/build.mjs` | none |
| `src/ui.js` | Builds buttons, sheets, follow bar, map frame, planning panel; keys; messages; film/peek/bare modes | `createUI(handlers)`, `COMMANDS` |
| `src/core/track.js` | Reads `sim.ops`; markers, follow camera, order feedback, tap menu, tactical map | `Track`, `TacMap`, `describe(deploy)`, `phase(deploy)` |
| `src/core/plan.js` | Planning phase before the invasion | `Plan`, `PALETTE` |
| `src/core/camera.js` | Free camera, touch/mouse/keyboard input, collision, shake | `CameraRig` |
| `src/core/cinema.js` | Film director, single-unit chase camera, unit counts, heat grid | `Cinema` |
| `src/core/skyline.js` | Compact height raster of standing buildings | `Skyline` |
| `src/audio/bank.js` | Synthesises every sound offline into buffers | `RECIPES`, `LOOPS`, `renderBank(onPart, lanes)`, `impulse(ctx, sec)`, `RATE` |
| `src/audio/audio.js` | Spatial playback, voice limits, loops, ducking, master chain | `AudioFX` |
| `src/audio/score.js` | Generative music | `Score` |
| `test/g_*` | Tests for this subsystem, see section 8 | none |

`src/main.js` wires them together and owns pause, speed, light, quality and map reloads. It is only described here where the interface depends on it.

## 2. How it works
### 2.1 Conventions
Units are metres and seconds, y is up. A yaw points along `(sin yaw, 0, cos yaw)`. The camera rig's yaw is the direction from the target **to the lens**, so the view direction is `yaw + PI`. Pitch is positive when the lens is above the target.

### 2.2 Start-up order
1. `createUI(handlers)` runs first, before the engine and the simulation exist. It fills the empty containers in `index.html`.
2. `main.js` creates the engine (which owns the `CameraRig`), the simulation and the renderers, calling `ui.load(text, fraction)`.
3. `new Cinema(rig, sim)` builds the `Skyline`, then dispatches the window event `skyfall-cinema` with itself as `detail`. `ui.js` answers by creating the `Track` and the `Plan`. This is why neither needs wiring in `main.js`.
4. `new AudioFX(rig, camera)` is created. Nothing sounds until `start()` runs from a pointer press.
5. `ui.ready()` fades the loading screen and shows the opening, unless `cmd` is in the query, or `test` is there without `open`.

### 2.3 Per frame
`cinema.update(dt)` picks and times shots. Then the simulation advances, scaled by `cinema.timeScale`. `rig.update(dt)` runs inside the engine frame; its last step, `_finish`, calls `rig.onFrame`, which is `Track.tick`. Markers are therefore projected with exactly the camera that is about to be drawn. `audio.update(sim.curr)` runs last.

Events reach audio, cinema and the interface through the frame scheduler (`pace.after('audio' | 'cinema' | 'ui', ...)` in `main.js`), possibly a frame or two after the tick.

### 2.4 Page structure and layout
Inside `#ui`: `#marks` (markers), `#force` (strength panel), `#tools`, `#msg`, `#bar` (commands), `#ctx` (tap menu) with `#mark` (reticle), `#set` (settings sheet), `#map` and `#m-show`, `#trk` (follow bar), `#plan` with `#aim` (turning handle), `#show` (bring the interface back). Outside `#ui`: `#c` (canvas), `#open` (opening), `#load` (loading).

`#ui` ignores pointers and each panel (`.pane`) turns them back on, so the canvas receives everything else. `#load` and `#open` share the `.title` layout and the `.foot` height, so the title does not move when one replaces the other. **Change `.foot` for both at once.**

State is expressed as classes on `body`:

| Class | Meaning |
|---|---|
| `intro` | The opening is up; the rest is hidden |
| `start` | "Take command" was chosen; the mothership button pulses until the first command |
| `setup` | Planning phase: `#plan` replaces `#bar` |
| `film` | Film camera on; interface hidden, letterbox bars shown |
| `peek` | Interface shown for 3.6 s during film mode after a touch or mouse move |
| `bare` | Interface hidden by the player |
| `bigmap` | Tactical map expanded |
| `nomap` | Small map hidden |
| `arming` | Waiting for a tap on a building for a forward base |
| `paused` | Set by `ui.paused`; no style depends on it now |

Breakpoints:

| Condition | Effect |
|---|---|
| default (at least 1260 px wide and 521 px high) | Both command trays in one bottom bar, tools in a row at the top right |
| `max-width:1259px` or `max-height:520px` | One faction at a time through tabs, trays scroll sideways with a fade |
| `max-width:700px` or `max-height:520px` | Tools become a column at the right thumb; speed, overview and sound move into the settings sheet |
| 701–1259 px wide, at least 521 px high | Map and follow bar move above the taller tabbed bar |
| 701–860 px wide, at least 521 px high | Follow bar moves to the right so that it does not cover the map |
| `max-width:700px` | Strength panel spans the width, opening buttons stack |
| `max-height:520px` | Landscape phone: compact bar, map at the top left, planning panel in one row |
| landscape and at least 700 px wide | Tabs, Auto battle and tray share one row |
| `prefers-reduced-motion` | Transitions and animations off; the rig's `calm` flag also removes shake, inertia, handheld sway and slow motion, and makes follow cut instead of glide |

### 2.5 Design language
- **Type:** Saira Semi Condensed 400–700 from Google Fonts, falling back to Arial Narrow. Numbers use `tabular-nums`.
- **Palette** (CSS variables): `--ink #f6ede4` text, `--dim #c9b9ae` secondary text, `--pane` and `--solid #24171d` dusk plum panels, `--h #ffb45e` amber for humans, `--a #5ff2d0` mint for aliens, `--hit #ff6a3d` for the main action and hot battles. Amber and mint always mean a side, never decoration.
- **Wording:** plain sentence case, short, says what happens ("Tap a building to turn it into a forward base"). No emoji, no spaced-out capitals, no monospace, no jargon.
- **Controls:** at least 44 px in both directions, thumb reach on phones, safe-area insets through `--st --sb --sl --sr`.
- **Icons:** filled silhouettes in a 30x26 box (`I` in `ui.js`), stroked tool icons in a 24x24 box (`T`).
- **Feedback:** every press answers with a cooldown sweep, a message or a visible change. The simulation ignores some orders silently, so the interface has to notice (section 2.8).

### 2.6 Buttons, keys and gestures
Commands (`COMMANDS` in `ui.js`):

| Side | Buttons and keys |
|---|---|
| Aliens | Mothership `1`, City beam `2`, Fighters `3`, Gunships `4`, Landing `5`, Drop pods `p`, Colossus `6` |
| Humans | Jets `7`, Helis `8`, Bombers `9`, Armor `0`, Troops `-`, Base `g`, Air defense `=`, Artillery `[`, Fleet `]`, Orbital laser `\` |

| Other key | Action |
|---|---|
| Space | Pause |
| B | Auto battle (both sides are commanded for the player) |
| V / C / I | Film camera / follow a unit, cycling through kinds / overview |
| N, shift N | Next and previous battle |
| T | Show the map, then enlarge or shrink it |
| M / H | Sound / hide interface |
| Escape | Close menu, sheet and large map, cancel a pending forward base, show the interface |
| WASD or arrows, Q E, R F, shift | Move, rotate, tilt, faster |

Touch on the city: one finger drags the ground, two fingers pan, pinch and twist, two fingers up or down together tilt, double tap zooms in, double-tap-and-drag zooms continuously, a single tap opens the menu. Mouse: left drag moves, right, middle or shift drag orbits, the wheel zooms to the pointer, a horizontal wheel rotates. A tap is reported after 260 ms (210 ms with a mouse), because a second tap could still follow.

Tap menu (`Track.tap`): Send troops, Send armor, Forward base (only if a building is within 60 m), Orbital laser, Missile salvo, Drop pods, City beam, Street view. Ground orders are left out on water.

### 2.7 Flows
- **Opening:** three choices and a map switch. "Watch the invasion" turns on auto battle and the film camera. "Take command" opens the alien tray and pulses the mothership. "Prepare defenses" starts planning. Choosing another map saves it and reloads the page.
- **Planning:** `begin('plan')` sends `setup on`, adds the class `setup` and calls `Plan.start()`, which takes over taps through `track.arm`. A tap places the selected unit. The last one placed, or the one tapped, shows a handle that turns it. "Place for me" spends the rest of the budget around the objectives. "Begin the invasion" calls `Plan.end()`, then `handlers.endSetup()`, which ends the setup and starts the auto battle.
- **Battle:** any command may be given while auto battle runs.

### 2.8 Track: finding and following
`sim.ops` is a plain object sent by the simulation about four times a second (battles, deployments, bases). `Track.tick` runs these at different rates:
- **Every frame:** move visible markers (`_show`), the planning handle, and the map's own timer.
- **4 per second:** `_read` (new ops, offers, refused orders, follow bar) and `_layout` (which markers exist, labels, decluttering).
- **1 per second:** `_scan`, which bins ground units into 96 m cells (`H` humans, `A` aliens, `F` firing count and summed positions), and `ui.safe()`, the screen area free of panels.

**Markers.** Each is one button with a dot, a label and an edge arrow. They are placed by priority: selected, battles, deployments, planned units, bases. One that would overlap a more important one is hidden, or first loses its label. Off-screen battles and the two newest deployments get arrows, at most four on phones and six elsewhere. On the big maps, permanent bases are only marked within 3 km of the camera target.

**Follow.** `follow(kind, id)` sets `sel` and installs `this.fn` as `rig.follow`.
- `_aim` returns where to look and from how far. For a battle that is the liveliest cell of its front (`_focus`), moved out of buildings (`_open`). For a deployment it is the nearest transport (`_carrier`), then the canopies or landing point, then the marching group. Once it is fighting, or when it disappears, the selection changes to the nearest battle (`_to`).
- `_glide` travels to a new subject over 1.1–3 s and rises on long journeys.
- `_follow` hides jumps in the source by keeping the difference in a decaying offset, so real motion is followed at once and a jump becomes a drift. After 6 s without input it orbits slowly.
- `_view` and `_clear` score angles by line of sight. A blocked view is replaced every two seconds at most.
- Zoom and rotation keep the follow. Panning clears `rig.follow`; `_read` notices and clears `sel`.

**Order feedback.** `ordered(cmd)` remembers a manual ground order. If new deployments of that team appear, the one with the smallest `eta` is offered for 11 s ("Follow them"), or followed at once when the setting is on. If none appears within 1.4 simulated seconds, the player is told, and the newest inbound deployment is offered. `base(point)` does the same for forward bases, which the simulation refuses silently.

If `sim.ops` is missing, `_guess` derives battles from the director's heat grid.

### 2.9 Tactical map
`TacMap` paints a base image once from the terrain mask, with buildings lit by height (512 px on classic, 1024 px on the big maps). `_paint` is a generator that gets about 2.5 ms per frame until it is finished. Collapses add dark spots with `scar`. `draw()` then adds the density grid, ships, bases, deployments, battles and the view cone, about 5 times a second when small and 12 when large. The small map shows all of classic, or a 5.6 km window around the camera on the big maps. The large one shows the world and can be zoomed. The window is frozen while a finger steers (`hold`), otherwise it would run away from the finger.

### 2.10 Plan
`Plan.list` holds what was placed. The simulation can only clear everything (`clearPlace`), so undo and turning clear and send the list again. `clearPlace` does not remove artillery or forward bases, so these two (`LATE`) exist only as markers until `end()` sends them. `end()` must run before `setup off`, because `place` only works during setup.

### 2.11 Camera rig
`g` holds goals (target `x y z`, `yaw`, `pitch`, `dist`), and the visible state eases towards them. Dragging, pinching and wheel zoom are **anchored**: `_anchor` changes the goal, then moves the target so that the same ground point stays under the finger. Releasing a moving finger throws the camera (`_throw`), with less friction when far out on the big maps.

Three modes, strongest first:
1. `rig.cine = dt => pose` takes over completely. A pose is `{x, y, z, lx, ly, lz, fov, roll, hand, fd}`: lens, look point, handheld amount and focus distance.
2. `rig.follow = dt => ({x, y, z, yaw?})` moves the target; the viewer still orbits and zooms. Returning `null` ends it.
3. Free movement.

`release()` leaves a cinematic shot by computing orbit parameters from the present lens, so there is no jump. The field of view goes from 60 degrees at street level to 29 far away, 18% wider in portrait. Collision: when the arm is shorter than 220 m it is shortened in front of walls (`pull`); the lens is also raised over roofs (`lift`). Both use a critically damped spring (`glide`).

### 2.12 Cinema: the film director
Setting `cinema.auto = true` starts it. It scores candidate lens positions with random sampling (`best`), tests them against the skyline, trees and elevated roads, and cuts from shot to shot. A shot is `{name, dur, up(P, u, dt, t), slow?, pri?, wait?}`. `up` fills the pose; `u` runs from 0 to 1 over the shot, `t` is seconds. Returning `false` ends the shot early.

| Shot name | Builder | When |
|---|---|---|
| `tower`, `skyline` | `tower`, `skyline` | Calm moments, more often without a mothership |
| `reveal`, `lookup` | `reveal`, `lookup` | A mothership is present |
| `arrive` | `arrive` | A mothership starts arriving (priority 4) |
| `charge`, `beam` | `charge`, `beam` | Main weapon charging (5), firing (6) |
| `front`, `aftermath` | `front`, `after` | Queued by `_wave` after a blast wave: the dust front in a street, then the ruins |
| `crash` | `crash` | A mothership falls (7) |
| `battle`, `front line` | `battle` | Fighting; uses the battles from `Track` when available |
| `chase`, `dogfight`, `heli`, `gunship` | `flight` | Behind an aircraft |
| `flyby` | `flyby` | Lens beside the flight path, slow motion as it passes |
| `armor`, `walker` | `roll` | Low beside a vehicle or walker, also used for convoys |
| `troops` | `troop` | Over the shoulder of someone firing |
| `transport`, `landing`, `parachutes`, `pods` | `ride`, `landing`, `canopy`, `impact` (chosen by `arrival`) | Reinforcements. `_ops` cuts to them when they land, or shortly before pods hit (3), at most every 17 s |
| `base` | `outpost` | A forward base stands |
| `colossus`, `bomber`, `fleet`, `artillery` | `colossus`, `bomber`, `warship`, `battery` | The heavy unit is active; colossus also on drop (4) and fall (5) |
| `collapse` | `collapse` | A tower taller than 62 m comes down (3), at most every 15 s |
| `orbital` | `orbital` | Orbital laser (3), at most every 26 s |

Ordinary shots come from `pick()`, which multiplies weights by chance and lowers names used recently (`hist`). Events call `_cut(shot, priority)`, which interrupts unless a more important shot is running. `slow = {a, b, k, t}` runs the world at speed `k` between seconds `a` and `b`; `timeScale` eases there and `main.js` multiplies it into the simulation time. It is always 1 outside film mode.

`Cinema` also provides `chase(kind, dist, pitch)` (the "follow a unit" button), shake from blast waves, footsteps and collapses in every mode, `_heat` and `_count`.

### 2.13 Skyline
A 4 m raster of building tops. Only 4x4-texel tiles touched by a building are stored. One bit per tile plus a running count (`bits`, `rank`) gives the position in one `Uint8Array`. A byte `v` means `v*v/110` metres and 0 means empty, so steps are fine near the ground and about 2 m at 100 m. Collapse events lower it through `cap`.

### 2.14 Audio
**Bank.** Each `RECIPES` entry is `[name, seconds, variants, build]`. `build(s, variant)` layers noise (`s.n`), oscillators (`s.o`) and saturation buses (`s.bus`). Every variant is rendered in its own short `OfflineAudioContext` at 32 kHz, important ones first, and is normalised for loudness by a gain stored with it. `LOOPS` are stereo and crossfaded over 0.8 s.

**Playback.** `AudioFX.at` turns a world position into level (`ref / (ref + distance)`), low-pass by distance, pan, delay by distance and reverb amount; `play` starts a voice. At most 24 voices run, the last ones being kept for loud or important sounds (`pri`). `ok(key, seconds)` limits how often a kind may play. The listener is the lens, pulled towards the target when far away, so that an overview still hears the city.

**Signal path.** Effects pass a slow-motion filter; beds and music are ducked by large hits (`duck`). Then follow a low cut, presence and air filters, compressor, volume and soft clipper. Phones get a higher low cut and more presence.

**Sources.** `onEvents` turns combat events into sounds and only keeps the nearest shot of each kind and the most prominent explosions of a tick. `_movers` finds the nearest aircraft and vehicles for fly-bys and engine loops, `_drops` handles canopies and pods, `_heavy` the colossus and bombers. Beds (`city`, `siren`, `war`, `fight`, `hum`, `fire`, `roar`) follow the state of the battle.

**Score.** D minor at 84 bpm. Layers enter with `goal` (0 to 1): strings, pulse above .3, drums above .45, tremolo above .62, brass above .78. `silence` clears the way for the beam and `hit` marks large moments.

## 3. Interfaces
### 3.1 Handlers given to `createUI`
| Handler | Meaning |
|---|---|
| `quality`, `map` | Present values, for the pressed state |
| `command(name)` | Simple command, `{cmd: name}` |
| `send(object)` | Full command such as `{cmd:'troops', x, z}` |
| `beginSetup()`, `endSetup()` | Start and end planning; `endSetup` also starts the auto battle |
| `auto()`, `pause()`, `speed()` | Toggle or step; `main.js` answers through `ui.press`, `ui.paused`, `ui.speed` |
| `iso()`, `chase()`, `film()` | Camera modes |
| `sound()`, `music()` | `music` returns the new state |
| `light()` | Returns the name of the new light |
| `setQuality(q)`, `setMap(name)`, `restart()` | Save and reload the page |
| `watch()`, `take()` | Optional overrides for the opening; not used now |

### 3.2 What `createUI` returns
`press(selector, on)`, `speed(n)`, `paused(on)`, `load(text, fraction)`, `ready()`, `stats(stats)`, `fps(text)`, `say(messageId)`, `menu(x, y, [[label, fn, class]])` (without items it closes), `menuOpen()`.

`press('#auto')` also updates the matching button in the settings sheet by stripping `#` and `t-`. The regular expression there must accept identifiers with and without `t-`.

### 3.3 Window events
| Event | From | `detail` |
|---|---|---|
| `skyfall-cinema` | `Cinema` constructor | the `Cinema` |
| `skyfall-film` | `cinema.auto` changes | boolean |
| `skyfall-counts` | `Cinema._count`, about every 1.7 s | `Int32Array`: one count per unit kind, then at `KIND_COUNT + 0..4` ships, colossi, bombers, warships, batteries |

### 3.4 Hooks on `CameraRig`
`heightAt(x, z)`, `sky`, `slots` (unit slot ranges), `follow`, `cine`, `onUser()`, `onFrame(dt)`, `tapHook(x, y)` (return true when handled), `onTap(x, y)` (only called if the hook did not handle the tap), `set(goals, snap)`, `shake` (0 to 1.6, raise with `Math.max`), `calm`, `timeScale`.

### 3.5 Data read from the simulation
- `sim.curr` and `sim.prev`: `u` (units, `STRIDE` values per slot), `ships`, `heavy`, `ev` with `n` events, `time`. `sim.alpha` interpolates between them.
- `sim.ops`: `{setup, battles:[{id, name, x, z, r, humans, aliens, heat, age, trend}], deploys:[{id, team, what, method, x, z, tx, tz, n, state, eta}], bases:[{id, kind, name, x, z, r, b, hp}]}`. Battle and deployment ids are stable. `trend` is -1 when the aliens win and 1 when the humans do.

**Lifetime:** snapshot buffers are pooled. They are valid while `curr` and then `prev`; copy whatever is kept longer, and loop to `n`, never to `ev.length`.

### 3.6 Query parameters handled here
`open` (show the opening in test mode), `plan` (go straight to planning), `cmd=auto` or `cmd=a,b` (skip the opening and send commands). `main.js` also reads `test`, `quality`, `map`, `seed`, `light`, `inline`, `dt`, and `x z d yaw p` for the first camera position.

### 3.7 Saved settings
| Key | Content | Owner |
|---|---|---|
| `localStorage.skyfall`, copied to `window.name` | `map`, `q` (quality), `seed`, `boot` (start guard) | `main.js`; `const.js` reads `map` |
| `localStorage.skyfallUi` | `follow` (follow new ground forces), `map` (small map shown) | `ui.js` |

`window.name` is the fallback when storage is blocked. The interface settings have no such fallback and are then lost on reload. Sound, music, light and speed are not saved.

## 4. Tuning knobs
"Safe range" is a judgement from the design, not a tested limit.

| Constant | File | Now | Effect | Safe range |
|---|---|---|---|---|
| cooldown, last value in `COMMANDS` | `ui.js` | .4–6 s | Time before a button can be pressed again | .4–10 |
| message time in `say` | `ui.js` | 3.6 s | How long messages stay | 2–6 |
| callout repeat (`cool`) | `ui.js` | 25 s | Same routine message not repeated | 10–60 |
| small map size in `mapSize` | `ui.js` | 108 / 196 px | Phone / desktop | 90–240 |
| small map window (`5600`, in `_view` and `tick`) | `track.js` | 5600 m | Extent of the small map on big maps | 3000–`WORLD` |
| battle distance in `_aim` | `track.js` | `r * 1.15`, 170–380 m | How close a followed battle is | 120–600 |
| transport distances in `_aim` | `track.js` | 95 / 72 / 130 / 48 m | Large aircraft / helicopter / pod / road vehicle | 30–200 |
| orbit speed in `_follow` | `track.js` | .034 rad/s | Slow rotation while following | 0–.08 |
| offer time in `_offer` | `track.js` | 11 s | How long "Follow them" stays | 6–20 |
| marker limits in `_layout` | `track.js` | battles 3 / 5, deployments 4 / 8, edges 4 / 6 | Phone / larger screens | up to 8 battles exist |
| costs in `PALETTE`, `total` | `plan.js` | 4–10, budget 90 / 140 | Size of the planned defence, classic / big maps | limited by unit capacity |
| `MAXFOB` | `plan.js` | 6 | Must equal the limit in the simulation | 6 |
| `maxDist` | `camera.js` | 4200 / 8600 / 9500 m | Furthest zoom, classic / metro / megacity | far plane is 14 km / 26 km |
| friction in `update` | `camera.js` | 4.2, down to 2.1 far out on big maps | How far a throw glides | 1.5–8 |
| `fovFor` | `camera.js` | 60 to 29 degrees | Wide near the ground, telephoto afar | 25–75 |
| weights in `pick` | `cinema.js` | about .3–5 | How often a shot type appears | 0 removes it |
| `_free` and `cool.arrival` | `cinema.js` | 15 / 26 / 17 s | Pause between collapse / orbital / arrival cuts | 5–60 |
| `slow` in shots | `cinema.js` | .38–.5 | Strength of slow motion | .25–1 |
| `VOICES` | `audio.js` | 24 | Simultaneous one-shot sounds | 12–32 |
| `GUN` table | `audio.js` | per weapon | Sprite, half-level distance, level, pause, reach | see comment there |
| `vol`, `mix`, `mus` gains | `audio.js` | .9, .62, .5 | Master, headroom, music level | re-run the mix test |
| `goal` in `update` | `audio.js` | formula | How the battle drives the music | 0–1 |
| `BPM`, `PROG` | `score.js` | 84, 8 chords | Tempo and harmony | free |

## 5. How to extend
### Add a command button
1. Make sure the simulation accepts `{cmd: 'name'}`.
2. Add a 30x26 silhouette `name` to `I` in `ui.js`.
3. Add `['hu' or 'al', 'name', 'Label', 'key', [count indices], cooldown]` to `COMMANDS`. Keep the label below about 13 characters and use a free lower-case key that the camera does not use (W A S D Q E R F).
4. If it brings ground forces, add it with its team to `COMMAND` in `track.js`; that switches on the follow offer and the "already on the way" message.
5. If it can fail silently, add feedback like `Track.base`.
6. Check desktop width: all buttons must fit in one bar above 1259 px. Otherwise raise that breakpoint everywhere it appears.
7. To offer it for a place, add a line in `Track.tap` using `go('name')`.

### Add a marker type
1. In `Track._layout`, call `this._mark(uniqueKey, 'cssClass', iconMarkup)` and pass `wx`, `wz`, `lift`, `pri`, `name`, `edgeOK`, `hide` and `act` to `put`.
2. Style `.mk.cssClass .dot` in `index.html`.
3. Draw it in `TacMap.draw`, and add it to the hit list in `TacMap._bind` if it should react to taps on the map.

A marker disappears by itself when `_layout` no longer mentions its key.

### Add a camera shot
1. Write a builder in `cinema.js` that returns a shot or `null`. Start from `move` (straight), `arc` (circle) or `street` (a good place on a road), and reject bad places with `sky.near`, `sky.ray`, `_deck` and `_blocked`.
2. Keep state in the closure, smooth with `damp(rate, dt)`, and call `_put` in `up`.
3. For ordinary use add `add(weight, 'name', () => this.builder())` in `pick`. The name there must equal the shot's `name`, or repetition is not reduced.
4. For an event call `_cut(shot, priority)` from `_events`, `_state` or `_ops`, guarded by `_free(key, seconds)`.
5. Look at it: `node test/g_film.mjs shots/x 640x360 1 "quality=low" "!c.builder()" 30`.

### Add a sound
1. Add a recipe to `RECIPES`, or to `LOOPS` for a continuous sound.
2. Check it with `node test/g_audio.mjs bank`: no `NaN!`, and a "norm" factor that is not extreme.
3. Play it with `this.at('name', x, y, z, level, halfLevelDistance, options)` behind `this.ok('key', seconds)`. A loop must also be listed in `_loops` and driven with `_set` or `near`.
4. Run a mix and check for clipping.

### Add a setting
1. Add the button to the `#set` markup in `ui.js`, with `aria-pressed` for a switch.
2. For a pure interface setting, read it from `mem` and save it with `keep({name: value})`.
3. For something that needs a reload or concerns the engine, add a handler in `main.js` that uses its `save`.

### Add a map
Extend `MAPS` and the explanatory note in `ui.js`, the accepted names in `const.js`, and the step-down and file-size tables in `main.js`. Check the camera limits, `CELL` in `track.js` and the plan budget.

### Change a unit kind list
Counts use `KIND_COUNT` as an offset, so appended kinds are safe. Never write literal indices for ships or heavy units.

## 6. Invariants and traps
**Must stay true**
- `Track.tick` runs after the camera is final. Projecting earlier makes markers swim by one frame.
- `rig.cine` always wins over `rig.follow`. Turn `cinema.auto` off, or call `release()`, before setting a follow.
- Everything stored in a `Skyline` goes through `enc` and `DEC`; `h` does not contain metres.
- Text and state that change often are only written when different (`set` in `ui.js`, checks in `_show`).
- Audio and full screen may only start from a press. `alert`, `confirm`, `prompt`, downloads and pop-ups must not be used: the page can run in a sandboxed frame where they are blocked. Storage may also be blocked, so every access is inside `try`.

**Bugs already hit**
- `press('#auto')` once built an invalid selector and stopped the start with `cmd=auto`. Always test with `cmd=auto` **and** a plain start.
- Counts used fixed indices 15–19 for ships and heavies; adding unit kinds collided with them.
- `city.roads.nodes` holds separate arrays (`nodes.x[i]`), not objects. The same is true of buildings, props and segments.
- Snapshot buffers used to be private and are now pooled. Audio kept a reference to the last snapshot for ship positions; a recycled buffer yields `undefined`, then `NaN`, which Web Audio rejects. It now copies `ships` into `hulls`.
- One long offline render took over a minute, because automation cost grows with nodes times length. Many short contexts take about 15 s on a busy machine.
- `pull` and `lift` with simple exponential easing moved the lens tens of metres in one frame. A spring with continuous speed fixed it.
- The averaged position of a firefight often lies inside a building, so every angle was blocked. `_open` moves it outside.
- Shots under elevated roads: roads and railways are not in the skyline raster. Use `_deck`.
- Dragging on a map window that follows the camera runs away. Freeze the window while steering.
- The instruction "Tap a building" was replaced by battle callouts. Callouts are now held back in `arming` mode.
- During an arrival the ship is far away, so shots showed only sky. `shipGoal` computes where it will stop.

**Rejected approaches**
- Dragging on the ground to set the facing in planning: it conflicts with moving the camera. Hence the handle.
- Height raster with 8 m cells: smaller, but narrow streets disappear. The sparse byte raster is small enough and keeps 4 m.
- Drawing markers in WebGL: DOM buttons give text, accessibility and touch for free, and there are few of them.

## 7. Performance
All numbers come from a shared four-core development machine, not from a phone.

| Part | Measured | Condition |
|---|---|---|
| Camera rig and tracking | .05–.3 ms average, about .03 ms median per frame | Node script on classic, metro and megacity; no real DOM, map hidden |
| Director and rig | .24 ms average, 18 ms worst | High quality, before the ground-war shots were added |
| Audio | about .47 ms average per 20 Hz tick, 15 ms worst | 24 s battle mix with reduced army size |
| Sound bank | 50 MB, about 16 s to render in the background | Whole bank, first weapons ready much earlier |
| Skyline | 2.5 MB, 119 ms to build; about 7 µs per 300 m ray | Megacity (49,000 buildings) |
| Tactical map base | at most about 2.5 ms per frame until finished | by design |

Worst cases on that machine include delays caused by other programs. The cost of moving markers and drawing the map in a real browser has not been measured separately.

Ideas not tried: rendering the bank at a lower rate on phones, dropping variants to save memory, drawing the map's density only when it changed.

## 8. Testing
Run from the project folder. Screenshots go to `shots/`. The browser tests need Playwright with Chromium and draw with a software renderer, so they are slow; allow minutes for the big maps.

| Command | Shows |
|---|---|
| `node test/g_cam.mjs` | Camera input with fake pointers. Drag, wheel and double tap slip 0 m, pinch about 5 m, 0 stray taps |
| `[SKY_MAP=mega] node test/g_track.mjs [troops,pods]` | Real simulation, follow phases, offers, refused orders. "max dv" should normally stay below about 150 m/s per frame; higher means the camera jumped |
| `[SKY_MAP=metro] node test/g_arr.mjs` | How often a shot can be built for each kind of arrival, and the order of shots in a film |
| `node test/g_ui.mjs "test&quality=low&cmd=auto" "<js>" shots/a.png 390x844 1` | Real page, runs the script, takes a picture. Separate several jobs with `@@`; `mockOps()` supplies invented battles; `LOG=1` prints the console |
| `node test/g_film.mjs shots/f 640x360 60 "quality=low"` | Film mode, a picture of each shot. A last argument starting with `!` forces shots and waits until they are possible |
| `node test/g_audio.mjs bank` and `... mix 24 30 mid out.wav` | Levels and spectra; mix should show `clip` 0 and a peak below 0 dB |
| `node test/r2_ui.mjs 390x844 classic` | Every button and flow with fake touch; reports overlaps, small controls and page errors |
| `sh test/g_sheet.sh out.png 3 400 a.png b.png ...` | Contact sheet; the pictures must have the same proportions |

Sizes worth checking: 360x740, 390x844, 844x390, 1280x720.

Expected reports that are not failures: `r2_ui` cannot tap `#m-grow` on phones (the small map itself is the button), and lists markers and the follow bar as covered while the menu, sheet or large map is open above them. "Slow frames" in `g_track` are usually other programs on the machine.

In test mode the main loop does not run. Time only moves through `__step(seconds)` or `G.frame(dt)`. `window.G` exposes engine, simulation, cinema and interface; `G.cinema.track` is the `Track`. Hand-written stepping that skips the light update can give overexposed pictures; that is a fault of the script, not of the scene.

## 9. Known gaps
- The settings button always starts as "Light: golden hour", even if the `light` parameter chose another one.
- `rig.onTap` and `pick` in `main.js` are unused, because `rig.tapHook` handles every tap.
- Artillery and forward bases appear only at the end of planning, until `clearPlace` can remove them.
- The restart button cycles through five checked seeds on Classic. On the big maps it restarts the same city, because only seed 7 has a pre-built file.
- Low landing shots do not avoid burning wrecks, and can end up right beside one.
- Not checked: frame cost and touch feel on a real phone for the tracking and map features, sound by ear, and the fleet, mothership crash and falling colossus shots by eye.
