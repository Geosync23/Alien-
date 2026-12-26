# Tsunami
Part of Disaster mode. Contract and hub: `docs/DISASTER.md`.
Files in `src/disaster/tsunami/`:
| File | Side | Role |
|---|---|---|
| `wave.js` | both | the wave out at sea: `eta(s)` level in time, `travel()` travel-time map round islands and headlands, `STAGE`, GLSL twin of `eta` |
| `water.js` | worker | `Water`: shallow-water solver, obstacles, active tiles |
| `flow.c`, `flow_wasm.js` | worker | the two inner loops with SIMD, 4 times faster than the same loops in `water.js`, which stay as fallback. After changing one change the other, then `node tools/tsunami_flow.mjs` (clang) and `node test/tsu_flow.mjs` |
| `damage.js` | worker | buildings, bridges, landmarks |
| `sim.js` | worker | `TsunamiSim`: clock, forcing, export, `sample`, `state` |
| `view.js` | page | `TsunamiView`: data, blending, page field, `subject`, `info` |
| `surface.js`, `breaker.js`, `spray.js`, `mud.js`, `overrun.js` | page | water surface, breaking wall, particles, flood marks, splash over the lens |

## Simulation
- **Grid:** 8 m on classic (512²), 12 m metro, 16 m capital and mega (832²). Depth in the cell, speed on its faces, momentum carried from upwind (after Stelling and Duinmeijer), so bores, jumps and dry fronts come out by themselves. Only tiles of 16 x 16 cells with moving water are computed; a tile at rest sleeps.
- **City as obstacle:** every standing ground-floor cell sets bits in a 4 x 4 raster per cell. From these come the open share of a cell and of each face. Same flux through a narrower face = faster and lower: that is the Venturi effect, no formula is added for it. Lost ground floors and fallen buildings open their cells at once.
- **Sea:** farther than 260 m from a shore nothing is computed; the law `eta(t - tau) * amp` holds there. Between 260 and 150 m the computed water is pulled towards it. `tau` = 0 at the shore point that was picked, so t = 0 is the blow there; other coasts are hit earlier or later. Fronts are slow and high near the shore, faster and lower far out.
- **Order in time** (one wave): from -104 s the sea goes out (4 + 0.42 x height, at most 15 m), 0 the wall, up to 105 s high water, falling to 205 s, pull until 250 s, sea level by 420 s. Next wave after 270 s, sizes `AMPS`. Afterwards the ground slowly swallows the pools.
- **Clock:** if the flow cannot keep up (rate 30 chosen by hand), the clock of the tsunami is held back; accuracy never suffers. `skip` puts the sea where the law has it.
- **Damage:** load = depth x speed² + pressure difference, times up to 1.6 for debris. `STRONG` = load at which half of a kind is lost, times .62 to 1.77 by chance. Light houses lose a wall, then float off; stout ones lose ground-floor walls from the upstream side up to a share that follows the load: below about 1.7 times their strength they stand on what is left. Bridges: water at the deck with speed. Landmarks: small `EV.EXPLOSION` of kind COLLAPSE, because only events reach both sides.

## Picture
- **Data:** level as half floats, speed + foam + mud as 8 bit at half resolution, 5 times a second; strikes (up to 120); flood mark once a second. The page blends two states and therefore shows the water about 0.25 s late (`lag`).
- **Surface:** nested grids round the view, finest cell 2 to 4 m, vertices slide onto the coarser grid before each edge. It replaces the city's water plane from the first tsunami on. Shoreline per pixel from level minus terrain. Foam and waves are carried by the flow in two fading copies. **Never turn a pattern into the local direction of flow: at map coordinates that tears it into marble. Smear noise along the flow instead.**
- **Wall:** the contour `tau = t`, one instance per piece, profile of 15 points from swell over curl to heap (`swell`, `curl`, `fall`): back, crest, lip, its underside, hollow face, foot. The foot reaches 5 m under the trough, so the wall is closed from every side; white water is drawn where it meets sea or ground (`groundH`, `ts_tex`). Its ends thin out by height (`s.alpha` with `H`), it dissolves within about 10 to 38 m of the eye.
- **Close up** (pixel under 0.35, 0.12 and 0.09 m): ripples down to some 0.1 m, clots, then foam lace (`lace`) and bubbles, floating dirt, smoother gloss. All behind tests on the pixel size, so high cameras skip them. Noise is read at `p + height * (.8, .6)`, or steep faces smear.
- **Overrun:** within a few metres the surface never rises above the eye (last lines of the vertex code in `surface.js`). When water or the wall (`Breaker.over`) passes the eye, `overrun.js` draws a sheet of white water for about 0.75 s, with a ring of spray; at most once in 6 s and never after a camera cut.
- **Flood mark:** alpha of the scorch map = 1 - level / 80 m, read in `material.js` when `uFlood.y` > 0. `uFlood.x` = how deep the sea bed is drawn.
- `fx.dust` is damped where water stands, and `rig.heightAt` is raised to the water so that the eye stays above it. Both are wrapped by the view, not changed in place.

## State (per item)
`stage` (calm, draw, horizon, shoal, break, surge, flood, backwash, next, drain, after), `wave` of `waves`, `height`, `wide`, `px, pz` front, `dx, dz` its direction, `dist` (negative = metres still to go, positive = metres inland now), `inland` farthest so far, `runup` m, `km2` ever flooded, `wetKm2` now, `torn` houses, `soft`.

## Knobs
`wave.js`: `one` (shape), `drawOf`, `PERIOD`, `AMPS`, `speed`. `water.js`: friction `.027 - .02 * p`, front steepness `1.4 * ih`, `UMAX`. `damage.js`: `STRONG`, `cap`. `sim.js`: `MB` ms per tick for the flow. `surface.js`: `TIER`. `breaker.js`: `uBH.x*(1.26...)` exaggeration of the wall, `TIER`. `spray.js`: `k`, 210 puffs a second.

## Tests
- `node test/tsu_flow.mjs` solver alone: mass, Venturi, pressure in front of and behind a block, compiled against JavaScript, 25 minutes.
- `SKY_MAP=classic node test/tsu_sim.mjs <height> <waves> <wide> <seconds> [skip]` stages, damage by distance and kind, tick times.
- `node test/tsu_shot.mjs ...` pictures; `node test/tsu_live.mjs serve ...` keeps a page open into which changed shaders are loaded (`send 'await hot(); ...'`, `quit`).
