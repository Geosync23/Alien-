# Earthquake
Part of Disaster mode. Contract and hub: `docs/DISASTER.md`.
| File | Side | Role |
|---|---|---|
| `motion.js` | both | every law: fading with distance, waves, envelope, resonance, fault, visible roll; the same as GLSL (`quakeVert`, `QUAKE_FRAG`). No THREE |
| `sim.js` | worker | `QuakeSim`: plan of all shocks, damage, spans, landmarks, liquefaction, slides, gas |
| `view.js` | page | `QuakeView`: uniforms, leaning buildings, power, sparks, water mains, the eye |
| `cracks.js`, `dust.js`, `birds.js` | page | one draw call each |

**Start.** `{cmd:'start', kind:'quake', x, z, mag 5..9.5, freq .3..5, dur s, after 0|1, lead, depth? km (10), strike? rad}`. Without `strike` the fault takes the direction that crosses most of the city. `t = 0` is the P wave at the epicentre; the S wave follows `gapOf()` seconds later (3.1 s at 10 km). `rangeOfShake(mag, g)` gives ring sizes from the law the simulation uses.

## Laws
- **Scale.** One metre of map counts as `STRETCH` (3.6 to 8) metres of ground where shaking fades, and waves run as much slower. On the Megacity the S wave needs 15 s from the middle to the edge, on Classic 8 s.
- **Peak acceleration:** Boore, Joyner & Fumal 1997, growth damped above M 8. Distance is measured to the fault, not to the epicentre. Intensity: Wald et al. 1999. Fault length and offset: Wells & Coppersmith 1994. The constants were written from memory, not looked up again.
- **Soft ground** (low land near water, `soft()`): 25 to 85 % stronger, slow motion most.
- **Resonance.** Natural frequency = 5 / cells of height (a storey is .1 s of period), 15 % scatter. `answer(f, fn)` is a damped oscillator plus a broad-band share. A slow roll breaks towers, 1 Hz the blocks of eight to twelve floors, a fast rattle low houses.
- **Damage** adds up as a root of squares and stays for the aftershocks; a hurt building answers more. Shares of its strength (`LV`): .3 cornices and dust, .5 a wall patch, .74 more walls, a lean, gas, 1 the fall: soft ground floor, one weak storey, or snap and topple. Each building has its own strength (log-normal).
- **Spans** have their own strength; one that falls loads its neighbours, some follow half a second later.
- **Fault** from M 6.3 and shallower than 22 km: tears from the epicentre outwards, up to 9 m sideways and 3 m up. At most two in a game. **Slides** on steep land without buildings are chains of craters, the last two with negative depth (the heap). **Mud** and tilted or sunken buildings on soft ground from M 5.9.
- **Shocks.** Foreshocks in the run-up; 3 to 13 aftershocks by Omori, Bath (strongest 1.2 below) and Gutenberg-Richter over about seven minutes. Clock 1 while the ground moves, 4 between aftershocks.

## How the picture moves
`makeWorldMaterial` calls `quake()` last in the vertex shader, **after** `vWP` is set: only the position on the screen moves, light, shadows and street patterns stay with their place. So shadows do not sway. A material may set `qa` (foot of a rigid thing) and `qs` (height above it, full height if it swings, building number + 1). `uQn` = 0 skips all of it, one comparison per vertex and per lit pixel. `uQT` holds lean x, z and sinking per building. Land never dips below the water line, the sea bed never comes above it. The roll is about ten times calmer near the lens and 2.5 times stronger from far above.
`QuakeView._eye` lets the camera ride the ground and tremble at the pace of `freq`, at most 3.2 Hz; with reduced motion only the new steps of the terrain remain.
Power: blocks of about 390 m go dark for good, up to 78 % at the centre, others flicker (`q_power`; materials in `POWERED`).
Worker to page: `bulk.quake`, records of 8 floats (`REC`); lasting ones are all sent again every 100 ticks.

## Knobs
`TOUGH`, `CAP`, `LV`, `budM` (what may break per tick; too low makes great quakes look weak), `lThr` landmarks, `sThr` spans, limits in `_streets`, `_gas`, `_boil`. Picture: slope `.06` in `quake()`, `lim` (largest sway, 5 % of the height), dust `.42` in `Dust.add`, `.0055` in `Dust.update`.

## Tests
- `SKY_MAP=mega node test/dis_quake.mjs <mag> <freq> <dur> <seconds> [after]`: damage by distance and height, spans, landmarks, tick time.
- `node test/dis_quake_shot.mjs <name> <map> '{"mag":8,"freq":0.8,"dur":35,"lead":20}' "quality=med" "-3|0,0,1400,.5,.7;16"`: pictures at clock times; `COST=1` adds page time.

| Megacity, 35 s | fallen in all | cells high 1 / 3 / 5 / 9 to 11 / 12 to 16 |
|---|---|---|
| M 7, .4 Hz | 3 % | 1 / 3 / 7 / 42 / 62 % |
| M 7, 1 Hz | 7 % | 1 / 14 / 62 / 4 / 10 % |
| M 7, 4 Hz | 11 % | 21 / 1 / 1 / 1 / 6 % |

## Known limits
Water does not slosh. Landmarks ride the ground but do not sway. Shadows of swaying and leaning buildings stay where they were. Rays, people and cars of the simulation do not know the offset along the fault; cars may stand over the crack. The dust surface cuts buildings in a line. Not measured on a phone.
