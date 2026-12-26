# Missile base, launch and fall; fires without a burst
Part of Disaster mode. Contract and hub: `docs/DISASTER.md`.
| File | Holds |
|---|---|
| `launch.js` | `Launch`: which silo belongs to which item, fills the few buffers each frame, `track`, `shots` |
| `launchpath.js` | `Flight`: every stage and position as a pure function of the clock; site search; camera shots. No THREE |
| `launchmesh.js` | the six draw calls |
| `test/launch.js` | the run-up alone at any script second: `node tools/shot.mjs test/launch.js shots/la --q "test&usebin&map=classic&lead=60&light=1&n=3" --at 5,20,31,33` |

Shown for items of kind `nuke` with `lead` of 3 s or more. Made for the eye; nothing in it describes a real system, and the flight is compressed (up out of sight, down on the same city).

**Script.** Stages are written for 60 script seconds `u` and scaled: `t = u * lead / 60 - lead`.
| u | |
|---|---|
| 1 | warning lamps turn, vents steam |
| 6 to 24 | the seal breaks with a jerk, a pause, then the lid swings up; dust runs off its edge, cold vapour spills over the rim |
| 28.6 | ignition in the shaft, jets from the two exhaust ducts |
| 31 | lift-off; the foot clears the rim at about 33 |
| 42 | first stage falls away, tumbling |
| 46.5 | out of sight |
| 48 to 60 | the warhead falls: star, streak, `t = 0` exactly at `it.g + it.hob` |
Smoke and trail bend with the wind and are gone 280 clock seconds after the strike. The field stays.

**Site.** `findSite` looks for the flattest ground 620 to 1700 m beyond the edge of the map, high enough and away from water and the sprawl houses; the yard is a levelled terrace with banks, so any slope works. Heights beyond the map come from `Ground.backH` on the corner grid of the backdrop: **the list `far` in `launch.js` must stay the same as in `src/city/ground.js`**. Found: classic (-328, -3748), metro (-5318, -465), capital (1118, -6342), mega (1346, -7636). Six silos; the seventh launch at the same time shares one.

**The shaft** is a disc whose shader traces walls, lamps, missile and fire, so the terrain needs no hole. It is only meant to be seen from above the rim.

**Cameras.** `D.part.Launch.track(t, out, it)` gives `x y z dx dy dz v kind` (`silo`, `ascent`, `gap`, `fall`, `gone`). `shots(it)` gives `[{from, to, name, pose(t, out)}]` without gaps from `-lead` to 0: `field`, `door`, `shaft`, `launch`, `chase`, `stage`, `fall`, `street`. A pose is `x y z lx ly lz fov`; draw with `camera.far` 30000 and near 1. `street` stands at the road corner with the freest view of the fall.

**Cost.** Six draws plus shadows of yard and parts, one more pass of the smoke at half size; about 0.03 to 0.1 ms per update.

**Knobs.** Times: `U`. Lid: `doorAt`, `DOOR_MAX` (the smoke shader repeats the formula). Climb: `climb` and its derivative `speed`. Fall: `D0`, `e` (steepness). Smoke: `NP` and the ranges `A` to `D`.

## Fires without a burst (`ground.js`)
`update` has two halves. `_burst` does what only a burst does. Flames, columns, deck, embers, haze, dim light and rain follow `S.grid`, `S.burning`, `S.storm` and `ft`, the clock seconds since something burns, for every kind. While nothing burns `Ground` returns at once and draws nothing. After a storm without a burst it rains black until the fires are nearly out. `_wind` asks `D.sample` for ten columns' share and 72 points of a 24 x 24 window per frame, only when some part has pushed a field; strong wind is damped softly (28 m/s and more).
