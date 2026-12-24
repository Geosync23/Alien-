# Architecture
## Big picture
```
                Web Worker (20 ticks/s)                          Main thread (display rate)
 commands  ->  World.step()                                      host.js: queue of snapshots, smoothed display clock
               director -> queued commands -> ships              pacing.js: spreads the work of a tick over several frames
               -> combat -> heavy -> destruct -> craters   ->    renderers: FX, City, Landmarks, Structures, Units, Ships, Heavy
               snapshot: units, events, ships, heavy, ops        camera, cinema, tracking, planning, interface, audio
```
The simulation runs one to two ticks ahead. The page interpolates between the last two snapshots on the GPU (`uAlpha`), so motion is smooth at any frame rate, and pause, slow motion and fast forward only change how fast display time advances. If the worker cannot start, the same `World` runs inline.

## Start-up (`src/main.js`, `boot()`)
1. `guard()`: if the last start with this map and quality never got going, step down one quality level or map (prevents crash loops on phones).
2. Engine, then `prebuilt()`: download `city-<map>-7.bin` with progress; on any problem the worker generates the city.
3. `createSim()`: the worker builds `World`, sends the city back.
4. Renderers are created one by one through `mk()`; a class may offer `static async create(ctx, city, caps, breathe)` to yield between steps.
5. Warm-up: compile (max 15 s) and draw everything once (max 9 s). Then the opening screen.
Test mode (`?test`) skips the live loop and exposes `window.__step(t)`, which advances to simulation time `t` deterministically. `window.G` holds everything for debugging.

## Folders
| Folder | Side | Role |
|---|---|---|
| `src/shared` | both | constants and enums (`const.js`, the binding contract), terrain helpers, event buffer, random numbers, city file packing |
| `src/sim` | worker | world, combat, motherships, auto-battle script; `host.js` is the page's side of the bridge |
| `src/heavy` | both | `sim.js` in the worker, the rest renders |
| `src/city` | both | generators in the worker (or at bake time), renderer on the page |
| `src/structures` | both | `massing.js` shared, `destruct.js` worker, the rest renders |
| `src/landmarks` | both | placement and bases are pure, the rest renders |
| `src/units`, `src/fx`, `src/render`, `src/core`, `src/audio`, `src/ui.js` | page | models, effects, engine, camera, sound, interface |

## The snapshot
- **Units** `Float32Array`, 8 values per slot, slots stable per kind (`K`, `CAP`, `slotRanges`). Air: x, y, z, roll, vx, vy, vz, flags. Helicopter-like craft store yaw instead of roll. Ground: x, y, z, aim yaw, yaw, speed, aim pitch, flags. Flags in `FL`; `NEW` means do not interpolate from the previous position.
- **Events** 12 values each: type, x, y, z, a..g, delay within the tick. Types and fields in `EV`.
- **Ships** 16 values each (`SH`), up to 3. **Heavy** 16 values each, up to 48 (`src/heavy/layout.js`).
- **ops** plain object, 4 times a second: battles, deployments, bases (format in `docs/SIMULATION.md`).

## Conventions
Metres, seconds, Y up, origin at downtown, world spans ±`HALF`. Yaw: forward = (sin, 0, cos), equal to THREE `rotation.y`; models face +Z. Building cells are 7 x 7 x 7 m (two storeys). Colours are linear, lighting is HDR, emissive above about 1.5 blooms. Water level is 0.

## Maps
| | classic | metro | capital | mega |
|---|---|---|---|---|
| World width | 4096 m | 9216 m | 11264 m | 13312 m |
| `TERRAIN_N` (8 m) / `MASK_N` (4 m) | 513 / 1024 | 1153 / 2304 | 1409 / 2816 | 1665 / 3328 |
| Buildings / props | 9,155 / about 123k | 21,613 / about 317k | 35,809 | 49,006 / about 655k |
| Shipped as | generated on the device | 6.3 MB file | 9.5 MB file | 13 MB file |
`METRO` is true for the three big maps, `MEGA` for capital and mega, `CAPITAL` only for capital.

## Budgets (medium quality, phone)
Up to 260 draw calls and 1.8M triangles per frame including shadows; sim tick 95th percentile at most 16 ms; main-thread arrays at most 180 MB; GPU about 300 MB; worker about 300 MB; download at most 15 MB.
Last measured on mega: 153 draws at most at street level, 1.62M triangles in the worst low view, 176 MB of page arrays, tick p95 about 15 ms, about 280 to 350 MB for the whole node process. All with software rendering on a shared machine.
