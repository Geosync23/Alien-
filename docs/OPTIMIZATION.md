# Optimisation round (release 4)
**Owner's brief:** two more graphics presets below today's lowest, keep the highest where it is; presets reachable from the main menu and in the game; and a real optimisation pass to raise frame rates, especially "when things get really crazy", **without losing any visual effects and without losing any density** (units, buildings, props, particles).

## Rules
- On presets low, med, high, ultra: no visible loss. A change passes only if before and after look the same at normal viewing size, in stills and in motion. Fewer triangles or cheaper shading are fine when nobody can see it. Counts of units, buildings, props, effects must not drop.
- Only the two new presets (`min`, `vlow`) may trade looks for speed, and even they keep every effect type and every unit; they get cheaper versions, lower resolution, shorter detail distances.
- Army size is now separate from graphics (`ARMY` in `render/env.js`; `mem.army`, `?army=`). Never tie unit counts to a graphics preset again.
- Baseline for comparisons: commit `1cf6752` (release 3).
- `quality.id` is the chosen preset; `quality.name` is the detail tier used by tables (`min` and `vlow` report `low`); `quality.lod` is an extra multiplier on detail distances for them.

## Where to log
Each finding and change goes in the table below: what, where, saved (how measured), visual risk, verdict of the reviewer.

| Change | Files | Saving (how measured) | Visual check | State |
|---|---|---|---|---|
