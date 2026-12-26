# Tornado
Part of Disaster mode. Contract and hub: `docs/DISASTER.md`.
| File | Side | Role |
|---|---|---|
| `vortex.js` | both | everything as a function of the item's numbers and its clock: place, size, strength and stage of each funnel, the wind round it, gloom, rain, hail, wall cloud, lightning |
| `sim.js` | worker | `TornadoSim`: damage, wreckage as missiles, landmarks, fires carried along, `sample()`, `state()` |
| `view.js` | page | `TornadoView`: which funnels are drawn, colour of the dust, light of the scene, `D.fields`, `subject()` for cameras |
| `funnelgpu.js` | page | funnels, satellites, wall cloud and dust bowl, marched into one picture |
| `stormgl.js` | page | cloud base, rain curtains, rain and hail at the lens, wreckage, dust streaks, lightning: one draw each |

**One source of truth.** Both sides call `funnel(p, i, t, o)` with the numbers in `state()` (`ef, x, z, x2, z2, speed, twins, seed, len, dur, lead`), so an item from `S.items` can be passed as `p` at any clock time. No funnel data is sent.

**Course.** `lead` 60 s by default; the stages squeeze into a shorter one. `stage`: `gather`, `wall`, `dust` (whirl on the ground, funnel comes down), `touch`, `mature` (`multi` at EF4 and 5), `rope`, `calm`, `over`. The funnel starts and ends exactly on the two chosen points and wanders round the line between them. EF0 to 2 let go of the ground now and then. Twins touch down 9 s and more after the first.

| EF | Strongest wind m/s | Core radius m | Cloud base m |
|---|---|---|---|
| 0 / 1 / 2 | 34 / 44 / 55 | 12 / 18 / 30 | 760 / 800 / 860 |
| 3 / 4 / 5 | 67 / 82 / 98 | 48 / 72 / 105 | 930 / 1020 / 1120 |

**Wind** (`windAt`). Turns `2x / (1 + x^2)` at x core radii, fading far out; runs inwards near the ground, up in the core; travel is added, so one side is stronger; at EF4 and 5 three or four satellites circle in the core. Page: `D.fields`, y = absolute height.

**Damage.** `FALL` = gust at which half the buildings of a kind come down, times 0.84 to 1.18 fixed per building. A building loses one step at a time: windward corner, roof, upper storeys and windward side, collapse or swept away. Above seven storeys: single edge cells and part of the roof, never so much that a storey fails; only in the core of an EF5 may a frame buckle. Trees, street furniture and landmarks react to `EV.EXPLOSION` of kind `COLLAPSE`, sent a few times per second.

**Light.** `TornadoView` multiplies sun, sky, ground and fog and takes the factor off again through `D.undo`, called first in `DisasterView.update`, so other parts always see untouched values.

**Lightning.** `bolt(p, n, o)` lists every flash; `D.part.TornadoView.onBolt = b => {}` fires when one is shown (`x, z, k, ground`), meant for thunder.

**Presets.** Picture 256 / 320 / 384 / 448 / 576 / 704, a quarter marched per frame, steps 32 / 34 / 38 / 44 / 58 / 58. Med: 3 full passes, 5 to 7 draws, about 25k triangles, about 8 MB plus 1 MB of noise shared with the mushroom cloud. With a mushroom cloud in view the funnel picture is renewed every other frame. At most three funnels are drawn at once, over all running tornadoes.

**Knobs.** `vortex.js`: `WINDS`, `CORE`, `BASE`, `swirl`. `sim.js`: `FALL`, `TALL`, missiles `it.mis`, scenery `it.pop`. `view.js`: `DUST`, `lit` (how the storm dims), width of the funnel (`R0`). `funnelgpu.js`: `alb`, `Hd` and `rd` (dust bowl).

**Tests.** `SKY_MAP=classic node test/tor_sim.mjs <ef> <speed> <twins> [x z x2 z2]` damage by distance, tick time. `bash test/t_tor.sh name "ef=3&d=1500&cy=100&ly=330" -10,60 2` the picture alone (`twins, light, ql, a, fov, dust, fire, run, orb`). `node test/tor_shot.mjs name classic 4 1 "" "24|cam,1300,120,1.2,250,50"` the real game, `cam` = distance, height, angle, look height, field of view; `MORE='[{"kind":"nuke",...}]'` adds others.

Never divide a noise coordinate that contains the running clock by something that varies in space: the pattern turns into ribs.
