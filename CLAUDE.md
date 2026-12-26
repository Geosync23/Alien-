# Skyfall: read this first
Browser alien-invasion battle simulator. Three.js r188 + WebGL2, plain JavaScript modules, no game engine, no framework. One developer-owner directs; Claude builds.
**If you are a fresh session (new account, after compaction, new container): read `docs/STATUS.md` next. It says what is live, what is open and what to do next. Then read only the subsystem document you need.**

## Documentation map
| Need | Read |
|---|---|
| Current state, open issues, next steps | `docs/STATUS.md` |
| What the owner wants, their taste, standing decisions | `docs/PRODUCT.md` |
| How the whole thing fits together, data flow, conventions | `docs/ARCHITECTURE.md` |
| What happened when, and why; rejected approaches | `docs/HISTORY.md` |
| Build, bake cities, release, versions, links | `docs/RELEASING.md` |
| Testing without a GPU, test catalogue, checklists | `docs/TESTING.md` |
| City generators, City data format, city renderer | `docs/CITY.md` |
| Farmland and wilderness | `docs/COUNTRYSIDE.md` |
| Buildings and destruction | `docs/STRUCTURES.md` |
| Landmarks and military bases | `docs/LANDMARKS_AND_BASES.md` |
| Combat, ground war, motherships, auto battle, commands | `docs/SIMULATION.md` |
| Defense mode: rules, economy, morale, alien commander | `docs/DEFENSE_MODE.md` |
| Disaster mode: hub, nuke, interface, cameras | `docs/DISASTER.md` |
| Each disaster, people and debris, sound | `docs/disasters/*.md`, `docs/SOUND_CREDITS.md` |
| Designed but not built disasters | `docs/PITCHES.md` |
| Colossus, bombers, fleet, artillery | `docs/HEAVY_UNITS.md` |
| Unit models, mothership look, explosions, particles | `docs/UNITS_AND_FX.md` |
| Optimisation rules, hot spots, change log | `docs/OPTIMIZATION.md` |
| Engine, materials, lighting, quality tiers, frame pacing | `docs/RENDERING.md` |
| Buttons, tracking, planning, camera, cinematics, sound | `docs/INTERFACE_AND_AUDIO.md` |
`CONTRACT.md` is the original working contract between the builders. It is historical: where it and `docs/` or the code disagree, the code wins, then `docs/`.

## Commands
```
npm install                      # three + esbuild
npm run build                    # -> dist/index.html (one file, worker inlined) + city files copied next to it
npm run check                    # quick node checks, about a minute
npm run shot -- src/main.js shots/x --q "test&quality=med&map=mega&usebin&cmd=auto" --at 45 --size 960x540     # screenshot; needs Playwright + Chromium
SKY_MAP=mega node test/lead_big.mjs 120      # auto battle in node: balance, tick time, NaN check
```
Maps: `classic` (4 km), `metro` (9 km), `capital` (11 km), `mega` (13 km, default). Page: `?map=`; node: `SKY_MAP=`. The map size is fixed at module load.

## Rules that prevent breakage
1. The simulation (`src/sim`, `src/structures/destruct.js`, `src/heavy/sim.js`, generators) must stay free of THREE and DOM: it runs in a Web Worker and in node.
2. Sim and renderer each hold a copy of the city and must change it identically: craters through `applyCrater`, cells through events, broken decks through `clearDeck`/`breakSeg`.
3. Commands are queued and applied inside `World.step()`. Never emit events outside a step: they are wiped.
4. Snapshot buffers are pooled. Valid while `curr`, then while `prev`, then overwritten. Loop to `n`, never to `ev.length`.
5. Map-size constants come from `src/shared/const.js` (`WORLD`, `HALF`, `MASK_N`, `TERRAIN_N`). `MASK_N` is not a power of two on the big maps. Use `surfaceHeight()`, not `groundHeight()`, for feet, wheels and cameras.
6. Classic seed 7 output must stay byte-identical (`SKY_MAP=classic node test/a_hash.mjs`). Metro, capital and mega ship as frozen files in `assets/`; after any generator change, re-bake both the city and the landmark placement (`docs/RELEASING.md`).
7. Shaders must be valid on strict phone GLES: no `pow` of a possibly negative base, no implicit int/float mixing, no non-constant sampler indexing, at most 16 samplers.
8. Node commands default to the `mega` map: set `SKY_MAP` explicitly.
9. Beware one-line files: many modules use long lines, so a `//` comment inserted mid-line silently disables the rest of it. Use `/* */`, and run the code after every edit.
10. Verify by running. An empty test result is not a pass.

## Working agreement
- After every meaningful change: update the subsystem document, `docs/STATUS.md` and `docs/HISTORY.md` in the same commit, and push to `main`. The owner asked for this explicitly.
- The repository is public: no personal details, tokens, private paths or session data.
- The owner reviews by playing on a phone. Show them real frames, report honestly what was not tested, keep the previous playable version available.
