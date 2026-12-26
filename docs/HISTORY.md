# History and decisions
Newest first. Add an entry for every release and every notable decision, including what was tried and dropped.

## Release 4.1 (25 December 2026)
**Asked for:** unit counts per type in Defense mode, announcements for every alien wave including the first, a tooltip partway through that points out the camera controls. The owner says the game mode "really works well".
**Causes found:** counts were hidden by a style rule to make room for prices; announcements were discarded when another line was showing and then muted for 25 s, and the first fighter wave always follows the mothership's own line; gunships, drop pods and moving motherships had no line at all.

**Added right after (4.2):** a second camera control scheme on request (one finger turns, two fingers move and zoom); classic stays the default.

**4.3, a new title screen.** Asked for something creative from "a spectrum you don't activate often", still slick. The old one was the reflex: dark skyline, glowing ship, title at the bottom left. The new one shows only the consequence: a crowd in the sun, a shadow, faces turning up. First draft failed by being too small (ants), with scratchy shadows and an S that read as a 5.

**4.4, title restyled and smoothed.** The owner: concept "dead on", look "slightly strange", shadow "stuttery". Causes: the shadow chased a jumpy progress value while shaders compiled, and 2,000 canvas sprites per frame. Now WebGL, a creep while loading and an even sweep afterwards. People are recognisable from above mainly by their cast shadows. Three looks to choose from.

**4.5, a real street.** The owner on the restyled title: "still doesn't look like a city... like a city street", then chose the daytime version. The square became a crossing with traffic and roofs. Also asked for more pedestrians and cars in the game without hurting performance: civilians were spread evenly over the whole map, so now they gather where the camera looks, and the caps rose by a fifth to a quarter.

**4.6, loading and title in acts.** The owner: "it still hitches really badly", "almost looks like gameplay", start higher, fade from black, quicker shadow, a separate loading screen is fine if it is beautiful. Likely cause of the remaining hitches: the page called itself ready while the graphics chip still had a long queue. Now a loading screen that cannot look late (city lights), a fence plus a check of our own frame rhythm, then the show.

**4.7, nukes strike motherships.** They used to explode on the ground below, and the shield swallowed the whole hit. Now the hull is struck and the shield absorbs its share. No values were changed, as asked.

**5.0, Disaster mode.** The owner: a separate button, only the city, "almost a nuke sim", as detailed as possible, power adjustable up to nearly the whole city; other disasters later. Decisions: numbers from Glasstone & Dolan 1977 instead of taste; all existing reactions follow the physical front through `blastRadius`; time-lapse because a cloud takes ten minutes and a firestorm an hour. Rejected on the way: fat equal smoke columns that hid the cloud, evenly dotted fires, a wide camera over the rim of the map, a skyline camera inside the smoke. Bugs worth remembering: a vertex shader that throws single vertices away drags their triangles across the screen; a ribbon that faces the camera flips where its axis points at the eye. The alien game's nuke: radius 820 to 1150 m, about 3.5 times as many buildings.

**6.0, four disasters.** The owner: tsunami, tornado and earthquake as deep as the nuke; choose power and place; long run-ups (missile silo with doors opening slowly, a camera that follows); everything combinable and thrown in at any time from buttons at the bottom, planning optional; few controls; people and cars float, fly and try to save themselves; pitches for more disasters (`docs/PITCHES.md`, also a commentable document). Decisions: a hub with a shared clock, shared fires and shared fields (wind, water, shaking) so that kinds never know each other; water solved in the worker in WebAssembly, so gaps between buildings really speed it up; tornado as pure functions of the clock on both sides; damage from resonance for the quake. Rejected in review: a tornado filmed from above its own ceiling (read as a mushroom cloud in murk), an earthquake without heavy dust, a floating lip on the breaking wave, street cameras that faced walls. Bug worth remembering: events emitted after `craters()` and `landmarks.onEvents` in a tick are lost to the simulation.

**6.1, the city falls on time.** The owner: the nuke's ground effects "are very thick and block the view of the city being destroyed". Thinner dust, later and in streaks, a shorter trail behind the front, a faint condensation dome, thinner quake dust. While measuring, a bigger cause appeared: the building renderer can rebuild about 15 buildings per frame, a 100 kt blast fells 8,000 in three seconds, so fallen buildings kept standing in the picture for ten seconds (Classic) to a minute (Megacity). Now the vertex shader brings the standing mesh down at once (`quick fall`), rubble follows from the queue.

**6.2, meteors, wildfire, crowds.** The owner picked both from the pitches and asked for "a lot more" people. Crowd: a light layer of 14,000 on medium (by preset, not by army size), only in this mode, full agents near water, wind and lens. Found on the way: life gathered where the camera's view meets the ground, for a street camera facing the sea that was 300 m out in the water; low cameras now fill the street in front of the lens. The wildfire was tame at first (96 % standing after four minutes in a gale): streets no longer stop it and its wind fans big buildings. Acts: things to do while a disaster runs.

## Release 4 (24 December 2026)
**Asked for:** a settings menu reachable from the main menu and the game, a wider range of graphics presets with a couple of lower ones, and an optimisation pass by separate workers with a reviewer, without losing effects or density.
**Built:** settings screen, presets `min` and `vlow`, army size as its own setting, adaptive half-size smoke, cheaper far shading, faster governor, view-culled buildings and props, a rehearsal battle in the worker while loading.
**Lessons:** measure before guessing: smoke was expected to be the top cost and came fourth, behind shading of far surfaces and a sea bed drawn under opaque water. Most simulation spikes were the browser recompiling code, not slow algorithms. Presets must never set unit counts again. The review compared 64 pictures per side and checked unit hashes.
**Numbers and the change log:** `docs/OPTIMIZATION.md`.

## Release 3 (24 December 2026)
**Asked for:** heavier impact on ground troops, a human nuke, motherships that reposition and fire again, aircraft that do not pop into view, a Defense mode, a fourth map between Metro and Megacity, map choice in every mode, a more polished title and loading screen with new taglines.
**Built:** `sim/defense.js` and `shared/defense.js` (three resources, key sites, morale, alien commander), `core/defend.js`, nuke logic and cloud, three damage stages for motherships, runway, carrier and long-range arrivals, flung soldiers, Capital map, base-road fix, landmark damage in the simulation.
**Decisions:** defeat is morale reaching zero, and losing the city's limit makes morale collapse, which joins the two alien goals the owner named. Ordinary weapons only strip a mothership's shield in this mode, so the three laser hits matter. Income per map is equalised. Morale stops recovering while a mothership goes unharmed, otherwise doing nothing survived.
**Bugs worth remembering:** hooks meant for Defense mode ran in every mode and would have crashed each city beam; twice a `//` comment pasted into a long line disabled code.

## Release 2 (24 December 2026)
**Asked for:** a city about five times larger that tapers naturally; then twice as large again; then one contiguous sprawl instead of towns; believable troop arrival, bases, forward bases, a setup phase; a way to track battles; smoother frames; keep the old map.
**Built:** maps as start-up constants (`MAP`), Metro and Megacity generators, countryside, military bases and 12 more landmarks, 13 building styles, transports, paratroopers, drop pods, named battles and `ops()`, tracking, tactical map, planning, frame scheduler, pre-built city files, crash guard.
**Layout went through four shapes:** satellite towns around the old core (hard edges, comb-like street stubs) → softened edges → Megacity with corridors and 21 towns (rejected by the owner: "too patchy, almost separate municipalities") → one falloff field with the towns absorbed as districts (approved).
**Bugs worth remembering:**
- Motherships fired the city beam into the bay: the target score measured height above the sea bed. Water must count as zero.
- The auto battle landed thousands of troops under the first beam. The ground war now starts after it.
- Every tick's work landed in one frame out of three: the owner's stutter. Fixed by spreading it (`core/pacing.js`).
- Class names were used to label parts; minifying destroys them. Labels are explicit now.
- Warm-up drew before the shadow textures existed: sampler mismatch errors.
- A drop pod destroyed before opening never gave its soldiers back to the reserve.
- The unpacked city (52 MB) was kept alive by a closure; it is now transferred to the worker.
- A `//` comment inserted into a long line disabled half a function; the test printed nothing and nearly passed as success.

## Release 1 (24 December 2026)
**Asked for:** the original brief: motherships, beam, thousands of fighters, armies, a large non-grid destructible city, isometric but free camera, simple buttons, phone-capable; then higher production value.
**Built:** everything in the current architecture on the 4 km map, plus Colossus, fleet, bombers, artillery, 17 landmarks, synthesised sound and the cinematic camera.
**Foundational choices:**
| Choice | Why | Alternative dropped |
|---|---|---|
| Simulation in a worker at 20 Hz, GPU interpolation | Unit count independent of frame rate | Simulation in the render loop |
| WebGL2 | Phone coverage | WebGPU |
| 7 m building cells, events per cell, both sides mirror state | Bad-Company-like breakage at city scale | Physics fragments, swapping whole models |
| Bullets are events with a delayed hit, not objects | Thousands of shots at no simulation cost | Simulated projectiles (kept only for missiles) |
| Everything generated by code | One self-contained page, no asset pipeline | Downloaded models and textures |
| Pre-built files for the big maps | 10 to 40 s of generation becomes a download | Generating on phones |

**Bugs worth remembering:** events emitted by button commands between ticks were wiped (commands are now queued); auto mode did not reset its resupply timer; repeated strikes dug craters without limit; `pow` of a negative base in two shaders.

## Commits worth knowing
| What | Commit |
|---|---|
| Release 1, the "original" page | `1ee255e` |
| Release 4 | `1c9528b` |
| Release 3 | `b986168` |
| Release 2 | `72f06c9` |
| Metro city final and frozen | `714699b` |
| Megacity final | `7bdb647` (generator), `48351ba` (frozen file) |
| First satellite-town Metro, superseded | `f29aafb` |
Commit messages use letters for the builders of that time: A city, B structures, C combat, D units and effects, E rendering, F heavy units, G interface and sound, H landmarks, I countryside, R review.
