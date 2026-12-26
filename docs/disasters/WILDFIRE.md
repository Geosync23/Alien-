# Ember wind: a wildfire driven by a wind that can turn
Part of Disaster mode. Contract and hub: `docs/DISASTER.md`. The design it follows: "Ember wind" in `docs/PITCHES.md`.
| File in `src/disaster/ember/` | Side | Holds |
|---|---|---|
| `law.js` | both | kinds of fuel and their tables, spread laws, wind with its gust front, the plane's flight |
| `sim.js` | worker | `EmberSim`: cells, front, embers, houses, acts |
| `view.js` | page | `EmberView`: files what caught fire, scorches the ground and trees, light, `subject`, `nearest`, `wind` |
| `embermesh.js` | page | the pictures |
| `test/ember_sim.mjs` | node | `SKY_MAP=classic node test/ember_sim.mjs <x> <z> <x2> <z2> <wind> <dry> <clock s> [map.ppm] ['[{"at":60,"act":"wind","wx":0,"wz":20}]']`; `LEAD=0` without run-up. A line per 30 s and a map of what burnt |

Times are compressed about threefold.

## Simulation
**Cells** of 8 m in tiles of 256 m, made when the fire comes near (20 KB each), so cost follows the fire and not the map. One fire for all items; items only light it.

**Fuel** comes from the city mask, the parcels and canopy of the countryside, tree and hedge props, and building footprints. Seven kinds: sparse, grass, crop, garden, wood, tree, house. Roads, water, plazas and dense downtown blocks do not carry it.

**Spread.** Each burning cell adds progress to its eight neighbours: `RATE` of the fuel x `windRate` x `dryness` x an ellipse along wind plus slope (`ecc`, `lobe`). Heat reaches across one bare cell weakly, large flames across two. That is why roads slow it and wide ones stop it without embers.

**Embers.** Burning cells throw them downwind, 7.5 s of wind on average times dryness, at most 1.7 km. They smoulder some seconds and light what they can, also across the river. A tornado in the flames drops them all round.

**Houses** collect heat (`STAND`, seconds next to full flames). One in five is lucky and mostly survives. Then: flames, roof falls in at about 38 s, walls at 92 s (timber always, brick half the time), a chimney stays. Buildings of more than two or three storeys are handed to the shared `Fire`; small ones feed it a little. `Fire._gut` leaves alone what this module is taking down.

**Wind** is city-wide and reaches everybody through `sample()`; at street level 60 %. A turn starts 760 m upwind of the head and travels at 48 m/s as a gust front. `hub.breeze` holds it; `fire.js` sends its sparks that way.

**Arc.** Held back during the run-up, full from t = 0. After 7 minutes without a new fire or a turn of the wind it tires, and is nearly out at about 15.

**Acts.** `wind` {wx, wz}. `plane` {x, z, x2, z2}: at most 520 m, one every 9 s, 34 m wide; puts out ground fires, wets fuel for 260 s, saves most houses that have only just caught. `break` {x, z, x2, z2}: at most 1600 m, 18 m wide, cut at 42 m/s; embers still cross it.

**Water** deeper than 15 cm puts cells out, rain slows and shortens the fire.

**State:** `stage` (`wind`, `column`, `ridge`, then `grass`, `crown`, `suburb`, `race`, `dying`, `ashes`, `over`), `wx`, `wz` the wind now at the head without gusts, `wind` with gusts, `ha` burnt hectares, `hb` houses burning, `hl` lost, `hc` ever caught, `jump` spot fires, `front` metres, `px`, `pz` the head, `ready` seconds until the next plane, `planes`, `cuts`, `power`, `over`.

**Bulk `ember`:** Float32 x 5 per entry: x, z, clock, kind (1 to 7, 8 chimney, -1 put out, -2 cleared), height of a roof. At most every second tick.

## Picture
A cell is written once into a ring of instances; the shader works out its flames from its age. Nothing is moved per frame.
| Mesh (order) | What | Triangles, med, full |
|---|---|---|
| `ember-strips` (7.5) | dropped red strips, firebreaks | 4.5k |
| `ember-glow` (8.55) | faint glow of whole blocks | 1k |
| `ember-flames` (8.6) | one card of tongues per cell, 1 to 40 m, bent by the wind | 26k |
| `ember-smoke` (10.4) | puffs that rise little and run downwind; thin on purpose | 4k |
| `ember-drop` (11), `ember-plane` | red cloud, flying boat | 1k |
| `ember-sparks` (14.5) | sparks torn off the flames | 22k |
| `ember-air` (14.8) | rivers of embers and ash round the camera, streaks of dust | 4k |
| `ember-chimneys` | chimney and hearth of lost houses | 50k at 700 |

**Smoke follows the turn** of the wind: `uPh` is the way the wind has gone in the last 60 s. **Trees** are charred through `PropRenderer.set` and `RuralRenderer._mark`, the ground through `env.stamp`, a few per frame. **Light:** a brown sun, taken off again through `D.undo`; this part puts itself first in that list, because the last one on must be the first one off. While a wildfire runs without a nuke, `Ground` keeps its own columns and glow in the background.

**For others.** `subject(it, o)`: head of the fire. `nearest(x, z, o)`: `x z` nearest flames to the camera, `d` distance, `k` strength 0 to 1, `up` 1 when the place lies downwind. Four times a second.

## Knobs
`RATE`, `BURN`, `TALL`, `TAKE` in `law.js`; `_tire`, `STAND`, `rate` in `_embers` in `sim.js`; `TIER`, `want` (dimming) in `view.js`; `al` in `Smoke`, `uNight` factor in `Glow`.

## Measured
Worker, this machine: 1 to 2 ms per tick with 3,000 burning cells, 5 ms with 9,000. Page update about 0.01 ms, plus a scan of the live cells four times a second. Classic, 14 m/s, dry .6: 1,000 houses in 11 minutes of clock.

## Known limits
- No phone was measured, and only stills were looked at.
- A ring holds a limited number of cells (13,000 on med). In a very large fire the oldest flames end early.
- The countryside beyond the map does not burn; draw the line inside the map.
- Firebreaks run over roads and cannot be undone. Fire engines are not built.
- Trees do not sway.

## Pace (tuned in release 6.2)
Classic, four minutes of real time in automatic time-lapse: wind 13 m/s, dry .6 leaves 89 % of the city standing, wind 26 m/s, dry 1 leaves 45 %. First version: 98 and 96 %. What made the difference: streets take a third to two thirds of the rate instead of a tenth to a quarter (`far` in `_step`), three times as many embers, houses catch at 55 % of the heat (`_warm`), and the wind fans large buildings through `fire.gale`.
