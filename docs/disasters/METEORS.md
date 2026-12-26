# Meteor shower
Part of Disaster mode. Contract, start command and acts: `docs/DISASTER.md`. Design: `docs/PITCHES.md`.
| File | Side | Role |
|---|---|---|
| `fall.js` | both | the list of rocks and everything about their time: place, speed, end, stage, haze, glare |
| `wind.js` | both | wind behind the front of the big one |
| `sim.js` | worker | `MeteorSim`: what each blow does, shocks, craters, fires, acts, `sample()`, `state()` |
| `view.js` | page | `MeteorView`: rows for the shaders, light, scars, `falling()`, `subject()`, `onHit`, page field |
| `meteorgl.js` | page | trails, heads, thrown earth, lumps, thin dust: five draw calls |

**One source of truth.** `rocksOf(p, half)` builds the same list on both sides from the numbers in `state()` plus `more` and `broken`. A rock is a straight line with a clock, so any time can be asked directly. No rock is ever sent. `test/met_sim.mjs` compares both lists.

**Rocks.** Kinds `K`: grain (streak only), fist, car (2.5 to 6 m), house (8 to 16 m), big, clod (thrown out by the big one, falls back). Speeds are about a tenth of real ones, so that one sees them come. The field is an ellipse along the flight, longer the flatter the angle.

| `big` | Size | Energy | Speed | Under 38 degrees |
|---|---|---|---|---|
| 1 warehouse | 25 m | 1.2 kt | 640 m/s | bursts 520 m up, half the energy |
| 2 stadium | 60 m | 11 kt | 560 m/s | bursts 950 m up, half the energy |
| 3 mountain | 150 m | 140 kt | 460 m/s | always reaches the ground |

Energies are far below nature on purpose. It arrives 9 s after the shower ends. `stage`: `star`, `streaks`, `stones`, `rocks`, `pause`, `big` (last 7 s), `impact` (9 s), `fallback`, `after`.

**What a blow does.** Car and house: a tower in the way loses its corner first (`raycast` along the path), then `explode` in steps along the flight, small crater, `EV.EXPLOSION` for scenery and landmarks, sometimes fire. Every blow and burst leaves a shock at 340 m/s that breaks fronts up to 11 times its reach. Big: `burstOf()` gives the front, `NukeSim._wave` the damage, up to three craters in a row along the flight. No `EV.DET`, so no mushroom cloud, no nuclear sound.
**Water.** Splash and no crater. `big` 2 or 3 in water starts a tsunami (22 or 48 m, 16 s run-up); its sea is built when the shower is ordered.
**Acts.** `more`: a car or house sized rock lands at x, z after 2.8 s. `break`: the nearest falling rock (at most 1500 m off, the big one counts three times as near) becomes 9, 18 or 24 small ones. A nuclear burst close to the big one breaks it too.

**Picture.** Each rock is one row of 12 numbers; ribbon, head and flash follow in the shaders. Rows are rebuilt only when the list changes, the clock jumps, or every 4 s if there are more than fit. 24 slots hold thrown earth; slot 0 belongs to the big one. Dust is kept thin so that breaking buildings stay visible; the plume of the big one leans back along its way and must never become a stalk with a cap.
**Light.** `uBurst` is the lamp of the big one, 100 km wide while it comes, so all shadows move. The red sky multiplies sun, sky and fog and is taken off again through `D.undo`, which now runs last one first.

| Preset | min | vlow | low | med | high |
|---|---|---|---|---|---|
| Rows / ribbon steps | 260 / 12 | 340 / 14 | 420 / 16 | 620 / 22 | 900 / 30 |

**For others.** `D.part.MeteorView.onHit = h => {}` at every blow (`id, k, d, r, x, y, z, air, water, big`), without the delay of sound. `falling(it, out)` lists what a tap can pick.

**Knobs.** `fall.js`: `BIG`, `SPEED`, `RAD`, counts in `rocksOf`, `haze`. `view.js`: `THROW`, `BTHROW` (height of thrown earth). `meteorgl.js`: `al` (dust), `th` (how long a trail glows).

**Tests.** `SKY_MAP=classic node test/met_sim.mjs <amount> <big> <angle> [x z] [acts 0..2]`. `bash test/t_met.sh name "big=2&angle=50&rel&cz=2600" -3,4,30 2` draws it alone (`rel` = seconds from the big one, `brk=4` breaks it 4 s before). `node test/met_shot.mjs name classic <big> <angle> "" "26|cam,1700,260,2.2,420,60"` the real game; `P` overrides the start command, `MORE` adds disasters.
