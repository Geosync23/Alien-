# Disaster mode
A second product on the same city: no aliens, no armies, only the city and what happens to it. First disaster: a nuclear burst, meant as a **simulation**, not a movie bomb. Tsunami, tornado and earthquake follow later. The alien game's nuke (`src/fx/nuke.js`, `ships.js`) is separate and stays separate.

## Parts
| File | Side | Role |
|---|---|---|
| `src/disaster/nuke/physics.js` | both | every law: overpressure, front, wind, heat, fireball, cloud, crater. From Glasstone & Dolan 1977, checked by `test/dis_physics.mjs` |
| `src/disaster/nuke/burst.js` | both | `burstOf()`: all derived numbers of one burst; registers its shock front |
| `src/disaster/sim.js` | worker | `Disaster`: damage by overpressure and building type, fire grid, firestorm, late collapses, clock and time-lapse |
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
`{cmd:'disaster', kind:'nuke'}` starts the mode, `{cmd:'detonate', x, z, W, hob:'air'|metres}`, `{cmd:'warp', v}` with 0 = automatic, 1, 4, 12, 30.

## Tests
- `node test/dis_physics.mjs` model against the book.
- `SKY_MAP=classic node test/dis_nuke.mjs 15 air 60` destruction by distance, tick times.
- `node test/dis_shot.mjs <name> <map> <kt> <air|hob> "<query>" "t@warp|x,z,dist,pitch,yaw;..."` real pictures.
