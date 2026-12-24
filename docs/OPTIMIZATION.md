# Optimisation round (release 4)
**Owner's brief:** two more graphics presets below today's lowest, keep the highest where it is; presets reachable from the main menu and in the game; and a real optimisation pass to raise frame rates, especially "when things get really crazy", **without losing any visual effects and without losing any density** (units, buildings, props, particles).

## Rules
- On presets low, med, high, ultra: no visible loss. A change passes only if before and after look the same at normal viewing size, in stills and in motion. Fewer triangles or cheaper shading are fine when nobody can see it. Counts of units, buildings, props, effects must not drop.
- Only the two new presets (`min`, `vlow`) may trade looks for speed, and even they keep every effect type and every unit; they get cheaper versions, lower resolution, shorter detail distances.
- Army size is now separate from graphics (`ARMY` in `render/env.js`; `mem.army`, `?army=`). Never tie unit counts to a graphics preset again.
- Baseline for comparisons: commit `1cf6752` (release 3).
- `quality.id` is the chosen preset; `quality.name` is the detail tier used by tables (`min` and `vlow` report `low`); `quality.lod` is an extra multiplier on detail distances for them.

## Baseline hot spots (release 3, `med`, default army, 1530x697 = a 900x410 phone at dpr 1.7)
Measured with `test/q_gpu.mjs` (exact counts of shaded fragments and of executed texture reads per material, taken inside the shaders), `test/q_cpu.mjs` (main thread at 60 fps, GL draws muted), `test/q_tick.mjs` (worker tick in node). Scenes: `test/q_scenes.mjs`. "Screens" = shaded fragments divided by screen pixels.

| Scene | Main tris / draws | Near + far shadow tris | Screens shaded (avg / p95) | Where they go (screens x reads per fragment) |
|---|---|---|---|---|
| mega 75 s, street between tanks | 1.54M / 148 | 0.48M + 0.12M | 3.3 / 7 | AA launchers .80x13, bridge deck .74x14, tanks .62x14, fires .13x2, soldiers .13x13 |
| mega 75 s, battle 260 m | 1.20M / 127 | 0.41M + 0.14M | 1.9 / 3 | ground .58x18, water .49x20, parachutes .27x8, buildings .08x23 |
| mega 75 s, 2.5 km | 1.12M / 119 | 0.09M + 0.19M | 1.7 / 3 | ground .79x9, water .47x15, far buildings .22x21 |
| mega 75 s, 6 km | 1.17M / 78 | 0.09M + 0.16M | 1.6 / 3 | ground .91x9, water .45x15, far buildings .15x21 |
| metro 60 s, city beam, 1.5 km | 1.06M / 115 | 0.20M + 0.35M | 3.3 / 9 | fires 1.02x2, buildings .63x22, smoke .52x2, ground .34x11, trails .27x1 |
| metro 190 s, burning city 420 m | 1.26M / 107 | 0.98M + 0.49M | 3.5 / 8 | smoke 1.45x2, far buildings .41x22, buildings .37x24, ground .30x13, trails .30x1 |
| metro 190 s, burning street | 0.96M / 101 | 0.71M + 0.29M | 3.6 / 9 | smoke 1.40x2, buildings .97x22, props .43x10, ground .39x21 |
| metro 190 s, 2.5 km | 1.84M / 143 | 0.22M + 0.37M | 2.3 / 7 | fires .63x2, ground .49x9, far buildings .32x21, buildings .30x21 |
| metro, nuke after 5.6 s, 2.6 km | 0.60M / 107 | 0.19M + 0.31M | 4.0 / 7 | smoke 1.58x0.7, blast shell .95x1, far buildings .45x20, ground .41x8 |
| **metro, nuke after 9 s, 1.3 km (worst case found)** | 1.05M / 115 | 0.20M + 0.39M | **24.6 / 63** (max 138) | **dust 22.3x2**, buildings .73x23, ground .34x10 |

**Ranked**
0. Dust after a nuke: 22 screens of blended puffs, five to ten times any other scene.
1. World material per fragment (about 80 % of software GL time is the main pass): buildings 21 to 24 reads, far buildings 21 even when a house is a few pixels, distant backdrop 32, ground 9 to 21, water 15 to 20 plus 28 hashes.
2. Seabed fully shaded under opaque water: up to 0.49 screens wasted in coastal and wide views.
3. Opaque overdraw: units over units and over the road deck close up (3.3 screens), buildings .97 at street level.
4. Smoke: 1.4 screens when the city burns, up to 58 layers on single pixels.
5. Geometry that covers almost nothing: `structures` 240k to 876k triangles in every view for .00 to .30 screens (one page = whole blocks at full detail); `prop` up to 362k; `span` 167k from 2.5 and 6 km; fixed costs that ignore visibility (ship 29k each, debris 35k, backdrop 24k, particles 60k).
6. Shadows late in a battle: near cascade 0.7 to 1.0M triangles (props 345k, buildings 343k).
7. Main thread: 9.3 ms of CPU per frame at street level, 8.5 battle, 6.5 at 2.5 km, 5.8 at 6 km. Half is three.js submitting draws (`E.scene`), then `city.update` (median 1.7 to 2.1 ms in wide views, spikes above 20), `structures.update` (spiky), shadow lists.
8. Uploads: 290 to 360 KB per frame; units 163 KB of it in every view.
9. Worker tick (mega, node CPU time): p50 7.2, p95 21.7, max 105 ms, nearly all combat; single spikes ships 42, heavy 26, destruct 12, landmarks 9.
10. Final pass: 9 to 13 reads per output pixel, about 7 % of software GL time. Bloom, light shafts and light map together are negligible.

**What this cannot tell:** software GL gives counts exactly, but its times moved by a factor of 2 with the load of the shared machine, so times are only compared inside one run. It does not show memory bandwidth, tile behaviour, real vertex cost, heat or throttling on a phone.

## Where to log
Each finding and change goes in the table below: what, where, saved (how measured), visual risk, verdict of the reviewer.

| Change | Files | Saving (how measured) | Visual check | State |
|---|---|---|---|---|
| MSAA target no longer resolves and stores its 4x depth (three.js default did both every frame) | `render/pipeline.js` | high, ultra: about 20 bytes per pixel per frame of memory traffic (calculated; invisible to software GL) | none, nobody read it | approved (reviewer): 16 med scenes, SSIM .9965 to .9999, counts identical |
| Smoke, fire, dust, nuke cloud and blast wave at half size when several layers deep, real depth test, depth-aware composite; tracers, sparks, flashes, beams stay full size; full-size single pass in calm scenes | new `render/softfx.js`, `pipeline.js`, `particles.js`, `fx.js` (`env.fill`) | 14 to 15 % of the whole frame in a smoky city battle (software GL, interleaved A/B), more with deeper smoke | A/B at 1400x640: mean difference 0.15 of 255 | approved (reviewer) at half size: nuke .95 to .96 also in motion, smoky battle with MSAA .984. Third size only for lite presets or when frames are late: visibly blurred (.88). Off switch: `G.E.post.soft.force=-1` |
| Puff quads trimmed to the opaque part of each puff picture, by age | `fx/tex.js`, `particles.js` | puff area -31 % (young) to -42 % (old); 3.3 % of the frame in the same battle | identical by construction | approved (reviewer): 16 med scenes, SSIM .9965 to .9999, counts identical |
| Fog of particles, trails and tracers per vertex; eroded puff texels stop before the second texture read; wave and shell compute fog once | `fx/*` | part of the row above | none expected | approved (reviewer): 16 med scenes, SSIM .9965 to .9999, counts identical |
| Sea bed under opaque water returns at once; dirt noise only at craters | `city/ground.js` | see totals | A/B coast, far, mid: no visible change | approved (reviewer): 16 med scenes, SSIM .9965 to .9999, counts identical |
| Facade, roof and countryside noise drops octaves finer than a pixel (`noiseL`, `fbmL`); far detail read skipped above 3.5 m per pixel; hidden half of the backdrop material skipped; fewer water reads; ship sky shadow once instead of twice | `render/material.js`, `structures/shader.js`, `city/ground.js`, `rural/look.js` | see totals | as above; slightly less flicker far away | approved (reviewer): 16 med scenes, SSIM .9965 to .9999, counts identical |
| Draw order: distant buildings right after near ones, countryside before ground, road decks after units | `core/engine.js` | less overdraw | none | approved (reviewer): 16 med scenes, SSIM .9965 to .9999, counts identical |
| Final pass: one read less per output pixel (light shafts join the bloom), colour fringe skipped where it is under a tenth of a pixel | `render/pipeline.js` | 1 of 9 reads, 3 of 9 in the middle of the picture | none | approved (reviewer): colour fringe edge seen in round 1 is fixed (night .9996) |
| Governor: burst render scale reacts in about 4 frames, recovers in steps, learns the highest scale that holds; sharpening follows the scale | `render/governor.js` | load model `test/h_gov.mjs`: a 1.7x burst of 4 s misses 6 to 10 frames of 240 | a little softer during the burst only | ready for review |
| Presets `min`, `vlow`: `LITE` material (two noise octaves, simple reflections, one shadow tap, single detail read), finer canvas than picture with clean upscaling, slower shadow refresh, cheaper nuke march | `env.js`, `material.js`, `textures.js`, `nuke.js` | being measured | every effect kept | in progress |
| Simulation: throwaway battle in the idle worker while the page loads, so the real one runs compiled code; object fields declared up front | new `sim/rehearse.js`, `shared/shape.js`; `sim/worker.js`, constructors in `sim/*`, `heavy/sim.js`, `destruct.js` | V8 deoptimisations in a mega battle, ticks 0 to 2000: 398 -> 87. CPU ms of the sim thread per tick, mega, .65, two interleaved pairs: mean 6.6 / 6.9 -> 5.6 / 6.3, p95 12.0 / 12.0 -> 8.4 / 12.0, p99 15.7 / 15.8 -> 12.0 / 12.0, max 25.5 / 29.4 -> 15.7 / 18.0 (the clock moves in steps of about 4 ms). Wall-clock gains looked far larger on the busy test machine because recompiling waited for a free core; do not quote those | none: unit hash identical to r3 (mega, metro, frozen clock). Costs about 100 MB in the worker during loading and 5 to 10 s of its CPU time at half load; ends at the first battle command | approved (reviewer): own measurement p95 21.0/19.6 -> 11.5/14.0 ms, unit hash identical |
| Building pages drawn in pieces: only the runs of about 320 quads inside the camera's (or shadow map's) frustum; neighbours stored next to each other; 16-bit indices | new `structures/cull.js`; `structures/pages.js`, `render.js` | potential measured on mega, high: 486 -> about 115k triangles (mid), 544 -> about 240k (street) | metro, high, 4 views: at most 0.004 % of pixels differ by more than 8 | approved (reviewer) on med: 16 pictures, SSIM .9967 to 1.0000 |
| Distant buildings and their shadow boxes drawn in runs of about 64 boxes inside the frustum | `structures/caster.js` | instances that were off screen on mega, high: 13,187 of 13,187 (mid), about 40 % (street), 8,688 of 8,725 (2 km) | same pictures as the row above | approved (reviewer) on med, same pictures |
| Props: triangles paired into quads (4 vertices instead of 6), far trees share one index list | `city/proprender.js` | far trees 45 -> 24 vertex runs each, cars 72 -> 48 | two views pixel-identical | approved (reviewer) on med, same pictures |
| Damaged props patched in place instead of refilling every batch; highway cars skipped by 200 m stretches | `city/proprender.js`, `city/spans.js` | buffer uploads in a mega battle 192 -> 92 KB per frame; `spans.at` was 7 % of main-thread time and left the profile. All CPU changes together, main thread, mega, med, two interleaved pairs of `test/q_cpu.mjs`: street 10.2 / 10.4 -> 9.0 / 7.8 ms per frame, battle 9.9 / 9.0 -> 7.7 / 7.6 | patched state checked against the damage table: 643 of 643; no visible car missed | approved (reviewer) on med, same pictures |
| FIX, not an optimisation: landmarks removed the wrong props (index used as slot) | `landmarks/render.js` | none | props under landmarks now go, a few elsewhere come back | approved (reviewer): 0 to 60 of 5,000 to 16,000 props differ per view, no visible hole |
| Props in a shadow map only from the chunks it covers; nearest soldiers cast the middle model's shadow; near units drawn nearest first; mothership hull skipped when off screen | `city/proprender.js`, `units/render.js`, `units/ships.js` | together with the rows above, metro, med, t = 60: triangles per picture 1.85 -> 1.53 M (street), 1.92 -> 1.68 M (battle), 1.74 -> 1.68 M (2.5 km) | frozen-clock pictures against r3 plus the landmark fix: SSIM 1.0000, 0.9993, 0.9998; one roof at the left edge of the battle picture is teal instead of grey, cause not confirmed (probably the order in which building meshes are streamed) | approved (reviewer) on med: war street and war night 1.0000; the teal roof did not show up in the reviewer's pictures |
| `min`, `vlow`: `quality.lod` in the distance tables of structures, props, spans, countryside, units, heavy units, landmarks | the same folders | metro, standard army, t = 40, one frame each (shadow slices make single frames uneven): street 647k (low) / 575k (vlow) / 542k (min) triangles, mid 392k / 526k / 305k, 2.5 km 408k / 382k / 361k. vlow above low in the mid view is unexplained, to be averaged over many frames | shorter detail distances, nothing removed | ready for review |
